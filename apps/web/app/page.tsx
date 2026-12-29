"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { apiFetch, formatMoney } from "@/lib/api";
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

export default function DashboardPage() {
  const { user } = useAuth();
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    apiFetch<DashboardData>("/api/v1/analytics/dashboard")
      .then(setData)
      .catch((err) => setError(err.message));
  }, [user]);

  return (
    <AppShell
      title="Executive Dashboard"
      subtitle="Live cross-module overview across finance, operations, supply chain, HR, and CRM"
      actions={
        <Link href="/invoices" className="btn btn-primary btn-sm">
          + New Invoice
        </Link>
      }
    >
      {error && <div className="alert alert-error">{error}</div>}
      {!data ? (
        <div className="card">Loading KPIs...</div>
      ) : (
        <div className="grid" style={{ gap: "1.25rem" }}>
          <div className="grid grid-4">
            <div className="card">
              <div className="label">Total Billed</div>
              <div style={{ fontSize: "1.45rem", fontWeight: 700 }}>{formatMoney(data.kpis.total_billed, data.currency)}</div>
            </div>
            <div className="card">
              <div className="label">Collected Revenue</div>
              <div style={{ fontSize: "1.45rem", fontWeight: 700, color: "var(--success)" }}>{formatMoney(data.kpis.total_collected, data.currency)}</div>
            </div>
            <div className="card">
              <div className="label">Outstanding AR</div>
              <div style={{ fontSize: "1.45rem", fontWeight: 700, color: "var(--warning)" }}>{formatMoney(data.kpis.outstanding_ar, data.currency)}</div>
            </div>
            <div className="card">
              <div className="label">Approved Expenses</div>
              <div style={{ fontSize: "1.45rem", fontWeight: 700 }}>{formatMoney(data.kpis.total_expenses, data.currency)}</div>
            </div>
          </div>

          <div className="grid grid-4">
            <Link href="/customers" className="card"><div className="label">Customers</div><div style={{ fontSize: "1.35rem", fontWeight: 700 }}>{data.counts.customers}</div></Link>
            <Link href="/vendors" className="card"><div className="label">Vendors</div><div style={{ fontSize: "1.35rem", fontWeight: 700 }}>{data.counts.vendors}</div></Link>
            <Link href="/projects" className="card"><div className="label">Projects</div><div style={{ fontSize: "1.35rem", fontWeight: 700 }}>{data.counts.projects}</div></Link>
            <Link href="/projects" className="card"><div className="label">Open Tasks</div><div style={{ fontSize: "1.35rem", fontWeight: 700 }}>{data.counts.open_tasks}</div></Link>
            <Link href="/procurement" className="card"><div className="label">Purchase Orders</div><div style={{ fontSize: "1.35rem", fontWeight: 700 }}>{data.counts.purchase_orders}</div></Link>
            <Link href="/assets" className="card"><div className="label">Registered Assets</div><div style={{ fontSize: "1.35rem", fontWeight: 700 }}>{data.counts.assets}</div></Link>
            <Link href="/hr" className="card"><div className="label">Employees</div><div style={{ fontSize: "1.35rem", fontWeight: 700 }}>{data.counts.employees}</div></Link>
            <Link href="/crm" className="card"><div className="label">CRM Pipeline</div><div style={{ fontSize: "1.35rem", fontWeight: 700 }}>{formatMoney(data.kpis.pipeline_value, data.currency)}</div></Link>
          </div>
        </div>
      )}
    </AppShell>
  );
}
