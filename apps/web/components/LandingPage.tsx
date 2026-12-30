"use client";

import React from "react";
import Link from "next/link";
import { BrandingProfile } from "@/lib/auth";

export function BrandLogoMark({
  size = 34,
  logoUrl,
  alt = "LST One Logo",
}: {
  size?: number;
  dark?: boolean;
  logoUrl?: string | null;
  alt?: string;
}) {
  const src = logoUrl || "/images/lst-one-logo.png";
  return (
    <img
      src={src}
      alt={alt}
      width={size}
      height={size}
      style={{
        height: size,
        width: size,
        borderRadius: 6,
        objectFit: "contain",
        display: "block",
        flexShrink: 0,
      }}
    />
  );
}

const MODULES = [
  {
    title: "Keuangan & Buku Besar",
    desc: "Akuntansi double-entry, periode fiskal, jurnal imutabel, pembalikan otomatis, Neraca dan Laba Rugi.",
    color: "#007b91",
    bg: "#e6f4f7",
    href: "/help#finance",
    icon: "M3 17l6-6 4 4 8-8M14 7h7v7",
  },
  {
    title: "Proyek & Timesheet",
    desc: "Kelola milestone, tugas, jam kerja tim, dan pantau profitabilitas proyek secara langsung.",
    color: "#162c3d",
    bg: "#eef2f6",
    href: "/help#projects",
    icon: "M4 6h16M4 12h10M4 18h6M16 14l2 2 4-4",
  },
  {
    title: "Pengadaan & Stok Barang",
    desc: "Purchase Request, persetujuan PO, Goods Receipt, dan buku besar mutasi stok append-only.",
    color: "#007b91",
    bg: "#e6f4f7",
    href: "/help#inventory",
    icon: "M21 8l-9-5-9 5v8l9 5 9-5V8zM3 8l9 5 9-5M12 13v8",
  },
  {
    title: "Aset & Penyusutan",
    desc: "Registrasi aset, riwayat pemegang, log perawatan, dan jurnal penyusutan garis lurus.",
    color: "#162c3d",
    bg: "#eef2f6",
    href: "/help#assets",
    icon: "M4 7h16v10H4zM8 21h8M12 17v4",
  },
  {
    title: "SDM & Karyawan",
    desc: "Direktori karyawan, absensi, pengajuan cuti dengan alur persetujuan, dan evaluasi kinerja.",
    color: "#007b91",
    bg: "#e6f4f7",
    href: "/help#hr",
    icon: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-3.87",
  },
  {
    title: "CRM & Pertumbuhan",
    desc: "Kelola prospek, pipeline peluang, penawaran yang dapat dikonversi ke proyek, dan tiket layanan.",
    color: "#162c3d",
    bg: "#eef2f6",
    href: "/help#crm",
    icon: "M12 2l3.09 6.26L22 9.27l-5 4.87L18.18 21 12 17.77 5.82 21 7 14.14l-5-4.87 6.91-1.01L12 2z",
  },
];

export function DashboardPreviewSvg() {
  return (
    <div
      style={{
        background: "#081523",
        borderRadius: 18,
        padding: "1.1rem",
        border: "1px solid rgba(34, 211, 238, 0.28)",
        boxShadow: "0 24px 64px rgba(6, 19, 32, 0.45)",
      }}
    >
      <div style={{ display: "flex", gap: 6, marginBottom: "0.9rem", alignItems: "center" }}>
        <span style={{ width: 10, height: 10, borderRadius: "50%", background: "#f43f5e" }} />
        <span style={{ width: 10, height: 10, borderRadius: "50%", background: "#f59e0b" }} />
        <span style={{ width: 10, height: 10, borderRadius: "50%", background: "#10b981" }} />
        <span style={{ marginLeft: "0.6rem", fontSize: "0.72rem", color: "#94a3b8" }}>
          LST Business Suite | Ringkasan Eksekutif
        </span>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "0.65rem", marginBottom: "0.9rem" }}>
        {[
          { label: "Pendapatan", value: "Rp 1,28 M", delta: "+18,4%" },
          { label: "Piutang Aktif", value: "Rp 142 Jt", delta: "4 faktur" },
          { label: "Margin Bersih", value: "34,2%", delta: "GL Seimbang" },
        ].map((kpi) => (
          <div
            key={kpi.label}
            style={{
              background: "#081a2b",
              border: "1px solid rgba(34, 211, 238, 0.18)",
              borderRadius: 10,
              padding: "0.7rem",
            }}
          >
            <div style={{ fontSize: "0.68rem", color: "#94a3b8" }}>{kpi.label}</div>
            <div style={{ fontSize: "1.02rem", fontWeight: 700, color: "#f1f5f9", marginTop: "0.18rem" }}>
              {kpi.value}
            </div>
            <div style={{ fontSize: "0.66rem", color: "#22d3ee", marginTop: "0.15rem" }}>{kpi.delta}</div>
          </div>
        ))}
      </div>
      <svg viewBox="0 0 420 120" width="100%" height="120" aria-hidden="true">
        <defs>
          <linearGradient id="lstCyanArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#00abc9" stopOpacity="0.48" />
            <stop offset="100%" stopColor="#00abc9" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        <path d="M0 95 L50 82 L105 88 L160 60 L215 68 L270 40 L325 48 L380 22 L420 28 L420 120 L0 120 Z" fill="url(#lstCyanArea)" />
        <path d="M0 95 L50 82 L105 88 L160 60 L215 68 L270 40 L325 48 L380 22 L420 28" fill="none" stroke="#22d3ee" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M0 106 L50 98 L105 101 L160 85 L215 80 L270 74 L325 66 L380 58 L420 52" fill="none" stroke="#67e8f9" strokeWidth="2" strokeDasharray="5 5" strokeLinecap="round" opacity="0.7" />
      </svg>
    </div>
  );
}

export function LandingPage({ branding }: { branding: BrandingProfile }) {
  return (
    <div style={{ minHeight: "100vh", background: "#f4f7f9", color: "#1e242b" }}>
      <div
        style={{
          background:
            "radial-gradient(900px 420px at 80% 10%, rgba(0, 171, 201, 0.22), transparent 60%), radial-gradient(700px 420px at 10% 90%, rgba(34, 211, 238, 0.12), transparent 60%), linear-gradient(180deg, #061320 0%, #0f1f2c 100%)",
          color: "#f1f5f9",
        }}
      >
        <header
          style={{
            maxWidth: 1180,
            margin: "0 auto",
            padding: "1.15rem 1.5rem",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "1rem",
            borderBottom: "1px solid rgba(34, 211, 238, 0.14)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
            <BrandLogoMark size={32} dark />
            <span style={{ fontSize: "0.75rem", color: "#67e8f9", fontWeight: 600, borderLeft: "1px solid rgba(255,255,255,0.2)", paddingLeft: "0.75rem" }}>
              Business Suite
            </span>
          </div>
          <nav style={{ display: "flex", gap: "0.65rem", alignItems: "center", flexWrap: "wrap" }}>
            <Link
              href="/help"
              style={{
                color: "#cbd5e1",
                fontSize: "0.86rem",
                fontWeight: 500,
                padding: "0.45rem 0.75rem",
              }}
            >
              Panduan ERP
            </Link>
            <Link
              href="/login"
              style={{
                color: "#f1f5f9",
                border: "1px solid rgba(34, 211, 238, 0.35)",
                borderRadius: 9,
                padding: "0.45rem 0.9rem",
                fontSize: "0.85rem",
                fontWeight: 600,
              }}
            >
              Masuk
            </Link>
            <Link
              href="/register"
              style={{
                background: "#00abc9",
                color: "#061320",
                borderRadius: 9,
                padding: "0.48rem 1rem",
                fontSize: "0.85rem",
                fontWeight: 700,
              }}
            >
              Buat Ruang Kerja
            </Link>
          </nav>
        </header>

        <section
          style={{
            maxWidth: 1180,
            margin: "0 auto",
            padding: "3.5rem 1.5rem 4rem",
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
            gap: "2.5rem",
            alignItems: "center",
          }}
        >
          <div>
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.45rem",
                padding: "0.3rem 0.8rem",
                borderRadius: 999,
                background: "rgba(0, 171, 201, 0.16)",
                border: "1px solid rgba(34, 211, 238, 0.35)",
                color: "#67e8f9",
                fontSize: "0.75rem",
                fontWeight: 700,
                marginBottom: "1.1rem",
              }}
            >
              ERP Modular | Cloud SaaS &amp; Self-Hosted
            </span>
            <h1
              style={{
                fontSize: "clamp(2rem, 4.1vw, 3.1rem)",
                lineHeight: 1.12,
                letterSpacing: "-0.025em",
                margin: "0 0 1rem",
                color: "#ffffff",
              }}
            >
              Satu platform untuk keuangan, operasional, dan pertumbuhan bisnis.
            </h1>
            <p style={{ color: "#cbd5e1", fontSize: "1.02rem", lineHeight: 1.65, margin: "0 0 1.85rem", maxWidth: 540 }}>
              {branding.login_headline} Dirancang dengan akuntansi double-entry, kontrol akses berbasis peran (RBAC), dan isolasi data PostgreSQL per tenant.
            </p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "0.75rem" }}>
              <Link
                href="/register"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "0.45rem",
                  background: "#00abc9",
                  color: "#061320",
                  borderRadius: 10,
                  padding: "0.78rem 1.4rem",
                  fontSize: "0.94rem",
                  fontWeight: 700,
                }}
              >
                Mulai Ruang Kerja Baru
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M13 5l7 7-7 7" /></svg>
              </Link>
              <Link
                href="/help"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "0.45rem",
                  background: "rgba(8, 26, 43, 0.85)",
                  color: "#f1f5f9",
                  border: "1px solid rgba(34, 211, 238, 0.35)",
                  borderRadius: 10,
                  padding: "0.78rem 1.35rem",
                  fontSize: "0.94rem",
                  fontWeight: 600,
                }}
              >
                Pelajari Cara Kerja ERP
              </Link>
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "1.25rem", marginTop: "1.6rem", fontSize: "0.8rem", color: "#94a3b8", fontWeight: 500 }}>
              <span>✓ Multi-currency ISO 4217</span>
              <span>✓ Jejak Audit Lengkap</span>
              <span>✓ White-Label Siap Pakai</span>
            </div>
          </div>

          <DashboardPreviewSvg />
        </section>
      </div>

      <section style={{ maxWidth: 1180, margin: "0 auto", padding: "3.5rem 1.5rem" }}>
        <div style={{ textAlign: "center", marginBottom: "2.2rem" }}>
          <span style={{ color: "#007b91", fontSize: "0.78rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em" }}>
            Ekosistem Terintegrasi
          </span>
          <h2 style={{ margin: "0.35rem 0 0.5rem", fontSize: "1.75rem", color: "#162c3d", letterSpacing: "-0.02em" }}>
            Semua modul bisnis saling terhubung otomatis
          </h2>
          <p style={{ margin: 0, color: "#4a5568", fontSize: "0.95rem" }}>
            Setiap persetujuan biaya, penerimaan barang, dan faktur tercatat seimbang di buku besar keuangan.
          </p>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: "1.1rem" }}>
          {MODULES.map((m) => (
            <Link
              key={m.title}
              href={m.href}
              style={{
                background: "#ffffff",
                border: "1px solid #d8e1e8",
                borderRadius: 14,
                padding: "1.35rem",
                display: "flex",
                gap: "0.95rem",
                alignItems: "flex-start",
                boxShadow: "0 2px 6px rgba(22, 44, 61, 0.04)",
              }}
            >
              <div
                style={{
                  width: 42,
                  height: 42,
                  borderRadius: 10,
                  background: m.bg,
                  color: m.color,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d={m.icon} />
                </svg>
              </div>
              <div>
                <h3 style={{ margin: "0 0 0.3rem", fontSize: "1rem", color: "#162c3d" }}>{m.title}</h3>
                <p style={{ margin: 0, color: "#4a5568", fontSize: "0.85rem", lineHeight: 1.55 }}>{m.desc}</p>
              </div>
            </Link>
          ))}
        </div>
      </section>

      <footer
        style={{
          background: "#0f1f2c",
          color: "#94a3b8",
          padding: "1.35rem 1.5rem",
          textAlign: "center",
          fontSize: "0.8rem",
          borderTop: "1px solid rgba(34, 211, 238, 0.16)",
        }}
      >
        {branding.footer_text} | <Link href="/help" style={{ color: "#67e8f9" }}>Pusat Bantuan</Link>
      </footer>
    </div>
  );
}
