"use client";

import React, { useEffect, useMemo, useState } from "react";
import { AppShell } from "@/components/AppShell";
import {
  ChartPeriod,
  RevenueExpenseChartCard,
  RevenueExpensePoint,
} from "@/components/DashboardCharts";
import { API_BASE_URL, apiFetch, formatMoney, getAccessToken } from "@/lib/api";
import { useAuth } from "@/lib/auth";

interface TrendInvoiceRow {
  id: string;
  currency?: string;
  issue_date: string;
  total_amount: string;
  status?: string;
}

interface TrendExpenseRow {
  id: string;
  currency?: string;
  expense_date: string;
  amount: string;
  status?: string;
}

interface TrendEntry {
  date: string;
  amount: number;
}

const MONTH_LABELS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function parseDatePart(value: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) return null;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { year, month, day };
}

function buildTrendPoints(
  invoices: TrendInvoiceRow[],
  expenses: TrendExpenseRow[],
  period: ChartPeriod
): RevenueExpensePoint[] {
  const revenueEntries: TrendEntry[] = [];
  const expenseEntries: TrendEntry[] = [];
  let latestDate = "";

  for (const invoice of invoices) {
    if (invoice.status === "voided") continue;
    if (!parseDatePart(invoice.issue_date)) continue;
    const amount = Number.parseFloat(invoice.total_amount);
    if (!Number.isFinite(amount)) continue;
    const date = invoice.issue_date.slice(0, 10);
    if (date > latestDate) latestDate = date;
    revenueEntries.push({ date, amount });
  }

  for (const expense of expenses) {
    if (expense.status === "rejected") continue;
    if (!parseDatePart(expense.expense_date)) continue;
    const amount = Number.parseFloat(expense.amount);
    if (!Number.isFinite(amount)) continue;
    const date = expense.expense_date.slice(0, 10);
    if (date > latestDate) latestDate = date;
    expenseEntries.push({ date, amount });
  }

  if (!latestDate) return [];
  const latest = parseDatePart(latestDate);
  if (!latest) return [];

  const buckets: RevenueExpensePoint[] = [];

  if (period === "week") {
    const endUtc = Date.UTC(latest.year, latest.month - 1, latest.day);
    for (let offset = 6; offset >= 0; offset--) {
      const current = new Date(endUtc - offset * 86400000);
      const year = current.getUTCFullYear();
      const month = current.getUTCMonth() + 1;
      const day = current.getUTCDate();
      buckets.push({
        key: `${year}-${pad2(month)}-${pad2(day)}`,
        label: `${day} ${MONTH_LABELS[month - 1]}`,
        tooltipLabel: `${day} ${MONTH_LABELS[month - 1]} ${year}`,
        revenue: 0,
        expense: 0,
      });
    }
  } else if (period === "month") {
    const latestMonthIndex = latest.year * 12 + (latest.month - 1);
    for (let offset = 5; offset >= 0; offset--) {
      const monthIndex = latestMonthIndex - offset;
      const year = Math.floor(monthIndex / 12);
      const month = (monthIndex % 12) + 1;
      buckets.push({
        key: `${year}-${pad2(month)}`,
        label: `${MONTH_LABELS[month - 1]} ${String(year).slice(2)}`,
        tooltipLabel: `${MONTH_LABELS[month - 1]} ${year}`,
        revenue: 0,
        expense: 0,
      });
    }
  } else {
    for (let offset = 4; offset >= 0; offset--) {
      const year = latest.year - offset;
      buckets.push({
        key: String(year),
        label: String(year),
        tooltipLabel: `Tahun ${year}`,
        revenue: 0,
        expense: 0,
      });
    }
  }

  const bucketMap = new Map(buckets.map((bucket) => [bucket.key, bucket]));
  const keyForDate = (date: string) =>
    period === "week" ? date.slice(0, 10) : period === "month" ? date.slice(0, 7) : date.slice(0, 4);

  for (const entry of revenueEntries) {
    const bucket = bucketMap.get(keyForDate(entry.date));
    if (bucket) bucket.revenue += entry.amount;
  }
  for (const entry of expenseEntries) {
    const bucket = bucketMap.get(keyForDate(entry.date));
    if (bucket) bucket.expense += entry.amount;
  }

  return buckets;
}

export default function AnalyticsPage() {
  const { user, organization } = useAuth();
  const [pnl, setPnl] = useState<{ currency: string; total_revenue: string; total_expense: string; net_income: string } | null>(null);
  const [bs, setBs] = useState<{ currency: string; total_assets: string; total_liabilities: string; total_equity: string } | null>(null);
  const [trendInvoices, setTrendInvoices] = useState<TrendInvoiceRow[] | null>(null);
  const [trendExpenses, setTrendExpenses] = useState<TrendExpenseRow[] | null>(null);
  const [trendPeriod, setTrendPeriod] = useState<ChartPeriod>("month");
  const [trendLoading, setTrendLoading] = useState(true);
  const [trendError, setTrendError] = useState<string | null>(null);
  const [trendReloadKey, setTrendReloadKey] = useState(0);

  useEffect(() => {
    if (!user) return;
    apiFetch<typeof pnl>("/api/v1/finance/reports/profit-and-loss")
      .then(setPnl)
      .catch((err) => {
        console.error("Gagal memuat laporan Profit & Loss.", err);
      });
    apiFetch<typeof bs>("/api/v1/finance/reports/balance-sheet")
      .then(setBs)
      .catch((err) => {
        console.error("Gagal memuat laporan Balance Sheet.", err);
      });
  }, [user]);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    setTrendLoading(true);
    setTrendError(null);

    Promise.allSettled([
      apiFetch<TrendInvoiceRow[]>("/api/v1/invoices"),
      apiFetch<TrendExpenseRow[]>("/api/v1/expenses"),
    ]).then(([invoiceResult, expenseResult]) => {
      if (cancelled) return;

      const problems: string[] = [];
      let invoices: TrendInvoiceRow[] = [];
      let expenses: TrendExpenseRow[] = [];

      if (invoiceResult.status === "fulfilled") {
        invoices = invoiceResult.value;
      } else {
        const reason = invoiceResult.reason;
        problems.push(`Faktur: ${reason instanceof Error ? reason.message : "gagal dimuat."}`);
      }

      if (expenseResult.status === "fulfilled") {
        expenses = expenseResult.value;
      } else {
        const reason = expenseResult.reason;
        problems.push(`Pengeluaran: ${reason instanceof Error ? reason.message : "gagal dimuat."}`);
      }

      if (problems.length > 0) {
        setTrendInvoices(null);
        setTrendExpenses(null);
        setTrendError(problems.join(" "));
        setTrendLoading(false);
        return;
      }

      setTrendInvoices(invoices);
      setTrendExpenses(expenses);
      setTrendLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [user, trendReloadKey]);

  const trendData = useMemo<RevenueExpensePoint[]>(() => {
    if (!trendInvoices || !trendExpenses) return [];
    return buildTrendPoints(trendInvoices, trendExpenses, trendPeriod);
  }, [trendInvoices, trendExpenses, trendPeriod]);

  const trendCurrency =
    pnl?.currency ||
    trendInvoices?.[0]?.currency ||
    trendExpenses?.[0]?.currency ||
    organization?.base_currency ||
    "IDR";

  const exportInvoices = async () => {
    const token = getAccessToken();
    const res = await fetch(`${API_BASE_URL}/api/v1/analytics/exports/invoices.csv`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "invoices.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <AppShell
      title="Analytics & Reports"
      subtitle="Permission-aware financial statements and operational exports"
      actions={<button className="btn btn-primary btn-sm" onClick={exportInvoices}>Export Invoices CSV</button>}
    >
      <div className="analytics-grid">
        <div className="card analytics-half">
          <h3 style={{ marginTop: 0 }}>Profit & Loss</h3>
          <div className="grid">
            <div><span className="label">Total Revenue</span><strong>{formatMoney(pnl?.total_revenue ?? "0", pnl?.currency)}</strong></div>
            <div><span className="label">Total Expenses</span><strong>{formatMoney(pnl?.total_expense ?? "0", pnl?.currency)}</strong></div>
            <div><span className="label">Net Income</span><strong style={{ color: "var(--brand-primary)" }}>{formatMoney(pnl?.net_income ?? "0", pnl?.currency)}</strong></div>
          </div>
        </div>
        <div className="card analytics-half">
          <h3 style={{ marginTop: 0 }}>Balance Sheet</h3>
          <div className="grid">
            <div><span className="label">Total Assets</span><strong>{formatMoney(bs?.total_assets ?? "0", bs?.currency)}</strong></div>
            <div><span className="label">Total Liabilities</span><strong>{formatMoney(bs?.total_liabilities ?? "0", bs?.currency)}</strong></div>
            <div><span className="label">Total Equity</span><strong>{formatMoney(bs?.total_equity ?? "0", bs?.currency)}</strong></div>
          </div>
        </div>
        <RevenueExpenseChartCard
          className="analytics-full"
          title="Tren Pendapatan & Pengeluaran"
          data={trendData}
          currency={trendCurrency}
          period={trendPeriod}
          onPeriodChange={setTrendPeriod}
          loading={trendLoading}
          error={trendError}
          onRetry={() => setTrendReloadKey((value) => value + 1)}
          emptyMessage="Belum ada faktur terbit atau pengeluaran disetujui untuk membentuk tren."
        />
      </div>
    </AppShell>
  );
}
