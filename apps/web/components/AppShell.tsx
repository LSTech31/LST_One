"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { ErpIcon, ErpIconName } from "@/components/ErpIcons";

interface NavItem {
  href: string;
  title: string;
  icon: ErpIconName;
  permission?: string;
  anyOfPermissions?: string[];
}

interface NavGroup {
  label: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: "Ringkasan",
    items: [
      { href: "/", title: "Beranda", icon: "home" },
      { href: "/analytics", title: "Laporan", icon: "analytics", permission: "analytics.read" },
    ],
  },
  {
    label: "Operasional",
    items: [
      { href: "/invoices", title: "Penjualan", icon: "sales", permission: "invoices.read" },
      { href: "/customers", title: "Pelanggan", icon: "customers", permission: "customers.read" },
      { href: "/vendors", title: "Pemasok", icon: "vendors", permission: "vendors.read" },
      { href: "/projects", title: "Proyek", icon: "projects", permission: "projects.read" },
      { href: "/expenses", title: "Pengeluaran", icon: "expenses", permission: "expenses.read" },
    ],
  },
  {
    label: "Keuangan & Stok",
    items: [
      { href: "/finance", title: "Keuangan", icon: "finance", permission: "finance.read" },
      { href: "/procurement", title: "Pengadaan", icon: "procurement", permission: "procurement.read" },
      { href: "/inventory", title: "Stok Barang", icon: "inventory", permission: "inventory.read" },
      { href: "/assets", title: "Aset", icon: "assets", permission: "assets.read" },
    ],
  },
  {
    label: "SDM & Penjualan",
    items: [
      { href: "/hr", title: "Karyawan", icon: "hr", permission: "hr.read" },
      { href: "/crm", title: "CRM & Prospek", icon: "crm", permission: "crm.read" },
    ],
  },
  {
    label: "Sistem",
    items: [
      {
        href: "/settings",
        title: "Pengaturan",
        icon: "settings",
        anyOfPermissions: ["org.manage", "audit.read"],
      },
    ],
  },
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "U";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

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
  const { user, organization, branding, loading, hasPermission, logout } = useAuth();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [tabletCollapsed, setTabletCollapsed] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [activePopover, setActivePopover] = useState<"notif" | "help" | null>(null);
  const headerRef = useRef<HTMLElement | null>(null);

  const visibleGroups = useMemo(() => {
    return NAV_GROUPS.map((group) => ({
      ...group,
      items: group.items.filter((item) => {
        if (item.permission && !hasPermission(item.permission)) return false;
        if (item.anyOfPermissions && !item.anyOfPermissions.some((p) => hasPermission(p))) {
          return false;
        }
        return true;
      }),
    })).filter((group) => group.items.length > 0);
  }, [hasPermission]);

  const searchableItems = useMemo(
    () => visibleGroups.flatMap((group) => group.items.map((item) => ({ ...item, group: group.label }))),
    [visibleGroups]
  );

  const filteredResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return searchableItems.slice(0, 6);
    return searchableItems.filter(
      (item) => item.title.toLowerCase().includes(q) || item.group.toLowerCase().includes(q)
    );
  }, [searchQuery, searchableItems]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMobileOpen(false);
        setSearchOpen(false);
        setActivePopover(null);
      }
    };
    const handleClickOutside = (e: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
        setActivePopover(null);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  if (loading) {
    return (
      <div
        style={{
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "2rem",
          background: "var(--bg-canvas)",
          color: "var(--text-secondary)",
        }}
      >
        <div className="card" style={{ maxWidth: 360, width: "100%", textAlign: "center" }}>
          <div className="skeleton" style={{ height: 20, width: "60%", margin: "0 auto 12px" }} />
          <div style={{ fontSize: "0.875rem", color: "var(--text-muted)" }}>
            Memuat ruang kerja...
          </div>
        </div>
      </div>
    );
  }

  const appName = branding.app_name || "LST One";

  if (!user) {
    return (
      <div
        style={{
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "2rem",
          background: "var(--bg-canvas)",
        }}
      >
        <div className="card-lg" style={{ maxWidth: 460, width: "100%", textAlign: "center" }}>
          {branding.logo_url && (
            <img
              src={branding.logo_url}
              alt={appName}
              width={48}
              height={48}
              style={{ borderRadius: 10, objectFit: "contain", marginBottom: 12 }}
            />
          )}
          <h1 style={{ margin: "0 0 0.5rem", fontSize: "1.5rem", color: "var(--text-primary)" }}>
            {appName}
          </h1>
          <p style={{ color: "var(--text-secondary)", margin: "0 0 1.5rem", fontSize: "0.95rem" }}>
            {branding.login_headline}
          </p>
          <div style={{ display: "flex", gap: "0.75rem", justifyContent: "center", flexWrap: "wrap" }}>
            <Link href="/login" className="btn btn-primary" style={{ minHeight: 44 }}>
              Masuk ke Akun
            </Link>
            <Link href="/register" className="btn" style={{ minHeight: 44 }}>
              Buat Ruang Kerja
            </Link>
          </div>
          <p style={{ marginTop: "1.5rem", fontSize: "0.78rem", color: "var(--text-muted)" }}>
            {branding.footer_text}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="erp-shell">
      <header ref={headerRef} className="erp-header">
        <div className="erp-header-left">
          <button
            type="button"
            className="erp-header-icon-btn erp-mobile-only focus-on-primary"
            aria-label={mobileOpen ? "Tutup menu navigasi" : "Buka menu navigasi"}
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((prev) => !prev)}
          >
            <ErpIcon name="menu" size={20} />
          </button>

          <button
            type="button"
            className="erp-header-icon-btn erp-tablet-only focus-on-primary"
            aria-label={tabletCollapsed ? "Perluas sidebar" : "Ciutkan sidebar"}
            aria-pressed={tabletCollapsed}
            onClick={() => setTabletCollapsed((prev) => !prev)}
          >
            <ErpIcon name="collapse" size={18} />
          </button>

          <Link href="/" className="erp-brand-link focus-on-primary">
            {branding.logo_url ? (
              <img
                src={branding.logo_url}
                alt={appName}
                width={32}
                height={32}
                style={{
                  borderRadius: 6,
                  objectFit: "contain",
                  background: "#FFFFFF",
                  padding: 2,
                  flexShrink: 0,
                }}
              />
            ) : (
              <span
                aria-hidden="true"
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 8,
                  background: "rgba(255, 255, 255, 0.2)",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: "0.8rem",
                  fontWeight: 700,
                  flexShrink: 0,
                }}
              >
                {getInitials(appName)}
              </span>
            )}
            <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              {appName}
            </span>
          </Link>
        </div>

        <div className="erp-search-wrap">
          <label htmlFor="global-nav-search" className="sr-only">
            Cari modul atau menu
          </label>
          <span className="erp-search-icon" aria-hidden="true">
            <ErpIcon name="search" size={16} />
          </span>
          <input
            id="global-nav-search"
            type="search"
            className="erp-search-input"
            placeholder="Cari menu atau modul..."
            value={searchQuery}
            onFocus={() => setSearchOpen(true)}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setSearchOpen(true);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && filteredResults.length > 0) {
                e.preventDefault();
                router.push(filteredResults[0].href);
                setSearchOpen(false);
                setSearchQuery("");
              }
            }}
            aria-expanded={searchOpen}
            aria-controls="global-nav-search-results"
          />

          {searchOpen && (
            <div
              id="global-nav-search-results"
              role="listbox"
              aria-label="Hasil pencarian modul"
              className="erp-search-results"
            >
              {filteredResults.length === 0 ? (
                <div style={{ padding: "10px 12px", fontSize: "0.85rem", color: "var(--text-muted)" }}>
                  Tidak ada modul yang cocok.
                </div>
              ) : (
                filteredResults.map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    role="option"
                    aria-selected={pathname === item.href}
                    className="erp-search-item"
                    onClick={() => {
                      setSearchOpen(false);
                      setSearchQuery("");
                    }}
                  >
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                      <ErpIcon name={item.icon} size={16} />
                      <span>{item.title}</span>
                    </span>
                    <span style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>{item.group}</span>
                  </Link>
                ))
              )}
            </div>
          )}
        </div>

        <div className="erp-header-right">
          <div className="erp-popover-anchor">
            <button
              type="button"
              className="erp-header-icon-btn focus-on-primary"
              aria-label="Notifikasi"
              aria-expanded={activePopover === "notif"}
              onClick={() => setActivePopover((prev) => (prev === "notif" ? null : "notif"))}
            >
              <ErpIcon name="bell" size={18} />
            </button>
            {activePopover === "notif" && (
              <div className="erp-popover" role="dialog" aria-label="Notifikasi ruang kerja">
                <div style={{ fontWeight: 600, fontSize: "0.95rem", marginBottom: 8 }}>
                  Status Ruang Kerja
                </div>
                <p style={{ margin: "0 0 10px", fontSize: "0.82rem", color: "var(--text-secondary)" }}>
                  Organisasi aktif: <strong>{organization?.name || appName}</strong> ({organization?.base_currency || "IDR"}).
                </p>
                <div style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>
                  Peran Anda: {user.roles.join(", ") || "Pengguna"}.
                </div>
              </div>
            )}
          </div>

          <div className="erp-popover-anchor">
            <button
              type="button"
              className="erp-header-icon-btn focus-on-primary"
              aria-label="Bantuan"
              aria-expanded={activePopover === "help"}
              onClick={() => setActivePopover((prev) => (prev === "help" ? null : "help"))}
            >
              <ErpIcon name="help" size={18} />
            </button>
            {activePopover === "help" && (
              <div className="erp-popover" role="dialog" aria-label="Bantuan navigasi">
                <div style={{ fontWeight: 600, fontSize: "0.95rem", marginBottom: 8 }}>
                  Panduan Singkat
                </div>
                <ul
                  style={{
                    margin: 0,
                    paddingLeft: 18,
                    fontSize: "0.82rem",
                    color: "var(--text-secondary)",
                    display: "flex",
                    flexDirection: "column",
                    gap: 6,
                  }}
                >
                  <li>Gunakan kotak pencarian di atas untuk berpindah modul dengan cepat.</li>
                  <li>Menu di sisi kiri disesuaikan otomatis dengan hak akses peran Anda.</li>
                  <li>Tekan tombol Esc untuk menutup panel atau menu seluler.</li>
                </ul>
              </div>
            )}
          </div>

          <div className="erp-user-pill">
            <span className="erp-avatar" aria-hidden="true">
              {getInitials(user.full_name)}
            </span>
            <div className="erp-user-meta" style={{ lineHeight: 1.25 }}>
              <div style={{ fontSize: "0.82rem", fontWeight: 600 }}>{user.full_name}</div>
              <div style={{ fontSize: "0.72rem", opacity: 0.88 }}>
                {user.roles[0] || "Pengguna"}
              </div>
            </div>
          </div>
        </div>
      </header>

      <div className="erp-body">
        <div
          className={`erp-drawer-backdrop ${mobileOpen ? "is-open" : ""}`}
          aria-hidden="true"
          onClick={() => setMobileOpen(false)}
        />

        <aside
          aria-label="Navigasi utama"
          className={`erp-sidebar ${mobileOpen ? "is-mobile-open" : ""} ${
            tabletCollapsed ? "is-collapsed" : ""
          }`}
        >
          <nav style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {visibleGroups.map((group) => (
              <div key={group.label}>
                <div className="erp-nav-group-label">{group.label}</div>
                <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                  {group.items.map((item) => {
                    const active = pathname === item.href;
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={() => setMobileOpen(false)}
                        aria-current={active ? "page" : undefined}
                        title={item.title}
                        className={`erp-nav-link ${active ? "is-active" : ""}`}
                      >
                        <ErpIcon name={item.icon} size={18} />
                        <span className="erp-nav-text">{item.title}</span>
                      </Link>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>

          <div
            style={{
              marginTop: 20,
              paddingTop: 12,
              borderTop: "1px solid var(--border-subtle)",
            }}
          >
            <button
              type="button"
              className="erp-logout-btn"
              title="Keluar"
              onClick={async () => {
                await logout();
                router.push("/login");
              }}
            >
              <ErpIcon name="logout" size={18} />
              <span className="erp-nav-text">Keluar</span>
            </button>
          </div>
        </aside>

        <div className="erp-main-wrap">
          <main className="erp-main erp-canvas">
            <div className="erp-page-header">
              <div>
                <h1 className="erp-page-title">{title}</h1>
                {subtitle && <p className="erp-page-subtitle">{subtitle}</p>}
              </div>
              {actions && (
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  {actions}
                </div>
              )}
            </div>

            {children}
          </main>

          <footer className="erp-footer">
            {branding.footer_text} ({organization?.name || appName})
          </footer>
        </div>
      </div>
    </div>
  );
}

const STATUS_LABELS: Record<string, string> = {
  active: "Aktif",
  posted: "Terposting",
  approved: "Disetujui",
  paid: "Lunas",
  received: "Diterima",
  accepted: "Diterima",
  reimbursed: "Diganti",
  converted: "Terkonversi",
  pending: "Menunggu",
  draft: "Draf",
  submitted: "Diajukan",
  partially_paid: "Sebagian",
  issued: "Terbit",
  open: "Terbuka",
  todo: "Tugas Baru",
  provisioning: "Diproses",
  rejected: "Ditolak",
  voided: "Dibatalkan",
  suspended: "Ditangguhkan",
  closed: "Ditutup",
  archived: "Diarsipkan",
};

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
  return <span className={cls}>{STATUS_LABELS[s] ?? status.replaceAll("_", " ")}</span>;
}
