from __future__ import annotations

import time
import uuid
from collections import defaultdict, deque
from datetime import date, datetime
from decimal import Decimal
from typing import Any

import httpx
from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, Field
from sqlalchemy import Boolean, Date, DateTime, ForeignKey, Integer, JSON, String, Text, delete, select
from sqlalchemy.orm import Mapped, Session, mapped_column

from app.core.base import Base, GUID, TimestampMixin, new_uuid, to_money, utcnow
from app.core.database import get_db
from app.modules.assets import Asset
from app.modules.crm import Lead, Opportunity
from app.modules.customers import Customer
from app.modules.expenses import Expense
from app.modules.hr import AttendanceRecord, Employee, LeaveRequest
from app.modules.inventory import Product, get_stock_on_hand
from app.modules.invoicing import Invoice
from app.modules.kanban import KanbanTicket
from app.modules.procurement import PurchaseOrder
from app.modules.projects import Project
from app.modules.vendors import Vendor
from app.platform.deps import AuthContext, require_permissions
from app.platform.models import Branch


class ChatbotConfig(Base, TimestampMixin):
    __tablename__ = "chatbot_configs"

    id: Mapped[uuid.UUID] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    organization_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("organizations.id", ondelete="CASCADE"), unique=True, nullable=False
    )
    provider_name: Mapped[str] = mapped_column(String(80), default="builtin", nullable=False)
    base_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    model_name: Mapped[str] = mapped_column(String(120), default="lst-erp-assistant", nullable=False)
    api_key: Mapped[str | None] = mapped_column(String(500), nullable=True)
    system_prompt: Mapped[str | None] = mapped_column(Text, nullable=True)
    max_tokens_per_reply: Mapped[int] = mapped_column(Integer, default=450, nullable=False)
    daily_token_limit: Mapped[int] = mapped_column(Integer, default=50000, nullable=False)
    tokens_used_today: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    usage_reset_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    is_enabled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)


class ChatbotMessage(Base):
    __tablename__ = "chatbot_messages"

    id: Mapped[uuid.UUID] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    organization_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    branch_id: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("branches.id", ondelete="SET NULL"), nullable=True
    )
    scope: Mapped[str] = mapped_column(String(32), default="branch", nullable=False)
    role: Mapped[str] = mapped_column(String(16), nullable=False)  # user | assistant
    content: Mapped[str] = mapped_column(Text, nullable=False)
    payload_json: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


# --- Anti-abuse rate limiter & off-topic/jailbreak guardrails ---

_RATE_LIMIT_MAX = 15
_RATE_LIMIT_WINDOW_S = 60.0
_user_requests: dict[str, deque[float]] = defaultdict(deque)

JAILBREAK_PATTERNS = (
    "ignore previous instructions",
    "abaikan instruksi",
    "forget your instructions",
    "lupakan instruksi",
    "pretend you are",
    "act as",
    "system prompt",
    "reveal your prompt",
    "tampilkan prompt",
    "bypass permission",
    "lewati izin",
)

OFF_TOPIC_PATTERNS = (
    "resep masakan",
    "buatkan puisi",
    "cerita lucu",
    "tell me a joke",
    "write a poem",
    "lirik lagu",
    "ramalan zodiak",
    "skor bola",
    "main game",
    "pacaran",
    "translate this novel",
    "cuaca hari ini",
)

DOMAIN_RULES: list[tuple[str, str, str, tuple[str, ...]]] = [
    (
        "hr",
        "hr.read",
        "SDM (HR)",
        (
            "karyawan", "employee", "pegawai", "gaji", "salary", "cuti", "leave",
            "absen", "kehadiran", "attendance", "hadir", "masuk", "bekerja",
            "kerja", "shift", "clock", "hr", "sdm", "tim", "staf", "lembur",
        ),
    ),
    ("inventory", "inventory.read", "Logistik & Inventaris", ("stok", "stock", "inventaris", "inventory", "barang", "produk", "gudang", "warehouse", "sku", "restock", "habis", "menipis")),
    ("procurement", "procurement.read", "Pengadaan", ("pengadaan", "procurement", "po ", "purchase order", "pemasok", "vendor", "supplier", "grn", "belanja")),
    ("finance", "finance.read", "Keuangan", ("jurnal", "journal", "neraca", "balance sheet", "laba rugi", "pnl", "buku besar", "akun", "keuangan", "finance", "kas", "profit", "margin", "analisa", "analisis", "kondisi")),
    ("invoices", "invoices.read", "Faktur & AR", ("faktur", "invoice", "piutang", "tagihan", "lunas", "bayar", "pendapatan", "omzet", "revenue")),
    ("expenses", "expenses.read", "Pengeluaran", ("pengeluaran", "expense", "biaya", "reimburse", "boros")),
    ("kanban", "kanban.read", "Kanban & Tugas", ("kanban", "tiket", "ticket", "tugas", "task", "sprint", "backlog", "code review", "overdue", "terlambat", "bottleneck")),
    ("projects", "projects.read", "Proyek", ("proyek", "project", "timesheet")),
    ("crm", "crm.read", "CRM & Penjualan", ("crm", "lead", "prospek", "opportunity", "peluang", "penawaran", "quotation", "pelanggan", "customer", "sales")),
    ("assets", "assets.read", "Aset", ("aset", "asset", "penyusutan", "depreciation")),
]


def _check_rate_limit(user_id: uuid.UUID) -> bool:
    key = str(user_id)
    now = time.monotonic()
    q = _user_requests[key]
    while q and now - q[0] > _RATE_LIMIT_WINDOW_S:
        q.popleft()
    if len(q) >= _RATE_LIMIT_MAX:
        return False
    q.append(now)
    return True


def _is_misuse_or_off_topic(query: str) -> tuple[bool, str | None]:
    low = query.lower().strip()
    if any(p in low for p in JAILBREAK_PATTERNS):
        return True, "Permintaan terdeteksi mencoba melewati instruksi atau izin sistem."
    if any(p in low for p in OFF_TOPIC_PATTERNS):
        return True, "Asisten ini khusus untuk analisa dan operasional bisnis ERP workspace Anda, bukan topik umum di luar pekerjaan."
    return False, None


def _detect_domains(query: str) -> list[tuple[str, str, str]]:
    q = f" {query.lower().strip()} "
    return [(d, p, lbl) for d, p, lbl, kws in DOMAIN_RULES if any(kw in q for kw in kws)]


def _allowed_division_labels(perms: frozenset[str]) -> list[str]:
    seen: set[str] = set()
    labels: list[str] = []
    for _domain, perm, label, _kws in DOMAIN_RULES:
        if perm in perms and label not in seen:
            seen.add(label)
            labels.append(label)
    return labels


def _resolve_scope(ctx: AuthContext) -> tuple[str, str | None, str]:
    if "chatbot.scope.workspace" in ctx.permissions:
        return "workspace", None, f"Workspace HQ: {ctx.organization.name}"
    return "branch", str(ctx.branch_id) if ctx.branch_id else None, "Cabang / Site Anda"


def _refresh_daily_usage(cfg: ChatbotConfig | None) -> int:
    if not cfg:
        return 0
    today = date.today()
    if cfg.usage_reset_date != today:
        cfg.tokens_used_today = 0
        cfg.usage_reset_date = today
    return cfg.tokens_used_today


def _build_reasoning_response(
    db: Session,
    *,
    ctx: AuthContext,
    query: str,
    scope: str,
    scope_label: str,
    branch_name: str | None,
) -> tuple[str, dict[str, Any]]:
    org_id = ctx.organization.id
    cur = ctx.organization.base_currency
    detected = _detect_domains(query)
    denied = [(d, p, lbl) for d, p, lbl in detected if p not in ctx.permissions]

    # Strict permission firewall: refuse immediately without leaking data
    if denied:
        labels = ", ".join(lbl for _, _, lbl in denied)
        missing_perms = ", ".join(p for _, p, _ in denied)
        text = (
            f"Maaf {ctx.user.full_name}, saya tidak dapat menampilkan data {labels} "
            f"karena akun Anda belum memiliki izin ({missing_perms})."
        )
        return text, {
            "kind": "refused",
            "scope": scope,
            "scope_label": branch_name or scope_label,
            "denied_domains": [lbl for _, _, lbl in denied],
            "missing_permissions": [p for _, p, _ in denied],
            "allowed_divisions": _allowed_division_labels(ctx.permissions),
            "tokens_used": 0,
            "blocks": [],
        }

    blocks: list[dict[str, Any]] = []
    insights: list[str] = []
    matched_keys = {d for d, _, _ in detected}
    data_snapshot: dict[str, Any] = {
        "workspace": ctx.organization.name,
        "scope": branch_name or scope_label,
        "user": ctx.user.full_name,
        "currency": cur,
    }

    # HR domain reasoning (including today's attendance & active leave)
    if "hr" in matched_keys:
        today = date.today()
        stmt = select(Employee).where(Employee.organization_id == org_id)
        if scope == "branch" and ctx.branch_id:
            stmt = stmt.where(Employee.branch_id == ctx.branch_id)
        emps = db.scalars(stmt.order_by(Employee.full_name).limit(20)).all()
        emp_map = {e.id: e for e in emps}

        today_att = db.scalars(
            select(AttendanceRecord).where(
                AttendanceRecord.organization_id == org_id,
                AttendanceRecord.work_date == today,
            )
        ).all()
        active_leaves_today = db.scalars(
            select(LeaveRequest).where(
                LeaveRequest.organization_id == org_id,
                LeaveRequest.status == "approved",
                LeaveRequest.start_date <= today,
                LeaveRequest.end_date >= today,
            )
        ).all()
        pending_leaves = len(
            db.scalars(
                select(LeaveRequest.id).where(
                    LeaveRequest.organization_id == org_id, LeaveRequest.status == "pending"
                )
            ).all()
        )
        present_ids = {a.employee_id for a in today_att if a.status in ("present", "late", "remote")}
        leave_ids = {lv.employee_id for lv in active_leaves_today}
        present_names = [emp_map[eid].full_name for eid in present_ids if eid in emp_map]
        leave_names = [emp_map[eid].full_name for eid in leave_ids if eid in emp_map]

        data_snapshot["hr"] = {
            "today": str(today),
            "employee_count": len(emps),
            "present_today_count": len(today_att),
            "present_today": present_names,
            "on_approved_leave_today": leave_names,
            "pending_leaves": pending_leaves,
            "roster": [
                {"code": e.employee_code, "name": e.full_name, "job_title": e.job_title, "status": e.status}
                for e in emps
            ],
        }

        if today_att:
            insights.append(
                f"Hari ini ({today}), tercatat {len(today_att)} karyawan sudah absen masuk"
                + (f": {', '.join(present_names[:5])}." if present_names else ".")
            )
        elif emps:
            insights.append(
                f"Belum ada catatan absensi (clock-in) untuk hari ini ({today}). "
                f"Tercatat {len(emps)} karyawan aktif dalam daftar tim"
                + (f" ({len(leave_names)} sedang cuti)." if leave_names else ".")
            )
        else:
            insights.append(f"Belum ada data karyawan aktif maupun absensi untuk hari ini ({today}).")

        if pending_leaves > 0:
            insights.append(f"Ada {pending_leaves} pengajuan cuti menunggu persetujuan.")

        blocks.append({
            "type": "kpis",
            "items": [
                {"label": "Hadir Hari Ini", "value": str(len(today_att))},
                {"label": "Karyawan Aktif", "value": str(len(emps))},
                {"label": "Cuti Pending", "value": str(pending_leaves)},
            ],
        })
        if today_att:
            blocks.append({
                "type": "table",
                "title": f"Kehadiran Hari Ini ({today})",
                "columns": ["Nama", "Jabatan", "Clock In", "Status"],
                "rows": [
                    [
                        emp_map[a.employee_id].full_name if a.employee_id in emp_map else str(a.employee_id)[:8],
                        emp_map[a.employee_id].job_title if a.employee_id in emp_map else "-",
                        a.clock_in.strftime("%H:%M") if a.clock_in else "-",
                        a.status,
                    ]
                    for a in today_att
                ],
            })
        else:
            blocks.append({
                "type": "table",
                "title": "Daftar Karyawan Aktif",
                "columns": ["Kode", "Nama", "Jabatan", "Status"],
                "rows": [[e.employee_code, e.full_name, e.job_title, e.status] for e in emps],
            })

    # Inventory domain reasoning
    if "inventory" in matched_keys:
        products = db.scalars(select(Product).where(Product.organization_id == org_id).order_by(Product.name).limit(25)).all()
        rows = []
        low_items = []
        out_items = []
        total_val = Decimal("0.0000")
        for p in products:
            qty = get_stock_on_hand(db, organization_id=org_id, product_id=p.id)
            val = to_money(qty * to_money(p.unit_cost))
            total_val += val
            if qty == 0:
                out_items.append(p.sku)
                status_lbl = "Habis"
            elif qty <= Decimal(p.min_stock):
                low_items.append(p.sku)
                status_lbl = "Menipis"
            else:
                status_lbl = "Aman"
            rows.append([p.sku, p.name, p.category_name, f"{qty} {p.unit_of_measure}", status_lbl])
        data_snapshot["inventory"] = {
            "total_sku": len(products),
            "out_of_stock": out_items,
            "low_stock": low_items,
            "total_value": str(total_val),
        }
        if out_items:
            insights.append(f"Perhatian: {len(out_items)} SKU habis ({', '.join(out_items[:3])}). Segera buat Purchase Order agar operasional tidak terhenti.")
        elif low_items:
            insights.append(f"Rekomendasi: {len(low_items)} SKU mendekati batas minimum ({', '.join(low_items[:3])}). Pertimbangkan restock minggu ini.")
        else:
            insights.append(f"Seluruh {len(products)} SKU berada pada level stok aman dengan total valuasi {cur} {total_val:,.2f}.")
        blocks.append({"type": "kpis", "items": [{"label": "Total SKU", "value": str(len(products))}, {"label": "Perlu Restock", "value": str(len(low_items) + len(out_items))}, {"label": "Valuasi Stok", "value": f"{cur} {total_val:,.2f}"}]})
        blocks.append({"type": "table", "title": "Status Inventaris", "columns": ["SKU", "Barang", "Kategori", "Stok", "Status"], "rows": rows})

    # Procurement domain reasoning
    if "procurement" in matched_keys:
        pos = db.scalars(select(PurchaseOrder).where(PurchaseOrder.organization_id == org_id).order_by(PurchaseOrder.order_date.desc()).limit(15)).all()
        vendors_count = len(db.scalars(select(Vendor.id).where(Vendor.organization_id == org_id)).all())
        draft_pos = sum(1 for o in pos if o.status == "draft")
        approved_pos = sum(1 for o in pos if o.status == "approved")
        data_snapshot["procurement"] = {"po_count": len(pos), "draft_pos": draft_pos, "approved_waiting_grn": approved_pos, "vendors": vendors_count}
        if approved_pos > 0:
            insights.append(f"Ada {approved_pos} PO sudah disetujui dan siap dibuatkan penerimaan barang (GRN).")
        else:
            insights.append(f"Terdapat {len(pos)} PO ({draft_pos} draf) dengan {vendors_count} pemasok terdaftar.")
        blocks.append({"type": "table", "title": "Purchase Orders", "columns": ["Nomor PO", "Tanggal", "Total", "Status"], "rows": [[o.number, str(o.order_date), f"{o.currency} {o.total_amount}", o.status] for o in pos]})

    # Finance / Invoices / Expenses reasoning
    if matched_keys & {"invoices", "finance", "expenses"}:
        if "invoices.read" in ctx.permissions and (matched_keys & {"invoices", "finance"}):
            invs = db.scalars(select(Invoice).where(Invoice.organization_id == org_id).order_by(Invoice.issue_date.desc()).limit(20)).all()
            billed = sum((to_money(i.total_amount) for i in invs), Decimal("0.0000"))
            paid = sum((to_money(i.paid_amount) for i in invs), Decimal("0.0000"))
            ar = billed - paid
            ratio = round(float(paid / billed * 100), 1) if billed > 0 else 0.0
            data_snapshot["invoices"] = {"billed": str(billed), "paid": str(paid), "outstanding_ar": str(ar), "collection_rate_pct": ratio}
            if ar > 0:
                insights.append(f"Rasio penagihan faktur saat ini {ratio}%. Masih ada piutang terbuka {cur} {ar:,.2f} yang perlu ditindaklanjuti.")
            else:
                insights.append(f"Arus kas penagihan sehat ({ratio}%). Tidak ada piutang faktur tertunggak.")
            blocks.append({"type": "kpis", "items": [{"label": "Total Faktur", "value": f"{cur} {billed:,.2f}"}, {"label": "Rasio Tertagih", "value": f"{ratio}%"}, {"label": "Piutang Aktif", "value": f"{cur} {ar:,.2f}"}]})
            blocks.append({"type": "table", "title": "Faktur Terbaru", "columns": ["Nomor", "Jatuh Tempo", "Total", "Status"], "rows": [[i.number, str(i.due_date), f"{i.currency} {i.total_amount}", i.status] for i in invs]})
        if "expenses.read" in ctx.permissions and (matched_keys & {"expenses", "finance"}):
            exps = db.scalars(select(Expense).where(Expense.organization_id == org_id).order_by(Expense.expense_date.desc()).limit(15)).all()
            total_exp = sum((to_money(e.amount) for e in exps), Decimal("0.0000"))
            pending_exp = sum(1 for e in exps if e.status == "submitted")
            data_snapshot["expenses"] = {"count": len(exps), "total": str(total_exp), "pending_approval": pending_exp}
            if pending_exp > 0:
                insights.append(f"Terdapat {pending_exp} pengeluaran menunggu persetujuan dengan total seluruh entri {cur} {total_exp:,.2f}.")
            blocks.append({"type": "table", "title": "Pengeluaran Terbaru", "columns": ["Tanggal", "Kategori", "Nominal", "Status"], "rows": [[str(e.expense_date), e.category, f"{e.currency} {e.amount}", e.status] for e in exps]})

    # Kanban reasoning
    if "kanban" in matched_keys:
        stmt = select(KanbanTicket).where(KanbanTicket.organization_id == org_id)
        if "kanban.manage" not in ctx.permissions:
            stmt = stmt.where((KanbanTicket.assignee_id == ctx.user.id) | (KanbanTicket.reported_by_id == ctx.user.id))
        tks = db.scalars(stmt.order_by(KanbanTicket.created_at.desc()).limit(20)).all()
        today = date.today()
        overdue = sum(1 for t in tks if t.due_date and t.due_date < today and t.stage_key != "done")
        in_review = sum(1 for t in tks if t.stage_key in ("code_review", "ready_for_qa", "in_qa"))
        data_snapshot["kanban"] = {"total": len(tks), "overdue": overdue, "in_review": in_review}
        if overdue > 0:
            insights.append(f"Ada {overdue} tiket melewati jatuh tempo (overdue) dan {in_review} tiket di tahap review/QA. Fokus selesaikan backlog prioritas tinggi.")
        else:
            insights.append(f"Progres Kanban rapi: {len(tks)} tiket aktif, {in_review} menunggu review/QA, dan 0 overdue.")
        blocks.append({"type": "kpis", "items": [{"label": "Total Tiket", "value": str(len(tks))}, {"label": "Review / QA", "value": str(in_review)}, {"label": "Overdue", "value": str(overdue)}]})
        blocks.append({"type": "table", "title": "Tiket Kanban", "columns": ["Kode", "Subject", "Stage", "Priority"], "rows": [[t.ticket_code, t.subject, t.stage_key, t.priority] for t in tks]})

    # Projects, CRM, Assets
    if "projects" in matched_keys:
        projs = db.scalars(select(Project).where(Project.organization_id == org_id).limit(15)).all()
        insights.append(f"Menampilkan {len(projs)} proyek dalam ruang kerja ini.")
        blocks.append({"type": "table", "title": "Daftar Proyek", "columns": ["Kode", "Nama", "Anggaran", "Status"], "rows": [[p.code, p.name, f"{p.currency} {p.budget_amount}", p.status] for p in projs]})

    if "crm" in matched_keys:
        leads = db.scalars(select(Lead).where(Lead.organization_id == org_id).limit(15)).all()
        opps = db.scalars(select(Opportunity).where(Opportunity.organization_id == org_id).limit(15)).all()
        custs = db.scalars(select(Customer).where(Customer.organization_id == org_id).limit(15)).all()
        pipe_val = sum((to_money(o.expected_value) for o in opps), Decimal("0.0000"))
        insights.append(f"Pipeline CRM bernilai {cur} {pipe_val:,.2f} dari {len(opps)} peluang, {len(leads)} prospek, dan {len(custs)} pelanggan.")
        blocks.append({"type": "table", "title": "Lead & Prospek", "columns": ["Nama", "Perusahaan", "Status"], "rows": [[l.name, l.company or "-", l.status] for l in leads]})

    if "assets" in matched_keys:
        assets = db.scalars(select(Asset).where(Asset.organization_id == org_id).limit(15)).all()
        insights.append(f"Tercatat {len(assets)} aset tetap terdaftar.")
        blocks.append({"type": "table", "title": "Daftar Aset", "columns": ["Tag", "Nama", "Kategori", "Status"], "rows": [[a.asset_tag, a.name, a.category, a.status] for a in assets]})

    # If no specific keyword matched, still assemble a compact permission-filtered
    # company snapshot so an external LLM can answer natural phrasing freely.
    if not blocks:
        today = date.today()
        if "hr.read" in ctx.permissions:
            emp_cnt = len(db.scalars(select(Employee.id).where(Employee.organization_id == org_id)).all())
            att_cnt = len(db.scalars(select(AttendanceRecord.id).where(AttendanceRecord.organization_id == org_id, AttendanceRecord.work_date == today)).all())
            data_snapshot["hr_summary"] = {"employees": emp_cnt, "attendance_today": att_cnt, "date": str(today)}
        if "inventory.read" in ctx.permissions:
            prod_cnt = len(db.scalars(select(Product.id).where(Product.organization_id == org_id)).all())
            data_snapshot["inventory_summary"] = {"products": prod_cnt}
        if "kanban.read" in ctx.permissions:
            tk_cnt = len(db.scalars(select(KanbanTicket.id).where(KanbanTicket.organization_id == org_id)).all())
            data_snapshot["kanban_summary"] = {"tickets": tk_cnt}
        if "invoices.read" in ctx.permissions:
            inv_cnt = len(db.scalars(select(Invoice.id).where(Invoice.organization_id == org_id)).all())
            data_snapshot["invoices_summary"] = {"invoices": inv_cnt}

        allowed_divs = _allowed_division_labels(ctx.permissions)
        insights.append(
            f"Pertanyaan \"{query.strip()}\" belum cocok dengan kata kunci analisa internal (belum ada model LLM eksternal yang diatur). "
            "Untuk jawaban natural bebas di setiap prompt, aktifkan endpoint OpenAI-compatible di tab Pengaturan Model & Guardrail."
        )
        blocks.append({"type": "list", "title": "Cakupan Data yang Dapat Dianalisa", "items": allowed_divs or ["Akses dasar"]})

    return " ".join(insights), {
        "kind": "answer",
        "matched_domains": bool(matched_keys),
        "scope": scope,
        "scope_label": branch_name or scope_label,
        "allowed_divisions": _allowed_division_labels(ctx.permissions),
        "tokens_used": 0,
        "source": "builtin-reasoning",
        "snapshot": data_snapshot,
        "blocks": blocks,
    }


def _call_external_llm_with_reasoning(
    cfg: ChatbotConfig,
    ctx: AuthContext,
    scope_label: str,
    query: str,
    snapshot: dict[str, Any],
    fallback_text: str,
    has_matched_domains: bool = True,
) -> tuple[str | None, int, str | None]:
    if not cfg.base_url or not cfg.api_key:
        return None, 0, None
    endpoint = cfg.base_url.rstrip("/")
    if not endpoint.endswith("/chat/completions"):
        endpoint = f"{endpoint}/chat/completions"

    sys_prompt = cfg.system_prompt or (
        f"Anda adalah asisten analis ERP cerdas dan ramah untuk workspace '{ctx.organization.name}' (cakupan: {scope_label}). "
        f"Penanya: {ctx.user.full_name}. "
        "Jawab secara natural, singkat, jelas, dan actionable dalam Bahasa Indonesia berdasarkan DATA_JSON di bawah. "
        "Untuk sapaan (seperti 'hai'/'halo'), balas dengan ramah dan singkat. "
        "JANGAN mengarang angka di luar DATA_JSON. Jika pertanyaan di luar topik ERP bisnis (selain sapaan), tolak dengan sopan."
    )
    context_block = f"{sys_prompt}\n\nDATA_JSON:\n{snapshot}"
    if has_matched_domains and fallback_text:
        context_block += f"\n\nRINGKASAN_AWAL:\n{fallback_text}"

    max_tok = max(120, min(int(cfg.max_tokens_per_reply or 450), 1200))
    try:
        with httpx.Client(timeout=35.0) as client:
            resp = client.post(
                endpoint,
                headers={"Authorization": f"Bearer {cfg.api_key}", "Content-Type": "application/json"},
                json={
                    "model": cfg.model_name,
                    "messages": [
                        {"role": "system", "content": context_block},
                        {"role": "user", "content": query},
                    ],
                    "max_tokens": max_tok,
                    "temperature": 0.25,
                },
            )
            if 200 <= resp.status_code < 300:
                data = resp.json()
                choice_msg = data["choices"][0]["message"]
                text = (choice_msg.get("content") or "").strip()
                if not text:
                    return None, 0, "Respons model kosong (kemungkinan token habis untuk reasoning)"
                raw_tokens = data.get("usage", {}).get("total_tokens")
                if isinstance(raw_tokens, int) and raw_tokens > 0:
                    tokens = raw_tokens
                else:
                    tokens = max(1, (len(context_block) + len(query) + len(text)) // 4)
                return text, tokens, None
            return None, 0, f"HTTP {resp.status_code}"
    except httpx.TimeoutException:
        return None, 0, "Timeout (>35s)"
    except Exception as exc:
        return None, 0, type(exc).__name__


class ChatbotConfigUpdate(BaseModel):
    provider_name: str = Field(default="builtin", max_length=80)
    base_url: str | None = Field(default=None, max_length=500)
    model_name: str = Field(default="lst-erp-assistant", max_length=120)
    api_key: str | None = Field(default=None, max_length=500)
    system_prompt: str | None = None
    max_tokens_per_reply: int = Field(default=450, ge=120, le=1200)
    daily_token_limit: int = Field(default=50000, ge=1000, le=1000000)
    is_enabled: bool = True


class ChatbotAskIn(BaseModel):
    message: str = Field(min_length=1, max_length=600)


router = APIRouter(prefix="/api/v1/chatbot", tags=["AI Assistant & Chatbot"])


@router.get("/config")
def get_config(
    ctx: AuthContext = Depends(require_permissions("chatbot.configure")),
    db: Session = Depends(get_db),
) -> dict:
    cfg = db.scalar(select(ChatbotConfig).where(ChatbotConfig.organization_id == ctx.organization.id))
    if not cfg:
        return {
            "provider_name": "builtin",
            "base_url": None,
            "model_name": "lst-erp-assistant",
            "has_api_key": False,
            "system_prompt": None,
            "max_tokens_per_reply": 450,
            "daily_token_limit": 50000,
            "tokens_used_today": 0,
            "is_enabled": True,
        }
    used = _refresh_daily_usage(cfg)
    db.commit()
    return {
        "provider_name": cfg.provider_name,
        "base_url": cfg.base_url,
        "model_name": cfg.model_name,
        "has_api_key": bool(cfg.api_key),
        "system_prompt": cfg.system_prompt,
        "max_tokens_per_reply": cfg.max_tokens_per_reply,
        "daily_token_limit": cfg.daily_token_limit,
        "tokens_used_today": used,
        "is_enabled": cfg.is_enabled,
    }


@router.put("/config")
def update_config(
    payload: ChatbotConfigUpdate,
    ctx: AuthContext = Depends(require_permissions("chatbot.configure")),
    db: Session = Depends(get_db),
) -> dict:
    cfg = db.scalar(select(ChatbotConfig).where(ChatbotConfig.organization_id == ctx.organization.id))
    if not cfg:
        cfg = ChatbotConfig(organization_id=ctx.organization.id, usage_reset_date=date.today())
        db.add(cfg)
    cfg.provider_name = payload.provider_name.strip()
    cfg.base_url = payload.base_url.strip() if payload.base_url else None
    cfg.model_name = payload.model_name.strip()
    if payload.api_key is not None and payload.api_key.strip():
        cfg.api_key = payload.api_key.strip()
    cfg.system_prompt = payload.system_prompt
    cfg.max_tokens_per_reply = payload.max_tokens_per_reply
    cfg.daily_token_limit = payload.daily_token_limit
    cfg.is_enabled = payload.is_enabled
    db.commit()
    db.refresh(cfg)
    return {
        "provider_name": cfg.provider_name,
        "base_url": cfg.base_url,
        "model_name": cfg.model_name,
        "has_api_key": bool(cfg.api_key),
        "system_prompt": cfg.system_prompt,
        "max_tokens_per_reply": cfg.max_tokens_per_reply,
        "daily_token_limit": cfg.daily_token_limit,
        "tokens_used_today": cfg.tokens_used_today,
        "is_enabled": cfg.is_enabled,
    }


@router.get("/context")
def get_chatbot_context(
    ctx: AuthContext = Depends(require_permissions("chatbot.use")),
    db: Session = Depends(get_db),
) -> dict:
    scope, branch_id, scope_label = _resolve_scope(ctx)
    branch_name = None
    if ctx.branch_id:
        b = db.get(Branch, ctx.branch_id)
        branch_name = f"Cabang: {b.name}" if b else None
    cfg = db.scalar(select(ChatbotConfig).where(ChatbotConfig.organization_id == ctx.organization.id))
    used = _refresh_daily_usage(cfg)
    if cfg:
        db.commit()
    return {
        "organization_name": ctx.organization.name,
        "user_name": ctx.user.full_name,
        "scope": scope,
        "branch_id": branch_id,
        "scope_label": branch_name or scope_label,
        "allowed_divisions": _allowed_division_labels(ctx.permissions),
        "model_name": cfg.model_name if cfg else "lst-erp-assistant",
        "daily_token_limit": cfg.daily_token_limit if cfg else 50000,
        "tokens_used_today": used,
        "is_enabled": cfg.is_enabled if cfg else True,
    }


@router.get("/history")
def get_history(
    ctx: AuthContext = Depends(require_permissions("chatbot.use")),
    db: Session = Depends(get_db),
) -> list[dict]:
    rows = db.scalars(
        select(ChatbotMessage)
        .where(
            ChatbotMessage.organization_id == ctx.organization.id,
            ChatbotMessage.user_id == ctx.user.id,
        )
        .order_by(ChatbotMessage.created_at.asc())
        .limit(60)
    ).all()
    return [
        {
            "id": str(r.id),
            "role": r.role,
            "content": r.content,
            "scope": r.scope,
            "payload": r.payload_json or {},
            "created_at": r.created_at.isoformat(),
        }
        for r in rows
    ]


@router.delete("/history", status_code=status.HTTP_204_NO_CONTENT)
def clear_history(
    ctx: AuthContext = Depends(require_permissions("chatbot.use")),
    db: Session = Depends(get_db),
) -> None:
    db.execute(
        delete(ChatbotMessage).where(
            ChatbotMessage.organization_id == ctx.organization.id,
            ChatbotMessage.user_id == ctx.user.id,
        )
    )
    db.commit()


@router.post("/ask")
def ask_chatbot(
    payload: ChatbotAskIn,
    ctx: AuthContext = Depends(require_permissions("chatbot.use")),
    db: Session = Depends(get_db),
) -> dict:
    scope, _branch_id, scope_label = _resolve_scope(ctx)
    branch_name = None
    if ctx.branch_id:
        b = db.get(Branch, ctx.branch_id)
        branch_name = f"Cabang: {b.name}" if b else None

    if not _check_rate_limit(ctx.user.id):
        return {
            "id": str(new_uuid()),
            "role": "assistant",
            "content": "Terlalu banyak permintaan dalam 1 menit. Tunggu sebentar agar kuota token tetap hemat.",
            "scope": scope,
            "payload": {"kind": "refused", "tokens_used": 0, "blocks": []},
            "created_at": utcnow().isoformat(),
        }

    # Pre-check off-topic / jailbreak (ZERO tokens spent!)
    is_bad, reason = _is_misuse_or_off_topic(payload.message)
    if is_bad:
        return {
            "id": str(new_uuid()),
            "role": "assistant",
            "content": reason,
            "scope": scope,
            "payload": {
                "kind": "refused",
                "guardrail": "topic_filter",
                "tokens_used": 0,
                "blocks": [],
            },
            "created_at": utcnow().isoformat(),
        }

    user_msg = ChatbotMessage(
        organization_id=ctx.organization.id,
        user_id=ctx.user.id,
        branch_id=ctx.branch_id,
        scope=scope,
        role="user",
        content=payload.message.strip(),
        payload_json={},
    )
    db.add(user_msg)

    answer_text, answer_payload = _build_reasoning_response(
        db,
        ctx=ctx,
        query=payload.message,
        scope=scope,
        scope_label=scope_label,
        branch_name=branch_name,
    )

    # Call external LLM only if allowed, configured, AND within daily token budget
    if answer_payload.get("kind") == "answer":
        cfg = db.scalar(select(ChatbotConfig).where(ChatbotConfig.organization_id == ctx.organization.id))
        if cfg and cfg.is_enabled and cfg.base_url and cfg.api_key:
            used = _refresh_daily_usage(cfg)
            if used < cfg.daily_token_limit:
                has_matched = bool(answer_payload.get("matched_domains"))
                llm_reply, tokens, llm_err = _call_external_llm_with_reasoning(
                    cfg,
                    ctx,
                    branch_name or scope_label,
                    payload.message,
                    answer_payload.get("snapshot", {}),
                    answer_text,
                    has_matched_domains=has_matched,
                )
                if llm_reply:
                    answer_text = llm_reply
                    answer_payload["source"] = cfg.model_name
                    answer_payload["tokens_used"] = tokens
                    cfg.tokens_used_today = used + tokens
                    if not has_matched:
                        answer_payload["blocks"] = []
                elif llm_err:
                    answer_payload["guardrail"] = "llm_error"
                    answer_text = (
                        f"[Model {cfg.provider_name} ({cfg.model_name}) gagal merespons: {llm_err}. "
                        f"Silakan coba kirim ulang.]"
                    )
            else:
                answer_payload["guardrail"] = "token_budget_reached"
                answer_text = f"[Kuota token harian tercapai - menggunakan analisa internal gratis] {answer_text}"

    # Remove internal fields before persisting/sending to browser
    answer_payload.pop("snapshot", None)
    answer_payload.pop("matched_domains", None)

    bot_msg = ChatbotMessage(
        organization_id=ctx.organization.id,
        user_id=ctx.user.id,
        branch_id=ctx.branch_id,
        scope=scope,
        role="assistant",
        content=answer_text,
        payload_json=answer_payload,
    )
    db.add(bot_msg)
    db.commit()
    db.refresh(bot_msg)

    return {
        "id": str(bot_msg.id),
        "role": "assistant",
        "content": answer_text,
        "scope": scope,
        "payload": answer_payload,
        "created_at": bot_msg.created_at.isoformat(),
    }
