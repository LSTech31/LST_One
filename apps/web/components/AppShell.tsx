"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";

const NAV_GROUPS = [
  {
    label: "Overview",
    items: [
      { href: "/", title: "Dashboard" },
      { href: "/analytics", title: "Analytics & Reports" },
    ],
  },
  {
    label: "Operations",
    items: [
      { href: "/customers", title: "Customers" },
      { href: "/vendors", title: "Vendors" },
      { href: "/projects", title: "Projects & Timesheets" },
      { href: "/expenses", title: "Expenses" },
      { href: "/invoices", title: "Invoices & AR" },
    ],
  },
  {
    label: "Finance",
    items: [{ href: "/finance", title: "Accounting Ledger" }],
  },
  {
    label: "Supply & Assets",
    items: [
      { href: "/procurement", title: "Procurement" },
      { href: "/inventory", title: "Inventory" },
      { href: "/assets", title: "Assets" },
    ],
  },
  {
    label: "People & Growth",
    items: [
      { href: "/hr", title: "Human Resources" },
      { href: "/crm", title: "CRM & Sales" },
    ],
  },
  {
    label: "Platform",
    items: [{ href: "/settings", title: "Settings & White-Label" }],
  },
];

export function AppShell({
  title,
  subtitle,
  actions,
  children,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, organization, branding, loading, logout } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  if (loading) {
    return (
      <div style={{ padding: "3rem", textAlign: "center", color: "var(--muted)" }}>
        Loading workspace...
      </div>
    );
  }

  if (!user) {
    return (
      <div
        style={{
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "2rem",
        }}
      >
        <div className="card" style={{ maxWidth: 460, width: "100%", textAlign: "center" }}>
          <h1 style={{ margin: "0 0 0.5rem", fontSize: "1.5rem" }}>{branding.app_name}</h1>
          <p style={{ color: "var(--muted)", margin: "0 0 1.5rem" }}>
            {branding.login_headline}
          </p>
          <div style={{ display: "flex", gap: "0.75rem", justifyContent: "center" }}>
            <Link href="/login" className="btn btn-primary">
              Sign in
            </Link>
            <Link href="/register" className="btn">
              Create workspace
            </Link>
          </div>
          <p style={{ marginTop: "1.5rem", fontSize: "0.75rem", color: "var(--muted)" }}>
            {branding.footer_text}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", minHeight: "100vh" }}>
      <aside
        style={{
          width: 248,
          background: "#0f172a",
          color: "#e2e8f0",
          padding: "1.1rem 0.9rem",
          flexShrink: 0,
          display: sidebarOpen ? "block" : undefined,
        }}
      >
        <div style={{ padding: "0 0.5rem 1rem", borderBottom: "1px solid #1e293b" }}>
          <div style={{ fontWeight: 700, fontSize: "1rem", color: "#fff" }}>
            {branding.app_name}
          </div>
          <div style={{ fontSize: "0.75rem", color: "#94a3b8", marginTop: "0.2rem" }}>
            {organization?.name} ({organization?.base_currency})
          </div>
        </div>

        <nav style={{ marginTop: "0.9rem", display: "flex", flexDirection: "column", gap: "1rem" }}>
          {NAV_GROUPS.map((group) => (
            <div key={group.label}>
              <div
                style={{
                  fontSize: "0.68rem",
                  textTransform: "uppercase",
                  letterSpacing: "0.08em",
                  color: "#64748b",
                  padding: "0 0.5rem 0.35rem",
                  fontWeight: 700,
                }}
              >
                {group.label}
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: "0.15rem" }}>
                {group.items.map((item) => {
                  const active = pathname === item.href;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setSidebarOpen(false)}
                      style={{
                        padding: "0.45rem 0.65rem",
                        borderRadius: 7,
                        fontSize: "0.84rem",
                        fontWeight: active ? 600 : 400,
                        background: active ? "var(--brand-primary)" : "transparent",
                        color: active ? "#fff" : "#cbd5e1",
                      }}
                    >
                      {item.title}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>
      </aside>

      <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
        <header
          style={{
            background: "var(--surface)",
            borderBottom: "1px solid var(--border)",
            padding: "0.85rem 1.5rem",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "1rem",
          }}
        >
          <div>
            <h1 style={{ margin: 0, fontSize: "1.2rem" }}>{title}</h1>
            {subtitle && (
              <p style={{ margin: "0.15rem 0 0", fontSize: "0.82rem", color: "var(--muted)" }}>
                {subtitle}
              </p>
            )}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
            {actions}
            <div style={{ textAlign: "right", fontSize: "0.78rem" }}>
              <div style={{ fontWeight: 600 }}>{user.full_name}</div>
              <div style={{ color: "var(--muted)" }}>{user.roles.join(", ")}</div>
            </div>
            <button
              className="btn btn-sm"
              onClick={async () => {
                await logout();
                router.push("/login");
              }}
            >
              Sign out
            </button>
          </div>
        </header>

        <main style={{ flex: 1, padding: "1.5rem", maxWidth: 1360, width: "100%" }}>
          {children}
        </main>

        <footer
          style={{
            padding: "0.75rem 1.5rem",
            borderTop: "1px solid var(--border)",
            fontSize: "0.75rem",
            color: "var(--muted)",
            background: "var(--surface)",
          }}
        >
          {branding.footer_text}
        </footer>
      </div>
    </div>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const s = status.toLowerCase();
  let cls = "badge";
  if (["active", "posted", "approved", "paid", "received", "accepted", "reimbursed", "converted"].includes(s)) {
    cls += " badge-green";
  } else if (["pending", "draft", "submitted", "partially_paid", "issued", "open", "todo", "provisioning"].includes(s)) {
    cls += " badge-amber";
  } else if (["rejected", "voided", "suspended", "closed", "archived"].includes(s)) {
    cls += " badge-red";
  } else {
    cls += " badge-blue";
  }
  return <span className={cls}>{status.replaceAll("_", " ")}</span>;
}
