"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AppShell, StatusBadge } from "@/components/AppShell";
import {
  ChartPeriod,
  DonutChartCard,
  LineChartCard,
  LineDatum,
} from "@/components/DashboardCharts";
import { ErpIcon, ErpIconName } from "@/components/ErpIcons";
import { API_BASE_URL, apiFetch, formatMoney, getAccessToken } from "@/lib/api";
import { useAuth } from "@/lib/auth";

interface DashboardData {
  currency: string;
  kpis: {
    total_billed: string;
    total_collected: string;
    outstanding_ar: string;
    total_expenses: string;
    pipeline_value: string;
  };
  counts: {
    customers: number;
    vendors: number;
    projects: number;
    open_tasks: number;
    employees: number;
    assets: number;
    leads: number;
    purchase_orders: number;
  };
}

interface CustomerRow {
  id: string;
  code: string;
  name: string;
  email: string | null;
  currency: string;
  status: string;
}

interface InvoiceRow {
  id: string;
  number: string;
  currency: string;
  issue_date: string;
  total_amount: string;
  status: string;
}

interface ExpenseRow {
  id: string;
  description?: string;
  amount: string;
  currency: string;
  status: string;
}

interface ProjectRow {
  id: string;
  name: string;
  status: string;
}

function toNum(val: string | number | undefined): number {
  if (val === undefined) return 0;
  const n = typeof val === "string" ? Number.parseFloat(val) : val;
  return Number.isFinite(n) ? n : 0;
}

function KpiCard({
  icon,
  label,
  value,
  badgeText,
  badgeVariant,
  progressPercent,
}: {
  icon: ErpIconName;
  label: string;
  value: string;
  badgeText: string;
  badgeVariant: "neutral" | "green" | "amber" | "blue" | "red";
  progressPercent: number;
}) {
  const clamped = Math.max(0, Math.min(100, progressPercent));
  const badgeClass = `badge badge-${badgeVariant}`;

  return (
    <article className="kpi-card">
      <div className="kpi-top">
        <div className="kpi-icon-label">
          <span className="kpi-icon-box" aria-hidden="true">
            <ErpIcon name={icon} size={18} />
          </span>
          <span className="kpi-label">{label}</span>
        </div>
        <span className={badgeClass}>{badgeText}</span>
      </div>

      <div className="kpi-value">{value}</div>

      <div
        className="kpi-progress-track"
        role="progressbar"
        aria-label={`Progres ${label}`}
        aria-valuenow={Math.round(clamped)}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div className="kpi-progress-fill" style={{ width: `${clamped}%` }} />
      </div>
    </article>
  );
}

function DashboardSkeleton() {
  return (
    <div className="dashboard-stack" aria-busy="true" aria-label="Memuat ringkasan beranda">
      <div className="fluid-top-grid">
        <div className="kpi-group">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="kpi-card">
              <div className="skeleton" style={{ height: 24, width: "65%" }} />
              <div className="skeleton" style={{ height: 30, width: "80%" }} />
              <div className="skeleton" style={{ height: 6, width: "100%" }} />
            </div>
          ))}
        </div>
        <div className="card-lg chart-main">
          <div className="skeleton" style={{ height: 22, width: "45%", marginBottom: 16 }} />
          <div className="skeleton" style={{ height: 240, width: "100%" }} />
        </div>
        <div className="card-lg chart-side">
          <div className="skeleton" style={{ height: 22, width: "55%", marginBottom: 16 }} />
          <div className="skeleton" style={{ height: 240, width: "100%" }} />
        </div>
        <div className="card-lg summary-tall">
          <div className="skeleton" style={{ height: 22, width: "60%", marginBottom: 16 }} />
          <div className="skeleton" style={{ height: 240, width: "100%" }} />
        </div>
      </div>
      <div className="fluid-bottom-grid">
        <div className="card-lg table-main">
          <div className="skeleton" style={{ height: 22, width: "40%", marginBottom: 16 }} />
          <div className="skeleton" style={{ height: 180, width: "100%" }} />
        </div>
        <div className="card-lg table-side">
          <div className="skeleton" style={{ height: 22, width: "45%", marginBottom: 16 }} />
          <div className="skeleton" style={{ height: 180, width: "100%" }} />
        </div>
      </div>
    </div>
  );
}

function EmployeeWorkspaceView({
  fullName,
  orgName,
  roles,
  canReadProjects,
  canReadExpenses,
}: {
  fullName: string;
  orgName: string;
  roles: string[];
  canReadProjects: boolean;
  canReadExpenses: boolean;
}) {
  const [projects, setProjects] = useState<ProjectRow[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadPersonalSummary = useCallback(async () => {
    setLoading(true);
    setError(null);
    const errors: string[] = [];

    const [projRes, expRes] = await Promise.allSettled([
      canReadProjects ? apiFetch<ProjectRow[]>("/api/v1/projects") : Promise.resolve([]),
      canReadExpenses ? apiFetch<ExpenseRow[]>("/api/v1/expenses") : Promise.resolve([]),
    ]);

    if (projRes.status === "fulfilled") {
      setProjects(projRes.value);
    } else {
      errors.push(projRes.reason?.message || "Gagal memuat data proyek");
    }

    if (expRes.status === "fulfilled") {
      setExpenses(expRes.value);
    } else {
      errors.push(expRes.reason?.message || "Gagal memuat data pengeluaran");
    }

    if (errors.length > 0) {
      setError(errors.join(". "));
    }
    setLoading(false);
  }, [canReadProjects, canReadExpenses]);

  useEffect(() => {
    void loadPersonalSummary();
  }, [loadPersonalSummary]);

  if (loading) {
    return (
      <div className="dashboard-stack" aria-busy="true">
        <div className="card-lg">
          <div className="skeleton" style={{ height: 24, width: "45%", marginBottom: 12 }} />
          <div className="skeleton" style={{ height: 16, width: "70%" }} />
        </div>
      </div>
    );
  }

  return (
    <div className="dashboard-stack">
      {error && (
        <div className="alert alert-error" role="alert">
          <span>{error}</span>
          <button type="button" className="btn btn-sm" onClick={() => void loadPersonalSummary()}>
            Muat Ulang
          </button>
        </div>
      )}

      <section className="card-lg">
        <h2 style={{ margin: "0 0 6px", fontSize: "1.125rem", fontWeight: 600 }}>
          Selamat datang, {fullName}
        </h2>
        <p style={{ margin: 0, color: "var(--text-secondary)", fontSize: "0.9rem" }}>
          Anda masuk di ruang kerja <strong>{orgName}</strong> dengan peran{" "}
          <strong>{roles.join(", ") || "Karyawan"}</strong>. Ringkasan di bawah ini disesuaikan
          dengan hak akses akun Anda.
        </p>
      </section>

      <div className="fluid-bottom-grid">
        {canReadProjects && (
          <section className="card-lg table-main">
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                marginBottom: 16,
              }}
            >
              <h2 style={{ margin: 0, fontSize: "1rem", fontWeight: 600 }}>Proyek Aktif</h2>
              <Link href="/projects" style={{ fontSize: "0.85rem", fontWeight: 600, color: "var(--color-primary)" }}>
                Buka Proyek
              </Link>
            </div>
            {projects.length === 0 ? (
              <p style={{ margin: 0, color: "var(--text-muted)", fontSize: "0.875rem" }}>
                Belum ada proyek yang tercatat.
              </p>
            ) : (
              <div className="table-wrap">
                <table className="table table-clean">
                  <thead>
                    <tr>
                      <th>Nama Proyek</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {projects.slice(0, 5).map((p) => (
                      <tr key={p.id}>
                        <td style={{ color: "var(--text-primary)", fontWeight: 500 }}>{p.name}</td>
                        <td>
                          <StatusBadge status={p.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {canReadExpenses && (
          <section className="card-lg table-side">
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                marginBottom: 16,
              }}
            >
              <h2 style={{ margin: 0, fontSize: "1rem", fontWeight: 600 }}>Pengeluaran Terbaru</h2>
              <Link href="/expenses" style={{ fontSize: "0.85rem", fontWeight: 600, color: "var(--color-primary)" }}>
                Buka Pengeluaran
              </Link>
            </div>
            {expenses.length === 0 ? (
              <p style={{ margin: 0, color: "var(--text-muted)", fontSize: "0.875rem" }}>
                Belum ada pengajuan pengeluaran.
              </p>
            ) : (
              <div className="table-wrap">
                <table className="table table-clean">
                  <thead>
                    <tr>
                      <th>Keterangan</th>
                      <th className="text-right">Nominal</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {expenses.slice(0, 5).map((exp) => (
                      <tr key={exp.id}>
                        <td style={{ color: "var(--text-primary)", fontWeight: 500 }}>
                          {exp.description || "Pengeluaran operasional"}
                        </td>
                        <td className="text-right tabular-nums" style={{ fontWeight: 600 }}>
                          {formatMoney(exp.amount, exp.currency)}
                        </td>
                        <td>
                          <StatusBadge status={exp.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const { user, organization, hasPermission } = useAuth();
  const canReadAnalytics = hasPermission("analytics.read");
  const canExportAnalytics = hasPermission("analytics.export");
  const canReadCustomers = hasPermission("customers.read");
  const canReadInvoices = hasPermission("invoices.read");
  const canWriteInvoices = hasPermission("invoices.write");
  const canReadProjects = hasPermission("projects.read");
  const canReadExpenses = hasPermission("expenses.read");

  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [customers, setCustomers] = useState<CustomerRow[]>([]);
  const [invoices, setInvoices] = useState<InvoiceRow[]>([]);
  const [chartPeriod, setChartPeriod] = useState<ChartPeriod>("month");
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tableWarnings, setTableWarnings] = useState<string[]>([]);

  const loadExecutiveDashboard = useCallback(async () => {
    if (!user || !canReadAnalytics) return;
    setLoading(true);
    setError(null);
    setTableWarnings([]);

    try {
      const [dashRes, custRes, invRes] = await Promise.allSettled([
        apiFetch<DashboardData>("/api/v1/analytics/dashboard"),
        canReadCustomers ? apiFetch<CustomerRow[]>("/api/v1/customers") : Promise.resolve([]),
        canReadInvoices ? apiFetch<InvoiceRow[]>("/api/v1/invoices") : Promise.resolve([]),
      ]);

      if (dashRes.status === "rejected") {
        setError(dashRes.reason?.message || "Gagal memuat ringkasan dasbor.");
        setDashboard(null);
      } else {
        setDashboard(dashRes.value);
      }

      const warnings: string[] = [];
      if (custRes.status === "fulfilled") {
        setCustomers(custRes.value);
      } else {
        warnings.push("Daftar pelanggan gagal dimuat.");
      }

      if (invRes.status === "fulfilled") {
        setInvoices(invRes.value);
      } else {
        warnings.push("Daftar transaksi gagal dimuat.");
      }
      setTableWarnings(warnings);
    } finally {
      setLoading(false);
    }
  }, [user, canReadAnalytics, canReadCustomers, canReadInvoices]);

  useEffect(() => {
    if (!user) return;
    if (!canReadAnalytics) {
      setLoading(false);
      return;
    }
    void loadExecutiveDashboard();
  }, [user, canReadAnalytics, loadExecutiveDashboard]);

  const currency = dashboard?.currency || organization?.base_currency || "IDR";

  const invoiceTrendData = useMemo<LineDatum[]>(() => {
    if (invoices.length === 0) return [];
    const grouped = new Map<string, number>();

    const sorted = [...invoices].sort((a, b) => a.issue_date.localeCompare(b.issue_date));
    for (const inv of sorted) {
      const key =
        chartPeriod === "year"
          ? inv.issue_date.slice(0, 4)
          : chartPeriod === "month"
          ? inv.issue_date.slice(0, 7)
          : inv.issue_date.slice(5, 10);
      grouped.set(key, (grouped.get(key) ?? 0) + toNum(inv.total_amount));
    }

    return Array.from(grouped.entries())
      .slice(-8)
      .map(([periodKey, sum]) => ({
        label: periodKey,
        value: sum,
        formattedValue: formatMoney(sum, currency),
      }));
  }, [invoices, chartPeriod, currency]);

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      const token = getAccessToken();
      const res = await fetch(`${API_BASE_URL}/api/v1/analytics/exports/invoices.csv`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) {
        throw new Error("Gagal mengekspor laporan tagihan.");
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "laporan-tagihan.csv";
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setTableWarnings((prev) => [...prev, (err as Error).message]);
    } finally {
      setExporting(false);
    }
  };

  const totalBilled = toNum(dashboard?.kpis.total_billed);
  const totalCollected = toNum(dashboard?.kpis.total_collected);
  const outstandingAr = toNum(dashboard?.kpis.outstanding_ar);
  const totalExpenses = toNum(dashboard?.kpis.total_expenses);

  const collectionPct = totalBilled > 0 ? Math.round((totalCollected / totalBilled) * 100) : 0;
  const expenseRatioPct = totalBilled > 0 ? Math.min(100, Math.round((totalExpenses / totalBilled) * 100)) : 0;
  const activeCustomersCount = customers.filter((c) => c.status.toLowerCase() === "active").length;
  const totalOrdersCount = (dashboard?.counts.purchase_orders ?? 0) + invoices.length;

  const operationalSummaryItems = dashboard
    ? [
        { label: "Proyek Aktif", value: dashboard.counts.projects, href: "/projects", perm: "projects.read" },
        { label: "Tugas Terbuka", value: dashboard.counts.open_tasks, href: "/projects", perm: "projects.read" },
        { label: "Pesanan Pembelian", value: dashboard.counts.purchase_orders, href: "/procurement", perm: "procurement.read" },
        { label: "Pemasok Terdaftar", value: dashboard.counts.vendors, href: "/vendors", perm: "vendors.read" },
        { label: "Karyawan Aktif", value: dashboard.counts.employees, href: "/hr", perm: "hr.read" },
        { label: "Aset Terdaftar", value: dashboard.counts.assets, href: "/assets", perm: "assets.read" },
      ]
    : [];

  return (
    <AppShell
      title="Beranda"
      subtitle={`Ringkasan operasional ${organization?.name || "kantor"} secara langsung`}
      actions={
        canWriteInvoices ? (
          <Link href="/invoices" className="btn btn-primary" style={{ minHeight: 44 }}>
            + Buat Tagihan
          </Link>
        ) : undefined
      }
    >
      {!canReadAnalytics && user ? (
        <EmployeeWorkspaceView
          fullName={user.full_name}
          orgName={organization?.name || "Ruang Kerja"}
          roles={user.roles}
          canReadProjects={canReadProjects}
          canReadExpenses={canReadExpenses}
        />
      ) : loading ? (
        <DashboardSkeleton />
      ) : error ? (
        <div className="alert alert-error" role="alert">
          <span>{error}</span>
          <button type="button" className="btn btn-sm" onClick={() => void loadExecutiveDashboard()}>
            Muat Ulang
          </button>
        </div>
      ) : !dashboard ? (
        <div className="card-lg" style={{ textAlign: "center", color: "var(--text-muted)" }}>
          Data ringkasan belum tersedia saat ini.
        </div>
      ) : (
        <div className="dashboard-stack">
          {tableWarnings.length > 0 && (
            <div className="alert alert-error" role="alert">
              <span>{tableWarnings.join(" ")}</span>
              <button type="button" className="btn btn-sm" onClick={() => void loadExecutiveDashboard()}>
                Muat Ulang
              </button>
            </div>
          )}

          {/* Grid Atas & Tengah (12-kolom asimetris) */}
          <div className="fluid-top-grid">
            <div className="kpi-group">
              <KpiCard
                icon="sales"
                label="Penjualan"
                value={formatMoney(totalBilled, currency)}
                badgeText={totalBilled > 0 ? `Tertagih ${collectionPct}%` : "Belum ada"}
                badgeVariant={totalBilled > 0 ? (collectionPct >= 50 ? "green" : "blue") : "neutral"}
                progressPercent={totalBilled > 0 ? collectionPct : 0}
              />
              <KpiCard
                icon="orders"
                label="Pesanan"
                value={String(totalOrdersCount)}
                badgeText={`${dashboard.counts.purchase_orders} PO`}
                badgeVariant={totalOrdersCount > 0 ? "blue" : "neutral"}
                progressPercent={totalOrdersCount > 0 ? Math.min(100, totalOrdersCount * 10) : 0}
              />
              <KpiCard
                icon="expenses"
                label="Pengeluaran"
                value={formatMoney(totalExpenses, currency)}
                badgeText={totalExpenses > 0 ? `${expenseRatioPct}% omzet` : "Nihil"}
                badgeVariant={totalExpenses > 0 ? (expenseRatioPct > 80 ? "amber" : "green") : "neutral"}
                progressPercent={totalExpenses > 0 ? Math.max(12, expenseRatioPct) : 0}
              />
              <KpiCard
                icon="customers"
                label="Pelanggan"
                value={String(dashboard.counts.customers)}
                badgeText={
                  dashboard.counts.customers > 0
                    ? canReadCustomers
                      ? `${activeCustomersCount} Aktif`
                      : "Terdaftar"
                    : "Kosong"
                }
                badgeVariant={dashboard.counts.customers > 0 ? "green" : "neutral"}
                progressPercent={
                  dashboard.counts.customers > 0
                    ? canReadCustomers
                      ? Math.round((activeCustomersCount / dashboard.counts.customers) * 100)
                      : 100
                    : 0
                }
              />
            </div>

            <LineChartCard
              className="chart-main"
              title="Tren Tagihan"
              legendLabel="Nominal tagihan per periode"
              emptyMessage="Belum ada tagihan untuk membentuk grafik tren."
              data={invoiceTrendData}
              period={chartPeriod}
              onPeriodChange={setChartPeriod}
            />

            <DonutChartCard
              className="chart-side"
              title="Komposisi Keuangan"
              centerLabel="Total Tagihan"
              centerValue={formatMoney(totalBilled, currency)}
              emptyMessage="Belum ada data keuangan untuk ditampilkan."
              segments={[
                {
                  label: "Tertagih",
                  value: totalCollected,
                  color: "var(--color-primary)",
                  formattedValue: formatMoney(totalCollected, currency),
                },
                {
                  label: "Piutang",
                  value: Math.max(0, outstandingAr),
                  color: "var(--color-chart-alt)",
                  formattedValue: formatMoney(Math.max(0, outstandingAr), currency),
                },
                {
                  label: "Pengeluaran",
                  value: totalExpenses,
                  color: "var(--color-chart-tint)",
                  formattedValue: formatMoney(totalExpenses, currency),
                },
              ]}
            />

            <aside className="card-lg summary-tall" style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 16 }}>
              <div>
                <h2 style={{ margin: "0 0 4px", fontSize: "1rem", fontWeight: 600, color: "var(--text-primary)" }}>
                  Ringkasan Operasional
                </h2>
                <p style={{ margin: 0, fontSize: "0.82rem", color: "var(--text-muted)" }}>
                  Status modul aktif lintas divisi
                </p>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {operationalSummaryItems.map((item) => {
                  const allowed = hasPermission(item.perm);
                  const rowStyle: React.CSSProperties = {
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "10px 12px",
                    borderRadius: "var(--radius-control)",
                    border: "1px solid var(--border-row)",
                    background: "var(--bg-canvas)",
                    minHeight: 44,
                  };
                  return allowed ? (
                    <Link key={item.label} href={item.href} style={rowStyle}>
                      <span style={{ fontSize: "0.875rem", fontWeight: 500, color: "var(--text-secondary)" }}>
                        {item.label}
                      </span>
                      <span className="tabular-nums" style={{ fontSize: "0.95rem", fontWeight: 700, color: "var(--color-primary)" }}>
                        {item.value}
                      </span>
                    </Link>
                  ) : (
                    <div key={item.label} style={rowStyle}>
                      <span style={{ fontSize: "0.875rem", fontWeight: 500, color: "var(--text-secondary)" }}>
                        {item.label}
                      </span>
                      <span className="tabular-nums" style={{ fontSize: "0.95rem", fontWeight: 700, color: "var(--text-primary)" }}>
                        {item.value}
                      </span>
                    </div>
                  );
                })}
              </div>

              <div style={{ paddingTop: 8, borderTop: "1px solid var(--border-row)", display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: "0.82rem" }}>
                <span style={{ color: "var(--text-muted)" }}>Nilai Prospek CRM</span>
                <strong className="tabular-nums" style={{ color: "var(--text-primary)" }}>
                  {formatMoney(dashboard.kpis.pipeline_value, currency)}
                </strong>
              </div>
            </aside>
          </div>

          {/* Baris Bawah: Tabel Operasional Utama (col-span-7) + Panel Transaksi Terbaru (col-span-5) */}
          <div className="fluid-bottom-grid">
            <section className="card-lg table-main">
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 12,
                  flexWrap: "wrap",
                  marginBottom: 16,
                }}
              >
                <h2 style={{ margin: 0, fontSize: "1rem", fontWeight: 600 }}>Daftar Pelanggan</h2>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  {canExportAnalytics && invoices.length > 0 && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={exporting}
                      onClick={() => void handleExportCsv()}
                    >
                      {exporting ? "Mengekspor..." : "Export Laporan"}
                    </button>
                  )}
                  {canReadCustomers && (
                    <Link
                      href="/customers"
                      style={{ fontSize: "0.85rem", fontWeight: 600, color: "var(--color-primary)" }}
                    >
                      Lihat semua
                    </Link>
                  )}
                </div>
              </div>

              {!canReadCustomers ? (
                <p style={{ margin: 0, color: "var(--text-muted)", fontSize: "0.875rem" }}>
                  Akun Anda tidak memiliki akses untuk melihat daftar pelanggan.
                </p>
              ) : customers.length === 0 ? (
                <p style={{ margin: 0, color: "var(--text-muted)", fontSize: "0.875rem" }}>
                  Belum ada pelanggan terdaftar.
                </p>
              ) : (
                <div className="table-wrap">
                  <table className="table table-clean">
                    <thead>
                      <tr>
                        <th>Kode</th>
                        <th>Nama Pelanggan</th>
                        <th>Email</th>
                        <th>Mata Uang</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {customers.slice(0, 6).map((c) => (
                        <tr key={c.id}>
                          <td style={{ color: "var(--text-primary)", fontWeight: 600, whiteSpace: "nowrap" }}>
                            {c.code}
                          </td>
                          <td style={{ color: "var(--text-primary)" }}>{c.name}</td>
                          <td style={{ color: "var(--text-muted)" }}>{c.email || "-"}</td>
                          <td style={{ color: "var(--text-secondary)", fontWeight: 500 }}>
                            {c.currency}
                          </td>
                          <td>
                            <StatusBadge status={c.status} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="card-lg table-side">
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  marginBottom: 16,
                }}
              >
                <h2 style={{ margin: 0, fontSize: "1rem", fontWeight: 600 }}>Transaksi Terbaru</h2>
                {canReadInvoices && (
                  <Link
                    href="/invoices"
                    style={{ fontSize: "0.85rem", fontWeight: 600, color: "var(--color-primary)" }}
                  >
                    Lihat semua
                  </Link>
                )}
              </div>

              {!canReadInvoices ? (
                <p style={{ margin: 0, color: "var(--text-muted)", fontSize: "0.875rem" }}>
                  Akun Anda tidak memiliki akses untuk melihat daftar transaksi.
                </p>
              ) : invoices.length === 0 ? (
                <p style={{ margin: 0, color: "var(--text-muted)", fontSize: "0.875rem" }}>
                  Belum ada transaksi penjualan tercatat.
                </p>
              ) : (
                <div className="table-wrap">
                  <table className="table table-clean">
                    <thead>
                      <tr>
                        <th>Nomor</th>
                        <th>Tanggal</th>
                        <th className="text-right">Nominal</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {invoices.slice(0, 6).map((inv) => (
                        <tr key={inv.id}>
                          <td style={{ color: "var(--text-primary)", fontWeight: 600, whiteSpace: "nowrap" }}>
                            {inv.number}
                          </td>
                          <td style={{ color: "var(--text-muted)", whiteSpace: "nowrap" }}>
                            {inv.issue_date}
                          </td>
                          <td
                            className="text-right tabular-nums"
                            style={{ color: "var(--text-primary)", fontWeight: 600, whiteSpace: "nowrap" }}
                          >
                            {formatMoney(inv.total_amount, inv.currency)}
                          </td>
                          <td>
                            <StatusBadge status={inv.status} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        </div>
      )}
    </AppShell>
  );
}
