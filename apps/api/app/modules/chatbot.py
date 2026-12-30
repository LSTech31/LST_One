from __future__ import annotations

import uuid
from datetime import datetime
from decimal import Decimal
from typing import Any

import httpx
from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import Boolean, DateTime, ForeignKey, JSON, String, Text, delete, select
from sqlalchemy.orm import Mapped, Session, mapped_column

from app.core.base import Base, GUID, TimestampMixin, new_uuid, to_money, utcnow
from app.core.database import get_db
from app.modules.assets import Asset
from app.modules.crm import Lead, Opportunity
from app.modules.customers import Customer
from app.modules.expenses import Expense
from app.modules.hr import Employee, LeaveRequest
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


# --- Domain intent & permission firewall ---

DOMAIN_RULES: list[tuple[str, str, str, tuple[str, ...]]] = [
    ("hr", "hr.read", "Divisi SDM (HR)", ("karyawan", "employee", "pegawai", "gaji", "salary", "cuti", "leave", "absen", "hr", "sdm")),
    ("inventory", "inventory.read", "Divisi Logistik & Inventaris", ("stok", "stock", "inventaris", "inventory", "barang", "produk", "gudang", "warehouse", "sku", "restock")),
    ("procurement", "procurement.read", "Divisi Pengadaan", ("pengadaan", "procurement", "po ", "purchase order", "pemasok", "vendor", "supplier", "grn")),
    ("finance", "finance.read", "Divisi Keuangan", ("jurnal", "journal", "neraca", "balance sheet", "laba rugi", "pnl", "buku besar", "akun", "keuangan", "finance")),
    ("invoices", "invoices.read", "Divisi Keuangan (Faktur & AR)", ("faktur", "invoice", "piutang", "tagihan", "lunas", "ar ")),
    ("expenses", "expenses.read", "Divisi Keuangan (Pengeluaran)", ("pengeluaran", "expense", "biaya", "reimburse")),
    ("kanban", "kanban.read", "Divisi Operasional (Kanban)", ("kanban", "tiket", "ticket", "tugas", "task", "sprint", "backlog", "code review")),
    ("projects", "projects.read", "Divisi Operasional (Proyek)", ("proyek", "project", "timesheet")),
    ("crm", "crm.read", "Divisi CRM & Penjualan", ("crm", "lead", "prospek", "opportunity", "peluang", "penawaran", "quotation", "pelanggan", "customer")),
    ("assets", "assets.read", "Divisi Aset", ("aset", "asset", "penyusutan", "depreciation")),
]


def _detect_domains(query: str) -> list[tuple[str, str, str]]:
    q = f" {query.lower().strip()} "
    matched: list[tuple[str, str, str]] = []
    for domain, perm, label, keywords in DOMAIN_RULES:
        if any(kw in q for kw in keywords):
            matched.append((domain, perm, label))
    return matched


def _allowed_division_labels(perms: frozenset[str]) -> list[str]:
    seen = set()
    labels = []
    for _domain, perm, label, _keywords in DOMAIN_RULES:
        if perm in perms and label not in seen:
            seen.add(label)
            labels.append(label)
    return labels


def _resolve_scope(ctx: AuthContext) -> tuple[str, str | None, str]:
    if "chatbot.scope.workspace" in ctx.permissions:
        return "workspace", None, f"Workspace HQ: {ctx.organization.name}"
    return "branch", str(ctx.branch_id) if ctx.branch_id else None, "Cabang / Site Anda"


def _build_interactive_response(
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

    # Strict permission firewall: refuse if user asks about a domain they lack permission for
    if denied:
        labels = ", ".join(lbl for _, _, lbl in denied)
        missing_perms = ", ".join(p for _, p, _ in denied)
        text = (
            f"Maaf {ctx.user.full_name}, permintaan Anda ditolak karena akun Anda tidak memiliki "
            f"hak akses ke data {labels} ({missing_perms})."
        )
        return text, {
            "kind": "refused",
            "scope": scope,
            "scope_label": branch_name or scope_label,
            "denied_domains": [lbl for _, _, lbl in denied],
            "missing_permissions": [p for _, p, _ in denied],
            "allowed_divisions": _allowed_division_labels(ctx.permissions),
            "blocks": [],
        }

    blocks: list[dict[str, Any]] = []
    summary_parts: list[str] = []
    matched_keys = {d for d, _, _ in detected}

    # HR domain (filtered by branch if scope == 'branch' and user has branch_id)
    if "hr" in matched_keys:
        stmt = select(Employee).where(Employee.organization_id == org_id)
        if scope == "branch" and ctx.branch_id:
            stmt = stmt.where(Employee.branch_id == ctx.branch_id)
        emps = db.scalars(stmt.order_by(Employee.full_name).limit(15)).all()
        leave_count = len(
            db.scalars(
                select(LeaveRequest.id).where(
                    LeaveRequest.organization_id == org_id, LeaveRequest.status == "pending"
                )
            ).all()
        )
        summary_parts.append(f"Ditemukan {len(emps)} karyawan dalam cakupan {branch_name or scope_label}.")
        blocks.append({
            "type": "kpis",
            "items": [
                {"label": "Total Karyawan", "value": str(len(emps))},
                {"label": "Cuti Menunggu", "value": str(leave_count)},
            ],
        })
        blocks.append({
            "type": "table",
            "title": "Daftar Karyawan",
            "columns": ["Kode", "Nama", "Jabatan", "Status"],
            "rows": [[e.employee_code, e.full_name, e.job_title, e.status] for e in emps],
        })

    # Inventory domain
    if "inventory" in matched_keys:
        products = db.scalars(
            select(Product).where(Product.organization_id == org_id).order_by(Product.name).limit(20)
        ).all()
        rows = []
        low_count = 0
        total_val = Decimal("0.0000")
        for p in products:
            qty = get_stock_on_hand(db, organization_id=org_id, product_id=p.id)
            is_low = qty <= Decimal(p.min_stock)
            if is_low:
                low_count += 1
            total_val += to_money(qty * to_money(p.unit_cost))
            rows.append([p.sku, p.name, p.category_name, f"{qty} {p.unit_of_measure}", "Menipis" if is_low else "Aman"])
        summary_parts.append(f"Terdapat {len(products)} SKU ({low_count} perlu restock).")
        blocks.append({
            "type": "kpis",
            "items": [
                {"label": "Total SKU", "value": str(len(products))},
                {"label": "Perlu Restock", "value": str(low_count)},
                {"label": "Valuasi Stok", "value": f"{cur} {total_val:,.2f}"},
            ],
        })
        blocks.append({
            "type": "table",
            "title": "Status Inventaris Barang",
            "columns": ["SKU", "Barang", "Kategori", "Stok", "Status"],
            "rows": rows,
        })

    # Procurement domain
    if "procurement" in matched_keys:
        pos = db.scalars(
            select(PurchaseOrder).where(PurchaseOrder.organization_id == org_id).order_by(PurchaseOrder.order_date.desc()).limit(15)
        ).all()
        vendors = db.scalars(select(Vendor).where(Vendor.organization_id == org_id).limit(10)).all()
        summary_parts.append(f"Terdapat {len(pos)} Purchase Order dan {len(vendors)} pemasok aktif.")
        blocks.append({
            "type": "table",
            "title": "Purchase Orders Terbaru",
            "columns": ["Nomor PO", "Tanggal", "Total", "Status"],
            "rows": [[o.number, str(o.order_date), f"{o.currency} {o.total_amount}", o.status] for o in pos],
        })

    # Invoices / Finance / Expenses
    if matched_keys & {"invoices", "finance", "expenses"}:
        if "invoices.read" in ctx.permissions and ("invoices" in matched_keys or "finance" in matched_keys):
            invs = db.scalars(
                select(Invoice).where(Invoice.organization_id == org_id).order_by(Invoice.issue_date.desc()).limit(15)
            ).all()
            billed = sum((to_money(i.total_amount) for i in invs), Decimal("0.0000"))
            paid = sum((to_money(i.paid_amount) for i in invs), Decimal("0.0000"))
            summary_parts.append(f"Total tagihan faktur {cur} {billed:,.2f} (terbayar {cur} {paid:,.2f}).")
            blocks.append({
                "type": "kpis",
                "items": [
                    {"label": "Total Faktur", "value": f"{cur} {billed:,.2f}"},
                    {"label": "Terbayar", "value": f"{cur} {paid:,.2f}"},
                    {"label": "Piutang Aktif", "value": f"{cur} {(billed - paid):,.2f}"},
                ],
            })
            blocks.append({
                "type": "table",
                "title": "Faktur Terbaru",
                "columns": ["Nomor", "Jatuh Tempo", "Total", "Status"],
                "rows": [[i.number, str(i.due_date), f"{i.currency} {i.total_amount}", i.status] for i in invs],
            })
        if "expenses.read" in ctx.permissions and "expenses" in matched_keys:
            exps = db.scalars(
                select(Expense).where(Expense.organization_id == org_id).order_by(Expense.expense_date.desc()).limit(15)
            ).all()
            summary_parts.append(f"Ditemukan {len(exps)} catatan pengeluaran.")
            blocks.append({
                "type": "table",
                "title": "Pengeluaran Terbaru",
                "columns": ["Tanggal", "Kategori", "Nominal", "Status"],
                "rows": [[str(e.expense_date), e.category, f"{e.currency} {e.amount}", e.status] for e in exps],
            })

    # Kanban domain
    if "kanban" in matched_keys:
        stmt = select(KanbanTicket).where(KanbanTicket.organization_id == org_id)
        if "kanban.manage" not in ctx.permissions:
            stmt = stmt.where((KanbanTicket.assignee_id == ctx.user.id) | (KanbanTicket.reported_by_id == ctx.user.id))
        tks = db.scalars(stmt.order_by(KanbanTicket.created_at.desc()).limit(15)).all()
        summary_parts.append(f"Menampilkan {len(tks)} tiket Kanban yang dapat Anda akses.")
        blocks.append({
            "type": "table",
            "title": "Tiket Kanban",
            "columns": ["Kode", "Subject", "Stage", "Priority"],
            "rows": [[t.ticket_code, t.subject, t.stage_key, t.priority] for t in tks],
        })

    # Projects domain
    if "projects" in matched_keys:
        projs = db.scalars(select(Project).where(Project.organization_id == org_id).limit(15)).all()
        summary_parts.append(f"Ditemukan {len(projs)} proyek.")
        blocks.append({
            "type": "table",
            "title": "Daftar Proyek",
            "columns": ["Kode", "Nama", "Anggaran", "Status"],
            "rows": [[p.code, p.name, f"{p.currency} {p.budget_amount}", p.status] for p in projs],
        })

    # CRM domain
    if "crm" in matched_keys:
        leads = db.scalars(select(Lead).where(Lead.organization_id == org_id).limit(10)).all()
        opps = db.scalars(select(Opportunity).where(Opportunity.organization_id == org_id).limit(10)).all()
        custs = db.scalars(select(Customer).where(Customer.organization_id == org_id).limit(10)).all()
        summary_parts.append(f"CRM: {len(custs)} pelanggan, {len(leads)} lead, {len(opps)} peluang.")
        blocks.append({
            "type": "table",
            "title": "Prospek & Lead CRM",
            "columns": ["Nama", "Perusahaan", "Status"],
            "rows": [[l.name, l.company or "-", l.status] for l in leads],
        })

    # Assets domain
    if "assets" in matched_keys:
        assets = db.scalars(select(Asset).where(Asset.organization_id == org_id).limit(15)).all()
        summary_parts.append(f"Ditemukan {len(assets)} aset terdaftar.")
        blocks.append({
            "type": "table",
            "title": "Daftar Aset",
            "columns": ["Tag", "Nama", "Kategori", "Status"],
            "rows": [[a.asset_tag, a.name, a.category, a.status] for a in assets],
        })

    # Default overview response tailored strictly to user permissions
    if not blocks:
        allowed_divs = _allowed_division_labels(ctx.permissions)
        summary_parts.append(
            f"Halo {ctx.user.full_name}! Saya asisten {ctx.organization.name} pada cakupan {branch_name or scope_label}. "
            f"Anda dapat bertanya seputar data yang sesuai dengan hak akses divisi Anda."
        )
        blocks.append({
            "type": "list",
            "title": "Divisi & Data yang Dapat Anda Tanyakan",
            "items": allowed_divs or ["Akses umum workspace"],
        })

    return " ".join(summary_parts), {
        "kind": "answer",
        "scope": scope,
        "scope_label": branch_name or scope_label,
        "allowed_divisions": _allowed_division_labels(ctx.permissions),
        "blocks": blocks,
    }


def _try_external_llm(cfg: ChatbotConfig, ctx: AuthContext, scope_label: str, query: str, fallback_text: str) -> str | None:
    if not cfg.base_url or not cfg.api_key:
        return None
    endpoint = cfg.base_url.rstrip("/")
    if not endpoint.endswith("/chat/completions"):
        endpoint = f"{endpoint}/chat/completions"
    sys_prompt = cfg.system_prompt or (
        f"Anda adalah asisten ERP untuk workspace '{ctx.organization.name}' dengan cakupan '{scope_label}'. "
        f"Pengguna yang bertanya: {ctx.user.full_name}. "
        "Jawab hanya berdasarkan konteks data terfilter berikut dan tolak jika di luar izin pengguna."
    )
    try:
        with httpx.Client(timeout=8.0) as client:
            resp = client.post(
                endpoint,
                headers={"Authorization": f"Bearer {cfg.api_key}", "Content-Type": "application/json"},
                json={
                    "model": cfg.model_name,
                    "messages": [
                        {"role": "system", "content": f"{sys_prompt}\n\nKonteks Data:\n{fallback_text}"},
                        {"role": "user", "content": query},
                    ],
                    "temperature": 0.2,
                },
            )
            if 200 <= resp.status_code < 300:
                data = resp.json()
                return data["choices"][0]["message"]["content"]
    except Exception:
        return None
    return None


class ChatbotConfigUpdate(BaseModel):
    provider_name: str = Field(default="builtin", max_length=80)
    base_url: str | None = Field(default=None, max_length=500)
    model_name: str = Field(default="lst-erp-assistant", max_length=120)
    api_key: str | None = Field(default=None, max_length=500)
    system_prompt: str | None = None
    is_enabled: bool = True


class ChatbotAskIn(BaseModel):
    message: str = Field(min_length=1, max_length=2000)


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
            "is_enabled": True,
        }
    return {
        "provider_name": cfg.provider_name,
        "base_url": cfg.base_url,
        "model_name": cfg.model_name,
        "has_api_key": bool(cfg.api_key),
        "system_prompt": cfg.system_prompt,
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
        cfg = ChatbotConfig(organization_id=ctx.organization.id)
        db.add(cfg)
    cfg.provider_name = payload.provider_name.strip()
    cfg.base_url = payload.base_url.strip() if payload.base_url else None
    cfg.model_name = payload.model_name.strip()
    if payload.api_key is not None and payload.api_key.strip():
        cfg.api_key = payload.api_key.strip()
    cfg.system_prompt = payload.system_prompt
    cfg.is_enabled = payload.is_enabled
    db.commit()
    db.refresh(cfg)
    return {
        "provider_name": cfg.provider_name,
        "base_url": cfg.base_url,
        "model_name": cfg.model_name,
        "has_api_key": bool(cfg.api_key),
        "system_prompt": cfg.system_prompt,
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
    return {
        "organization_name": ctx.organization.name,
        "user_name": ctx.user.full_name,
        "scope": scope,
        "branch_id": branch_id,
        "scope_label": branch_name or scope_label,
        "allowed_divisions": _allowed_division_labels(ctx.permissions),
        "model_name": cfg.model_name if cfg else "lst-erp-assistant",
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

    answer_text, answer_payload = _build_interactive_response(
        db,
        ctx=ctx,
        query=payload.message,
        scope=scope,
        scope_label=scope_label,
        branch_name=branch_name,
    )

    # Optionally enrich text via single configured OpenAI-compatible endpoint (never bypassing refusals!)
    if answer_payload.get("kind") == "answer":
        cfg = db.scalar(select(ChatbotConfig).where(ChatbotConfig.organization_id == ctx.organization.id))
        if cfg and cfg.is_enabled and cfg.base_url and cfg.api_key:
            llm_reply = _try_external_llm(cfg, ctx, branch_name or scope_label, payload.message, answer_text)
            if llm_reply:
                answer_text = llm_reply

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
