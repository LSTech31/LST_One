"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { BrandLogoMark } from "@/components/LandingPage";
import { useAuth } from "@/lib/auth";

type HelpCategory = "Semua" | "Keuangan" | "Operasional" | "Rantai Pasok" | "SDM & CRM" | "Platform";

interface GuideModule {
  id: string;
  title: string;
  category: Exclude<HelpCategory, "Semua">;
  href: string;
  summary: string;
  permissions: string[];
  workflow: string[];
  rules: string[];
}

const GUIDE_MODULES: GuideModule[] = [
  {
    id: "finance",
    title: "Keuangan & Akuntansi (Double-Entry)",
    category: "Keuangan",
    href: "/finance",
    summary: "Inti pencatatan keuangan menggunakan prinsip double-entry: setiap transaksi memiliki debit dan kredit yang seimbang.",
    permissions: ["finance.read", "finance.write", "finance.post"],
    workflow: [
      "Klik 'Seed Default Accounts' untuk membuat Bagan Akun standar (Kas 1000, Piutang 1200, Persediaan 1400, Aset 1500, Hutang 2000, Modal 3000, Pendapatan 4000, Beban 6000).",
      "Buat periode fiskal (mis. 2026-Q4) agar transaksi terkontrol berdasarkan tanggal.",
      "Buat jurnal manual dalam status Draft, lalu Posting setelah total Debit = total Kredit.",
      "Pantau Neraca Saldo (Trial Balance), Laba Rugi (P&L), dan Neraca (Balance Sheet) secara langsung.",
    ],
    rules: [
      "Jurnal yang tidak seimbang (Debit != Kredit) otomatis ditolak oleh backend.",
      "Jurnal yang sudah Posted bersifat imutabel (tidak dapat diedit atau dihapus).",
      "Koreksi jurnal hanya dilakukan lewat fitur Reverse (membuat jurnal pembalik otomatis).",
    ],
  },
  {
    id: "invoices",
    title: "Faktur & Piutang (Invoicing & AR)",
    category: "Operasional",
    href: "/invoices",
    summary: "Penerbitan faktur pelanggan yang terhubung langsung ke Proyek, Piutang Usaha (AR), Pajak, dan Kas.",
    permissions: ["invoices.read", "invoices.write"],
    workflow: [
      "Pastikan data Pelanggan sudah terdaftar di menu Pelanggan.",
      "Buat faktur Draft dengan rincian item, kuantitas, harga satuan, dan tarif pajak.",
      "Klik Issue untuk menerbitkan faktur dan otomatis membentuk jurnal AR / Pendapatan / Pajak.",
      "Catat pembayaran (penuh atau sebagian) dengan idempotency key agar pembayaran tidak ganda.",
    ],
    rules: [
      "Pembayaran tidak boleh melebihi sisa tagihan.",
      "Faktur yang sudah memiliki pembayaran tidak bisa di-void.",
    ],
  },
  {
    id: "expenses",
    title: "Pengeluaran (Expenses)",
    category: "Operasional",
    href: "/expenses",
    summary: "Pencatatan biaya operasional dan biaya proyek lengkap dengan alur persetujuan dan penjurnalan otomatis.",
    permissions: ["expenses.read", "expenses.write", "expenses.approve"],
    workflow: [
      "Karyawan mengajukan pengeluaran (kategori, deskripsi, nominal, mata uang, tanggal, proyek opsional).",
      "Manajer menyetujui (Approve) sehingga otomatis tercatat Debit Beban 6000 dan Kredit Biaya Akrual 2100.",
      "Saat dibayar kembali (Reimburse), sistem otomatis membalik akrual dan mengurangi Kas 1000.",
    ],
    rules: [
      "Nominal wajib lebih besar dari 0 dan menggunakan tipe Decimal/NUMERIC (tanpa float).",
      "Hanya pengeluaran berstatus Approved yang bisa di-reimburse.",
    ],
  },
  {
    id: "projects",
    title: "Proyek, Tugas & Timesheet",
    category: "Operasional",
    href: "/projects",
    summary: "Manajemen pengerjaan proyek, tugas tim, pencatatan jam kerja (timesheet), dan kalkulasi profitabilitas proyek.",
    permissions: ["projects.read", "projects.write", "timesheets.write", "timesheets.approve"],
    workflow: [
      "Buat proyek baru dan hubungkan ke Pelanggan serta tentukan anggaran.",
      "Tambahkan tugas dan atur prioritas serta status pengerjaan.",
      "Catat jam kerja di Timesheet lalu setujui (Approve) untuk masuk ke perhitungan biaya tenaga kerja.",
      "Profitabilitas proyek = Total Faktur Terbit - (Biaya Jam Kerja Approved + Pengeluaran Approved).",
    ],
    rules: [
      "Tanggal selesai proyek tidak boleh lebih awal dari tanggal mulai.",
      "Durasi timesheet dibatasi 1 sampai 1440 menit per entri.",
    ],
  },
  {
    id: "customers-vendors",
    title: "Pelanggan & Pemasok",
    category: "Operasional",
    href: "/customers",
    summary: "Direktori bersama pihak ketiga (counterparty) yang dipakai ulang oleh Proyek, Faktur, CRM, Pengadaan, dan Aset.",
    permissions: ["customers.read", "customers.write", "vendors.read", "vendors.write"],
    workflow: [
      "Daftarkan kode unik, nama, email valid, mata uang ISO 4217, dan syarat pembayaran (Net days untuk pemasok).",
      "Gunakan tombol Archive untuk menonaktifkan pelanggan lama tanpa menghilangkan histori faktur.",
    ],
    rules: [
      "Kode pelanggan dan pemasok wajib unik di dalam satu organisasi.",
      "Format email dan kode mata uang divalidasi di frontend dan backend.",
    ],
  },
  {
    id: "procurement",
    title: "Pengadaan (Procurement)",
    category: "Rantai Pasok",
    href: "/procurement",
    summary: "Alur pembelian terstruktur mulai dari Purchase Request (PR), Purchase Order (PO), hingga Goods Receipt Note (GRN).",
    permissions: ["procurement.read", "procurement.write", "procurement.approve"],
    workflow: [
      "Ajukan Purchase Request (PR) beserta estimasi biaya.",
      "Manajer menyetujui PR, lalu buat Purchase Order (PO) ke Pemasok dengan daftar produk.",
      "Setujui PO (Approve) lalu terima barang lewat Goods Receipt (GRN) ke gudang tujuan.",
      "Saat GRN dibuat, stok barang otomatis bertambah dan jurnal Persediaan 1400 / Hutang 2000 terposting.",
    ],
    rules: [
      "Hanya PO berstatus Approved atau Issued yang dapat diterima (GRN).",
    ],
  },
  {
    id: "inventory",
    title: "Stok Barang & Gudang (Inventory)",
    category: "Rantai Pasok",
    href: "/inventory",
    summary: "Buku besar mutasi stok append-only untuk menjaga akurasi jumlah dan valuasi persediaan.",
    permissions: ["inventory.read", "inventory.write"],
    workflow: [
      "Daftarkan produk beserta SKU unik, satuan, harga pokok, dan harga jual.",
      "Buat gudang (Warehouse) tempat penyimpanan stok.",
      "Catat stok masuk, keluar, atau penyesuaian lewat Stock Movement (tidak pernah menimpa angka stok langsung).",
      "Lihat total valuasi persediaan secara real-time di halaman Stok Barang.",
    ],
    rules: [
      "Sistem menolak pergerakan keluar yang menyebabkan stok minus (INSUFFICIENT_STOCK).",
      "Setiap mutasi tercatat dalam jejak audit.",
    ],
  },
  {
    id: "assets",
    title: "Manajemen Aset & Penyusutan",
    category: "Rantai Pasok",
    href: "/assets",
    summary: "Registrasi aset tetap, histori penugasan pemegang, perawatan, dan perhitungan penyusutan otomatis.",
    permissions: ["assets.read", "assets.write"],
    workflow: [
      "Daftarkan aset dengan tag unik, kategori, biaya perolehan, nilai residu, dan umur manfaat (bulan).",
      "Assign aset ke karyawan/lokasi agar histori pemegang tercatat rapi.",
      "Catat log perawatan (maintenance) jika ada biaya perbaikan.",
      "Klik Run Dep. untuk menjalankan penyusutan garis lurus bulanan (auto-posting jurnal 6100 / 1590).",
    ],
    rules: [
      "Penyusutan otomatis berhenti saat aset sudah tersusut penuh.",
    ],
  },
  {
    id: "hr",
    title: "Sumber Daya Manusia (HR)",
    category: "SDM & CRM",
    href: "/hr",
    summary: "Pengelolaan data karyawan, struktur organisasi, absensi, pengajuan cuti, dan evaluasi kinerja.",
    permissions: ["hr.read", "hr.write", "hr.approve"],
    workflow: [
      "Tambahkan karyawan dengan kode unik, nama, email valid, jabatan, dan tanggal bergabung.",
      "Catat kehadiran harian dan ajukan permintaan cuti.",
      "Atasan menyetujui cuti (Approve) dan mencatat ulasan kinerja periodik (rating 1-5).",
    ],
    rules: [
      "Tanggal selesai cuti tidak boleh lebih awal dari tanggal mulai.",
    ],
  },
  {
    id: "crm",
    title: "CRM & Penjualan",
    category: "SDM & CRM",
    href: "/crm",
    summary: "Alur akuisisi pelanggan dari prospek (Lead), peluang (Opportunity), penawaran (Quotation), hingga tiket dukungan.",
    permissions: ["crm.read", "crm.write"],
    workflow: [
      "Catat Lead baru dari berbagai sumber pemasaran.",
      "Klik Convert to Customer untuk mengubah Lead menjadi data Pelanggan resmi.",
      "Buat Opportunity di pipeline dan Quotation penawaran harga.",
      "Saat Quotation diterima (Accept), sistem otomatis membuat Proyek pengiriman baru.",
    ],
    rules: [
      "Probabilitas peluang dibatasi antara 0% sampai 100%.",
    ],
  },
  {
    id: "analytics",
    title: "Analitik & Laporan",
    category: "Platform",
    href: "/analytics",
    summary: "Ringkasan KPI lintas domain dan ekspor data laporan ke CSV sesuai hak akses pengguna.",
    permissions: ["analytics.read", "analytics.export"],
    workflow: [
      "Pantau Total Tagihan, Kas Terkumpul, Piutang Aktif, Beban Disetujui, dan Pipeline CRM di Beranda.",
      "Buka menu Laporan untuk membaca Laba Rugi, Neraca, dan mengunduh ekspor faktur CSV.",
    ],
    rules: [
      "Semua angka selalu terisolasi per organisasi dan mengikuti izin RBAC pengguna.",
    ],
  },
  {
    id: "platform",
    title: "Pengaturan, White-Label & SaaS",
    category: "Platform",
    href: "/settings",
    summary: "Konfigurasi profil organisasi, branding white-label, pengguna, peran (RBAC), audit log, dan mode SaaS/Self-Hosted.",
    permissions: ["org.read", "org.manage", "users.manage", "roles.manage", "audit.read"],
    workflow: [
      "Ubah nama aplikasi, warna utama, warna aksen, headline login, dan footer di menu Pengaturan.",
      "Kelola cabang, departemen, pengguna, dan izin peran dari API Platform Core.",
      "Pantau Audit Log untuk melihat seluruh aktivitas penting beserta timestamp UTC.",
    ],
    rules: [
      "Mode self-hosted berjalan mandiri tanpa membutuhkan control-db SaaS.",
      "Mode SaaS memisahkan data setiap tenant ke database PostgreSQL tersendiri.",
    ],
  },
];

const FAQS = [
  {
    q: "Mengapa saya tidak bisa mengedit jurnal yang sudah Posted?",
    a: "Sesuai standar akuntansi double-entry, jurnal yang sudah diposting bersifat imutabel agar jejak audit keuangan selalu akurat. Untuk mengoreksi, gunakan tombol Reverse agar sistem membuat jurnal pembalik otomatis, lalu buat jurnal pengganti yang benar.",
  },
  {
    q: "Apa perbedaan mode Self-Hosted dan Cloud SaaS?",
    a: "Mode Self-Hosted menjalankan aplikasi secara mandiri dengan satu database PostgreSQL (tenant-db) tanpa ketergantungan ke control-db. Mode Cloud SaaS mengaktifkan control-db untuk registri tenant, pemetaan domain, dan isolasi database per tenant.",
  },
  {
    q: "Bagaimana cara mengganti mata uang dan warna brand?",
    a: "Mata uang dasar dan timezone dipilih saat membuat ruang kerja baru. Warna utama, warna aksen, nama aplikasi, headline, dan footer dapat disesuaikan kapan saja di menu Pengaturan.",
  },
  {
    q: "Kenapa beberapa menu tidak muncul di sidebar saya?",
    a: "Navigasi sidebar otomatis menyesuaikan dengan izin (RBAC) peran akun Anda. Hubungi Administrator atau Owner organisasi jika Anda memerlukan akses tambahan ke modul tertentu.",
  },
];

const CATEGORIES: HelpCategory[] = ["Semua", "Keuangan", "Operasional", "Rantai Pasok", "SDM & CRM", "Platform"];

function WorkflowDiagram() {
  return (
    <div
      style={{
        background: "linear-gradient(135deg, #061320 0%, #0f1f2c 100%)",
        borderRadius: 14,
        padding: "1.25rem",
        border: "1px solid rgba(34, 211, 238, 0.28)",
        color: "#f1f5f9",
        overflowX: "auto",
      }}
    >
      <div style={{ fontSize: "0.82rem", color: "#67e8f9", fontWeight: 700, marginBottom: "0.75rem", textTransform: "uppercase", letterSpacing: "0.06em" }}>
        Alur Integrasi Lintas Modul ERP
      </div>
      <svg viewBox="0 0 880 185" style={{ width: "100%", minWidth: 680, height: "auto", display: "block" }} role="img" aria-label="Diagram alur integrasi lintas modul LST Business Suite">
        <defs>
          <marker id="arrowCyan" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#22d3ee" />
          </marker>
        </defs>

        {/* Row 1: Revenue / Project flow */}
        {[
          { x: 10, y: 18, w: 120, title: "CRM Lead", sub: "Prospek" },
          { x: 170, y: 18, w: 125, title: "Pelanggan", sub: "Customer & Quote" },
          { x: 335, y: 18, w: 125, title: "Proyek", sub: "Task & Timesheet" },
          { x: 500, y: 18, w: 145, title: "Faktur & Biaya", sub: "Invoice / Expense" },
        ].map((n) => (
          <g key={n.title}>
            <rect x={n.x} y={n.y} width={n.w} height={54} rx={10} fill="#081a2b" stroke="rgba(34,211,238,0.45)" strokeWidth="1.5" />
            <text x={n.x + n.w / 2} y={n.y + 24} textAnchor="middle" fill="#ffffff" fontSize="13" fontWeight="700">{n.title}</text>
            <text x={n.x + n.w / 2} y={n.y + 42} textAnchor="middle" fill="#94a3b8" fontSize="10.5">{n.sub}</text>
          </g>
        ))}

        <line x1="130" y1="45" x2="168" y2="45" stroke="#22d3ee" strokeWidth="2" markerEnd="url(#arrowCyan)" />
        <line x1="295" y1="45" x2="333" y2="45" stroke="#22d3ee" strokeWidth="2" markerEnd="url(#arrowCyan)" />
        <line x1="460" y1="45" x2="498" y2="45" stroke="#22d3ee" strokeWidth="2" markerEnd="url(#arrowCyan)" />
        <path d="M 645 45 L 675 45 L 675 88 L 702 88" fill="none" stroke="#22d3ee" strokeWidth="2" markerEnd="url(#arrowCyan)" />

        {/* Row 2: Supply chain / Asset flow */}
        {[
          { x: 10, y: 112, w: 120, title: "Pemasok", sub: "Vendor" },
          { x: 170, y: 112, w: 125, title: "Pengadaan", sub: "PR, PO & GRN" },
          { x: 335, y: 112, w: 125, title: "Stok Barang", sub: "Stock Movement" },
          { x: 500, y: 112, w: 145, title: "Aset Tetap", sub: "Penyusutan Bulanan" },
        ].map((n) => (
          <g key={n.title}>
            <rect x={n.x} y={n.y} width={n.w} height={54} rx={10} fill="#081a2b" stroke="rgba(34,211,238,0.45)" strokeWidth="1.5" />
            <text x={n.x + n.w / 2} y={n.y + 24} textAnchor="middle" fill="#ffffff" fontSize="13" fontWeight="700">{n.title}</text>
            <text x={n.x + n.w / 2} y={n.y + 42} textAnchor="middle" fill="#94a3b8" fontSize="10.5">{n.sub}</text>
          </g>
        ))}

        <line x1="130" y1="139" x2="168" y2="139" stroke="#22d3ee" strokeWidth="2" markerEnd="url(#arrowCyan)" />
        <line x1="295" y1="139" x2="333" y2="139" stroke="#22d3ee" strokeWidth="2" markerEnd="url(#arrowCyan)" />
        <path d="M 460 139 L 478 139 L 478 96 L 702 96" fill="none" stroke="#22d3ee" strokeWidth="1.6" strokeDasharray="4 4" markerEnd="url(#arrowCyan)" />
        <path d="M 645 139 L 675 139 L 675 104 L 702 104" fill="none" stroke="#22d3ee" strokeWidth="2" markerEnd="url(#arrowCyan)" />

        {/* Central Finance GL Node */}
        <rect x="705" y="54" width="165" height="78" rx={12} fill="#007b91" stroke="#67e8f9" strokeWidth="2" />
        <text x="787" y="83" textAnchor="middle" fill="#ffffff" fontSize="14" fontWeight="800">Buku Besar (GL)</text>
        <text x="787" y="102" textAnchor="middle" fill="#e6f4f7" fontSize="10.5">Jurnal Double-Entry</text>
        <text x="787" y="118" textAnchor="middle" fill="#e6f4f7" fontSize="10.5">Neraca &amp; Laba Rugi</text>
      </svg>
    </div>
  );
}

export default function HelpPage() {
  const { user, branding } = useAuth();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<HelpCategory>("Semua");
  const [openId, setOpenId] = useState<string>("finance");

  const filteredModules = useMemo(() => {
    const q = query.trim().toLowerCase();
    return GUIDE_MODULES.filter((m) => {
      if (category !== "Semua" && m.category !== category) return false;
      if (!q) return true;
      return (
        m.title.toLowerCase().includes(q) ||
        m.summary.toLowerCase().includes(q) ||
        m.workflow.some((w) => w.toLowerCase().includes(q)) ||
        m.rules.some((r) => r.toLowerCase().includes(q))
      );
    });
  }, [query, category]);

  const content = (
    <div className="grid" style={{ gap: "1.25rem" }}>
      <WorkflowDiagram />

      <div className="card" style={{ display: "flex", flexWrap: "wrap", gap: "0.75rem", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ flex: "1 1 260px" }}>
          <input
            className="input"
            type="search"
            placeholder="Cari modul, alur kerja, atau istilah ERP (mis. jurnal, GRN, cuti)..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Cari panduan ERP"
          />
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.45rem" }}>
          {CATEGORIES.map((cat) => {
            const active = category === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`btn btn-sm ${active ? "btn-primary" : ""}`}
                style={active ? { background: "#007b91", borderColor: "#007b91", color: "#fff" } : undefined}
              >
                {cat}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid" style={{ gap: "0.85rem" }}>
        {filteredModules.length === 0 ? (
          <div className="card" style={{ color: "var(--text-muted)", textAlign: "center", padding: "2rem" }}>
            Tidak ada panduan yang cocok dengan pencarian Anda.
          </div>
        ) : (
          filteredModules.map((mod) => {
            const isOpen = openId === mod.id || query.trim().length > 0;
            return (
              <section key={mod.id} id={mod.id} className="card" style={{ padding: 0, overflow: "hidden" }}>
                <button
                  type="button"
                  onClick={() => setOpenId((prev) => (prev === mod.id ? "" : mod.id))}
                  aria-expanded={isOpen}
                  style={{
                    width: "100%",
                    background: isOpen ? "#f4f7f9" : "#ffffff",
                    border: "none",
                    padding: "1.1rem 1.25rem",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "1rem",
                    cursor: "pointer",
                    textAlign: "left",
                  }}
                >
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: "0.6rem", flexWrap: "wrap" }}>
                      <strong style={{ fontSize: "1rem", color: "#162c3d" }}>{mod.title}</strong>
                      <span className="badge badge-blue">{mod.category}</span>
                    </div>
                    <p style={{ margin: "0.28rem 0 0", fontSize: "0.86rem", color: "#4a5568" }}>
                      {mod.summary}
                    </p>
                  </div>
                  <span style={{ fontSize: "1.1rem", color: "#007b91", fontWeight: 700, flexShrink: 0 }}>
                    {isOpen ? "-" : "+"}
                  </span>
                </button>

                {isOpen && (
                  <div style={{ padding: "1.15rem 1.25rem", borderTop: "1px solid #d8e1e8", display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: "1.25rem" }}>
                    <div>
                      <h4 style={{ margin: "0 0 0.5rem", fontSize: "0.86rem", color: "#162c3d" }}>Alur Kerja</h4>
                      <ol style={{ margin: 0, paddingLeft: "1.2rem", fontSize: "0.85rem", color: "#334155", display: "flex", flexDirection: "column", gap: "0.4rem", lineHeight: 1.5 }}>
                        {mod.workflow.map((step) => (
                          <li key={step}>{step}</li>
                        ))}
                      </ol>
                    </div>
                    <div>
                      <h4 style={{ margin: "0 0 0.5rem", fontSize: "0.86rem", color: "#162c3d" }}>Aturan Penting &amp; Validasi</h4>
                      <ul style={{ margin: "0 0 0.85rem", paddingLeft: "1.2rem", fontSize: "0.85rem", color: "#334155", display: "flex", flexDirection: "column", gap: "0.35rem", lineHeight: 1.5 }}>
                        {mod.rules.map((r) => (
                          <li key={r}>{r}</li>
                        ))}
                      </ul>
                      <div style={{ fontSize: "0.76rem", color: "#64748b", marginBottom: "0.75rem" }}>
                        <strong>Izin RBAC:</strong> {mod.permissions.join(", ")}
                      </div>
                      {user && (
                        <Link href={mod.href} className="btn btn-sm btn-primary" style={{ background: "#007b91", borderColor: "#007b91" }}>
                          Buka Modul
                        </Link>
                      )}
                    </div>
                  </div>
                )}
              </section>
            );
          })
        )}
      </div>

      <section className="card">
        <h3 style={{ margin: "0 0 0.9rem", color: "#162c3d" }}>Pertanyaan Umum (FAQ)</h3>
        <div className="grid grid-2">
          {FAQS.map((f) => (
            <div key={f.q} style={{ background: "#f4f7f9", border: "1px solid #d8e1e8", borderRadius: 10, padding: "1rem" }}>
              <strong style={{ display: "block", fontSize: "0.9rem", color: "#162c3d", marginBottom: "0.35rem" }}>{f.q}</strong>
              <p style={{ margin: 0, fontSize: "0.84rem", color: "#4a5568", lineHeight: 1.55 }}>{f.a}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );

  if (user) {
    return (
      <AppShell
        title="Panduan & Pusat Bantuan ERP"
        subtitle="Dokumentasi lengkap seluruh modul, alur integrasi lintas domain, aturan akuntansi, dan FAQ"
      >
        {content}
      </AppShell>
    );
  }

  return (
    <div style={{ minHeight: "100vh", background: "#f4f7f9" }}>
      <header
        style={{
          background: "#061320",
          borderBottom: "1px solid rgba(34, 211, 238, 0.2)",
          padding: "1rem 1.5rem",
        }}
      >
        <div style={{ maxWidth: 1180, margin: "0 auto", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "1rem", flexWrap: "wrap" }}>
          <Link href="/" style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
            <BrandLogoMark size={30} dark />
            <span style={{ color: "#67e8f9", fontSize: "0.78rem", fontWeight: 600 }}>Pusat Bantuan ERP</span>
          </Link>
          <div style={{ display: "flex", gap: "0.6rem" }}>
            <Link href="/login" style={{ color: "#f1f5f9", border: "1px solid rgba(34,211,238,0.35)", borderRadius: 8, padding: "0.42rem 0.85rem", fontSize: "0.84rem", fontWeight: 600 }}>
              Masuk
            </Link>
            <Link href="/register" style={{ background: "#00abc9", color: "#061320", borderRadius: 8, padding: "0.44rem 0.95rem", fontSize: "0.84rem", fontWeight: 700 }}>
              Buat Ruang Kerja
            </Link>
          </div>
        </div>
      </header>
      <main style={{ maxWidth: 1180, margin: "0 auto", padding: "2rem 1.5rem 3.5rem" }}>
        <div style={{ marginBottom: "1.5rem" }}>
          <h1 style={{ margin: "0 0 0.35rem", fontSize: "1.85rem", color: "#162c3d" }}>
            Panduan Lengkap {branding.app_name}
          </h1>
          <p style={{ margin: 0, color: "#4a5568", fontSize: "0.95rem" }}>
            Pahami bagaimana seluruh modul ERP saling terhubung mulai dari CRM, proyek, pengadaan, stok, aset, HR, hingga pembukuan double-entry.
          </p>
        </div>
        {content}
      </main>
    </div>
  );
}
