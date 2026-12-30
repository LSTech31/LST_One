"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { useTheme } from "@/lib/theme";
import { apiFetch } from "@/lib/api";
import { LandingPage } from "@/components/LandingPage";
import { ErpIcon, ErpIconName } from "@/components/ErpIcons";

interface NotificationItem {
  id: string;
  title: string;
  body: string;
  category: string;
  is_read: boolean;
  created_at: string;
}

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
      { href: "/assistant", title: "Asisten AI", icon: "help", permission: "chatbot.use" },
      { href: "/analytics", title: "Laporan", icon: "analytics", permission: "analytics.read" },
    ],
  },
  {
    label: "Divisi Keuangan",
    items: [
      { href: "/finance", title: "Keuangan & GL", icon: "finance", permission: "finance.read" },
      { href: "/invoices", title: "Faktur & Piutang", icon: "sales", permission: "invoices.read" },
      { href: "/expenses", title: "Pengeluaran", icon: "expenses", permission: "expenses.read" },
    ],
  },
  {
    label: "Divisi Operasional",
    items: [
      { href: "/kanban", title: "Kanban & Tugas", icon: "projects", permission: "kanban.read" },
      { href: "/projects", title: "Proyek & Timesheet", icon: "projects", permission: "projects.read" },
      { href: "/customers", title: "Pelanggan", icon: "customers", permission: "customers.read" },
    ],
  },
  {
    label: "Divisi Logistik & Aset",
    items: [
      { href: "/procurement", title: "Pengadaan", icon: "procurement", permission: "procurement.read" },
      { href: "/inventory", title: "Inventaris", icon: "inventory", permission: "inventory.read" },
      { href: "/vendors", title: "Pemasok", icon: "vendors", permission: "vendors.read" },
      { href: "/assets", title: "Aset", icon: "assets", permission: "assets.read" },
    ],
  },
  {
    label: "Divisi SDM & CRM",
    items: [
      { href: "/hr", title: "Karyawan (HR)", icon: "hr", permission: "hr.read" },
      { href: "/crm", title: "CRM & Prospek", icon: "crm", permission: "crm.read" },
    ],
  },
  {
    label: "Divisi Sistem & IT",
    items: [
      {
        href: "/users",
        title: "Pengguna, Role & API Key",
        icon: "customers",
        permission: "users.read",
      },
      {
        href: "/settings",
        title: "Pengaturan & Webhook",
        icon: "settings",
        anyOfPermissions: ["org.manage", "audit.read"],
      },
      { href: "/help", title: "Panduan & Bantuan", icon: "help" },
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
  const { theme, toggleTheme } = useTheme();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [tabletCollapsed, setTabletCollapsed] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [activePopover, setActivePopover] = useState<"notif" | "help" | null>(null);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const headerRef = useRef<HTMLElement | null>(null);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.is_read).length,
    [notifications]
  );

  useEffect(() => {
    if (!user) {
      setNotifications([]);
      return;
    }
    apiFetch<NotificationItem[]>("/api/v1/notifications")
      .then(setNotifications)
      .catch(() => {});
  }, [user, pathname]);

  const markRead = async (id: string) => {
    try {
      await apiFetch(`/api/v1/notifications/${id}/read`, { method: "POST" });
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, is_read: true } : n))
      );
    } catch {
      // Ignore transient network errors
    }
  };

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
    return <LandingPage branding={branding} />;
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
          <button
            type="button"
            className="erp-header-icon-btn focus-on-primary"
            aria-label={theme === "dark" ? "Aktifkan mode terang" : "Aktifkan mode gelap"}
            title={theme === "dark" ? "Mode Terang" : "Mode Gelap"}
            onClick={toggleTheme}
          >
            {theme === "dark" ? (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>
            ) : (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>
            )}
          </button>

          <div className="erp-popover-anchor">
            <button
              type="button"
              className="erp-header-icon-btn focus-on-primary"
              aria-label="Notifikasi"
              aria-expanded={activePopover === "notif"}
              onClick={() => {
                const next = activePopover === "notif" ? null : "notif";
                setActivePopover(next);
                if (next === "notif" && user) {
                  apiFetch<NotificationItem[]>("/api/v1/notifications")
                    .then(setNotifications)
                    .catch(() => {});
                }
              }}
              style={{ position: "relative" }}
            >
              <ErpIcon name="bell" size={18} />
              {unreadCount > 0 && (
                <span className="erp-notif-badge">{unreadCount > 9 ? "9+" : unreadCount}</span>
              )}
            </button>
            {activePopover === "notif" && (
              <div className="erp-popover" role="dialog" aria-label="Notifikasi ruang kerja" style={{ width: 310 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                  <div style={{ fontWeight: 600, fontSize: "0.95rem" }}>Notifikasi ({unreadCount})</div>
                  <Link href="/settings#webhooks" style={{ fontSize: "0.75rem", color: "#007b91", fontWeight: 600 }} onClick={() => setActivePopover(null)}>
                    Atur Webhook
                  </Link>
                </div>
                {notifications.length === 0 ? (
                  <p style={{ margin: "0 0 8px", fontSize: "0.82rem", color: "var(--text-muted)" }}>
                    Belum ada notifikasi baru.
                  </p>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 230, overflowY: "auto" }}>
                    {notifications.slice(0, 8).map((n) => (
                      <div
                        key={n.id}
                        style={{
                          padding: "8px 10px",
                          borderRadius: 8,
                          border: "1px solid var(--border-subtle)",
                          background: n.is_read ? "transparent" : "rgba(0, 171, 201, 0.09)",
                          fontSize: "0.8rem",
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", gap: 6 }}>
                          <strong>{n.title}</strong>
                          {!n.is_read && (
                            <button
                              type="button"
                              onClick={() => void markRead(n.id)}
                              style={{ border: "none", background: "transparent", color: "#007b91", fontSize: "0.72rem", fontWeight: 600, cursor: "pointer", padding: 0 }}
                            >
                              Tandai
                            </button>
                          )}
                        </div>
                        <div style={{ color: "var(--text-muted)", marginTop: 2 }}>{n.body}</div>
                      </div>
                    ))}
                  </div>
                )}
                <div style={{ fontSize: "0.74rem", color: "var(--text-muted)", marginTop: 8, paddingTop: 6, borderTop: "1px solid var(--border-subtle)" }}>
                  Organisasi: <strong>{organization?.name || appName}</strong> ({organization?.base_currency || "IDR"})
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
                <div style={{ marginTop: 10 }}>
                  <Link href="/help" className="btn btn-sm btn-primary" style={{ width: "100%", textAlign: "center" }} onClick={() => setActivePopover(null)}>
                    Buka Pusat Bantuan Lengkap
                  </Link>
                </div>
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

          <button
            type="button"
            className="erp-header-logout"
            title="Keluar dari akun"
            onClick={async () => {
              await logout();
              router.push("/login");
            }}
          >
            <ErpIcon name="logout" size={15} />
            <span>Keluar</span>
          </button>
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
