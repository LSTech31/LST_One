"use client";

import React, { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { API_BASE_URL, apiFetch, formatMoney, getAccessToken } from "@/lib/api";
import { useAuth } from "@/lib/auth";

export default function AnalyticsPage() {
  const { user } = useAuth();
  const [pnl, setPnl] = useState<{ currency: string; total_revenue: string; total_expense: string; net_income: string } | null>(null);
  const [bs, setBs] = useState<{ currency: string; total_assets: string; total_liabilities: string; total_equity: string } | null>(null);

  useEffect(() => {
    if (!user) return;
    apiFetch<typeof pnl>("/api/v1/finance/reports/profit-and-loss").then(setPnl).catch(() => {});
    apiFetch<typeof bs>("/api/v1/finance/reports/balance-sheet").then(setBs).catch(() => {});
  }, [user]);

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
      <div className="grid grid-2">
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Profit & Loss</h3>
          <div className="grid">
            <div><span className="label">Total Revenue</span><strong>{formatMoney(pnl?.total_revenue ?? "0", pnl?.currency)}</strong></div>
            <div><span className="label">Total Expenses</span><strong>{formatMoney(pnl?.total_expense ?? "0", pnl?.currency)}</strong></div>
            <div><span className="label">Net Income</span><strong style={{ color: "var(--brand-primary)" }}>{formatMoney(pnl?.net_income ?? "0", pnl?.currency)}</strong></div>
          </div>
        </div>
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Balance Sheet</h3>
          <div className="grid">
            <div><span className="label">Total Assets</span><strong>{formatMoney(bs?.total_assets ?? "0", bs?.currency)}</strong></div>
            <div><span className="label">Total Liabilities</span><strong>{formatMoney(bs?.total_liabilities ?? "0", bs?.currency)}</strong></div>
            <div><span className="label">Total Equity</span><strong>{formatMoney(bs?.total_equity ?? "0", bs?.currency)}</strong></div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
