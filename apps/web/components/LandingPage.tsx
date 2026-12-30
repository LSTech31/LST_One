"use client";

import React from "react";
import Link from "next/link";
import { BrandingProfile } from "@/lib/auth";

export function BrandLogoMark({ size = 34 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <rect width="64" height="64" rx="16" fill="url(#lstLogoGrad)" />
      <path d="M18 44V20h7v18h14v6H18Z" fill="#fff" />
      <rect x="33" y="20" width="13" height="6" rx="2" fill="#99f6e4" />
      <rect x="33" y="29" width="13" height="6" rx="2" fill="#bfdbfe" />
      <defs>
        <linearGradient id="lstLogoGrad" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
          <stop stopColor="var(--brand-primary)" />
          <stop offset="1" stopColor="var(--brand-accent)" />
        </linearGradient>
      </defs>
    </svg>
  );
}

const MODULES = [
  {
    title: "Finance & Ledger",
    desc: "Double-entry accounting, fiscal periods, reversals, and real-time statements.",
    color: "#1d4ed8",
    bg: "#eff6ff",
    icon: "M3 17l6-6 4 4 8-8M14 7h7v7",
  },
  {
    title: "Projects & Timesheets",
    desc: "Track deliverables, billable hours, expenses, and live project profitability.",
    color: "#0f766e",
    bg: "#f0fdfa",
    icon: "M4 6h16M4 12h10M4 18h6M16 14l2 2 4-4",
  },
  {
    title: "Procurement & Inventory",
    desc: "Purchase requests, PO approvals, goods receipts, and append-only stock ledger.",
    color: "#7c3aed",
    bg: "#f5f3ff",
    icon: "M21 8l-9-5-9 5v8l9 5 9-5V8zM3 8l9 5 9-5M12 13v8",
  },
  {
    title: "Assets & Depreciation",
    desc: "Asset register, custodian assignments, maintenance logs, and automated journals.",
    color: "#b45309",
    bg: "#fffbeb",
    icon: "M4 7h16v10H4zM8 21h8M12 17v4",
  },
  {
    title: "Human Resources",
    desc: "Employee directory, attendance, leave approvals, and performance reviews.",
    color: "#be185d",
    bg: "#fdf2f8",
    icon: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-3.87",
  },
  {
    title: "CRM & Growth",
    desc: "Leads, pipeline opportunities, quotations converted to projects, and tickets.",
    color: "#0369a1",
    bg: "#f0f9ff",
    icon: "M12 2l3.09 6.26L22 9.27l-5 4.87L18.18 21 12 17.77 5.82 21 7 14.14l-5-4.87 6.91-1.01L12 2z",
  },
];

export function DashboardPreviewSvg() {
  return (
    <div
      style={{
        background: "#0f172a",
        borderRadius: 18,
        padding: "1rem",
        border: "1px solid rgba(148,163,184,0.22)",
        boxShadow: "0 24px 60px rgba(15, 23, 42, 0.25)",
      }}
    >
      <div style={{ display: "flex", gap: 6, marginBottom: "0.85rem", alignItems: "center" }}>
        <span style={{ width: 10, height: 10, borderRadius: "50%", background: "#ef4444" }} />
        <span style={{ width: 10, height: 10, borderRadius: "50%", background: "#f59e0b" }} />
        <span style={{ width: 10, height: 10, borderRadius: "50%", background: "#22c55e" }} />
        <span style={{ marginLeft: "0.6rem", fontSize: "0.72rem", color: "#94a3b8" }}>Executive Overview · Live Sync</span>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "0.65rem", marginBottom: "0.85rem" }}>
        {[
          { label: "Revenue", value: "$128,450", delta: "+18.4%" },
          { label: "Open AR", value: "$14,200", delta: "4 invoices" },
          { label: "Net Margin", value: "34.2%", delta: "Balanced GL" },
        ].map((kpi) => (
          <div
            key={kpi.label}
            style={{
              background: "rgba(30, 41, 59, 0.9)",
              border: "1px solid rgba(148,163,184,0.14)",
              borderRadius: 10,
              padding: "0.7rem",
            }}
          >
            <div style={{ fontSize: "0.68rem", color: "#94a3b8" }}>{kpi.label}</div>
            <div style={{ fontSize: "1.05rem", fontWeight: 700, color: "#fff", marginTop: "0.18rem" }}>{kpi.value}</div>
            <div style={{ fontSize: "0.66rem", color: "#34d399", marginTop: "0.15rem" }}>{kpi.delta}</div>
          </div>
        ))}
      </div>
      <svg viewBox="0 0 420 120" width="100%" height="120" aria-hidden="true">
        <defs>
          <linearGradient id="areaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#3b82f6" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#3b82f6" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        <path d="M0 95 L50 82 L105 88 L160 60 L215 68 L270 40 L325 48 L380 22 L420 28 L420 120 L0 120 Z" fill="url(#areaGrad)" />
        <path d="M0 95 L50 82 L105 88 L160 60 L215 68 L270 40 L325 48 L380 22 L420 28" fill="none" stroke="#60a5fa" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M0 105 L50 98 L105 100 L160 85 L215 80 L270 74 L325 66 L380 58 L420 52" fill="none" stroke="#2dd4bf" strokeWidth="2.5" strokeDasharray="5 5" strokeLinecap="round" />
      </svg>
    </div>
  );
}

export function LandingPage({ branding }: { branding: BrandingProfile }) {
  return (
    <div className="landing-bg">
      <header
        style={{
          maxWidth: 1180,
          margin: "0 auto",
          padding: "1.2rem 1.5rem",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "1rem",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "0.7rem" }}>
          <BrandLogoMark size={34} />
          <div>
            <div style={{ fontWeight: 800, fontSize: "1.02rem", letterSpacing: "-0.02em" }}>
              {branding.app_name}
            </div>
            <div style={{ fontSize: "0.7rem", color: "var(--muted)" }}>ERP-First Business Platform</div>
          </div>
        </div>
        <div style={{ display: "flex", gap: "0.6rem", alignItems: "center" }}>
          <Link href="/login" className="btn btn-sm">Sign in</Link>
          <Link href="/register" className="btn btn-primary btn-sm">Create workspace</Link>
        </div>
      </header>

      <section
        style={{
          maxWidth: 1180,
          margin: "0 auto",
          padding: "3rem 1.5rem 2.5rem",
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
              gap: "0.4rem",
              padding: "0.3rem 0.75rem",
              borderRadius: 999,
              background: "#dbeafe",
              color: "#1e40af",
              fontSize: "0.75rem",
              fontWeight: 700,
              marginBottom: "1rem",
            }}
          >
            Modular Monolith · Self-Hosted &amp; SaaS Ready
          </span>
          <h1
            style={{
              fontSize: "clamp(2rem, 4vw, 3.05rem)",
              lineHeight: 1.12,
              letterSpacing: "-0.03em",
              margin: "0 0 1rem",
            }}
          >
            Run finance, operations, and growth in one unified suite.
          </h1>
          <p style={{ color: "var(--muted)", fontSize: "1.02rem", lineHeight: 1.6, margin: "0 0 1.75rem", maxWidth: 540 }}>
            {branding.login_headline} Double-entry accounting, project profitability, inventory ledgers, HR, and CRM, built with strict RBAC and white-label control.
          </p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.75rem" }}>
            <Link href="/register" className="btn btn-primary btn-lg">
              Launch Free Workspace
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M13 5l7 7-7 7" /></svg>
            </Link>
            <Link href="/login" className="btn btn-lg">Sign in to existing org</Link>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "1.2rem", marginTop: "1.5rem", fontSize: "0.78rem", color: "var(--muted)", fontWeight: 500 }}>
            <span>✓ Multi-currency ISO 4217</span>
            <span>✓ Full Audit Trail</span>
            <span>✓ PostgreSQL Isolated</span>
          </div>
        </div>

        <DashboardPreviewSvg />
      </section>

      <section style={{ maxWidth: 1180, margin: "0 auto", padding: "1.5rem 1.5rem 4rem" }}>
        <div style={{ textAlign: "center", marginBottom: "2rem" }}>
          <h2 style={{ margin: "0 0 0.4rem", fontSize: "1.55rem", letterSpacing: "-0.02em" }}>
            Everything integrated across domains
          </h2>
          <p style={{ margin: 0, color: "var(--muted)", fontSize: "0.92rem" }}>
            No disconnected CRUD spreadsheets. Every approval, receipt, and invoice stays financially balanced.
          </p>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(290px, 1fr))", gap: "1rem" }}>
          {MODULES.map((m) => (
            <div key={m.title} className="card" style={{ display: "flex", gap: "0.9rem", alignItems: "flex-start" }}>
              <div
                style={{
                  width: 40,
                  height: 40,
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
                <h3 style={{ margin: "0 0 0.25rem", fontSize: "0.98rem" }}>{m.title}</h3>
                <p style={{ margin: 0, color: "var(--muted)", fontSize: "0.84rem", lineHeight: 1.5 }}>{m.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <footer
        style={{
          borderTop: "1px solid var(--border)",
          padding: "1.25rem 1.5rem",
          textAlign: "center",
          fontSize: "0.78rem",
          color: "var(--muted)",
          background: "#ffffff",
        }}
      >
        {branding.footer_text}
      </footer>
    </div>
  );
}
