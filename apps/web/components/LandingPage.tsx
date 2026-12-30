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
    href: "/help#finance",
    icon: "M3 17l6-6 4 4 8-8M14 7h7v7",
  },
  {
    title: "Proyek & Timesheet",
    desc: "Kelola milestone, tugas, jam kerja tim, dan pantau profitabilitas proyek secara langsung.",
    href: "/help#projects",
    icon: "M4 6h16M4 12h10M4 18h6M16 14l2 2 4-4",
  },
  {
    title: "Pengadaan & Stok Barang",
    desc: "Purchase Request, persetujuan PO, Goods Receipt, dan buku besar mutasi stok append-only.",
    href: "/help#inventory",
    icon: "M21 8l-9-5-9 5v8l9 5 9-5V8zM3 8l9 5 9-5M12 13v8",
  },
  {
    title: "Aset & Penyusutan",
    desc: "Registrasi aset, riwayat pemegang, log perawatan, dan jurnal penyusutan garis lurus.",
    href: "/help#assets",
    icon: "M4 7h16v10H4zM8 21h8M12 17v4",
  },
  {
    title: "SDM & Karyawan",
    desc: "Direktori karyawan, absensi, pengajuan cuti dengan alur persetujuan, dan evaluasi kinerja.",
    href: "/help#hr",
    icon: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-3.87",
  },
  {
    title: "CRM & Pertumbuhan",
    desc: "Kelola prospek, pipeline peluang, penawaran yang dapat dikonversi ke proyek, dan tiket layanan.",
    href: "/help#crm",
    icon: "M12 2l3.09 6.26L22 9.27l-5 4.87L18.18 21 12 17.77 5.82 21 7 14.14l-5-4.87 6.91-1.01L12 2z",
  },
];

export function DashboardPreviewSvg() {
  return (
    <div className="landing-hero-media">
      <img
        src="/images/hero-erp-3d.png"
        alt="Ilustrasi antarmuka LST Business Suite"
        className="landing-hero-image"
        width={1344}
        height={756}
        loading="eager"
        fetchPriority="high"
      />
    </div>
  );
}

function resolveFooterText(footerText: string, brandName: string): string {
  const value = footerText?.trim() || "";
  const normalized = value.toLowerCase().replace(/[.!?]+$/, "");
  if (!value || normalized === "powered by lst business suite") {
    return `Dijalankan dengan ${brandName}`;
  }
  return value;
}

export function LandingPage({ branding }: { branding: BrandingProfile }) {
  const brandName = "LST Business Suite";
  const footerText = resolveFooterText(branding.footer_text, brandName);

  return (
    <div className="lst-landing">
      <div className="lst-landing-hero-bg">
        <header className="lst-landing-header">
          <div className="lst-landing-header-inner">
            <Link href="/" className="lst-landing-brand" aria-label={`${brandName}, Beranda`}>
              <BrandLogoMark size={32} logoUrl="/images/lst-one-logo.png" alt={brandName} />
              <span className="lst-landing-brand-name" title={brandName}>
                {brandName}
              </span>
            </Link>

            <nav className="lst-landing-nav" aria-label="Navigasi utama">
              <Link href="/" className="lst-landing-nav-link is-active" aria-current="page">
                Beranda
              </Link>
              <Link href="#modul" className="lst-landing-nav-link">
                Modul
              </Link>
              <Link href="/help" className="lst-landing-nav-link">
                Panduan ERP
              </Link>
            </nav>

            <Link href="/register" className="lst-landing-header-cta">
              Buat Ruang Kerja
            </Link>
          </div>
        </header>

        <main className="lst-landing-main">
          <section className="lst-landing-hero" aria-labelledby="lst-landing-title">
            <div className="lst-landing-hero-copy">
              <span className="lst-landing-badge">ERP Modular · Cloud &amp; Self-Hosted</span>
              <h1 id="lst-landing-title" className="lst-landing-hero-title">
                <span className="lst-landing-hero-line">Satu platform untuk</span>
                <span className="lst-landing-hero-line">keuangan, operasional,</span>
                <span className="lst-landing-hero-line">dan pertumbuhan bisnis.</span>
              </h1>
              <p className="lst-landing-hero-lead">
                Kelola keuangan, proyek, pengadaan, stok, dan SDM dalam satu alur kerja. Setiap
                transaksi tercatat dengan pembukuan double-entry dan kontrol akses berbasis peran.
              </p>
              <div className="lst-landing-cta-row">
                <Link href="/register" className="lst-landing-btn lst-landing-btn-primary">
                  Mulai Ruang Kerja Baru
                  <span className="lst-landing-btn-arrow" aria-hidden="true">
                    →
                  </span>
                </Link>
                <Link href="/help" className="lst-landing-btn lst-landing-btn-secondary">
                  <span className="lst-landing-play" aria-hidden="true">
                    <svg viewBox="0 0 12 12" width="10" height="10" focusable="false">
                      <path d="M3 1.5 10 6 3 10.5Z" fill="currentColor" />
                    </svg>
                  </span>
                  Pelajari Cara Kerja ERP
                </Link>
              </div>
              <ul className="lst-landing-trust" aria-label="Kemampuan utama">
                <li>Multi-currency ISO 4217</li>
                <li>Jejak Audit Lengkap</li>
                <li>White-Label Siap Pakai</li>
              </ul>
            </div>

            <div className="lst-landing-hero-media">
              <img
                src="/images/hero-erp-light.png"
                alt="Ilustrasi antarmuka LST Business Suite"
                className="lst-landing-hero-image"
                width={1344}
                height={756}
                loading="eager"
                fetchPriority="high"
              />
            </div>
          </section>

          <section id="modul" className="lst-landing-modules" aria-labelledby="lst-landing-modules-title">
            <div className="lst-landing-modules-inner">
              <div className="lst-landing-section-head">
                <h2 id="lst-landing-modules-title">Semua modul bisnis saling terhubung otomatis</h2>
                <p>
                  Setiap persetujuan biaya, penerimaan barang, dan faktur tercatat seimbang di buku
                  besar keuangan.
                </p>
              </div>

              <div className="lst-landing-module-grid">
                {MODULES.map((module) => (
                  <Link key={module.title} href={module.href} className="lst-landing-module-card">
                    <span className="lst-landing-module-icon" aria-hidden="true">
                      <svg
                        width="20"
                        height="20"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        focusable="false"
                      >
                        <path d={module.icon} />
                      </svg>
                    </span>
                    <div className="lst-landing-module-body">
                      <h3>{module.title}</h3>
                      <p>{module.desc}</p>
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          </section>
        </main>
      </div>

      <footer className="lst-landing-footer">
        <div className="lst-landing-footer-inner">
          <p className="lst-landing-footer-text">{footerText}</p>
          <Link href="/help" className="lst-landing-footer-link">
            Pusat Bantuan
          </Link>
        </div>
      </footer>
    </div>
  );
}
