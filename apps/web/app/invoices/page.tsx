"use client";

import React, { useEffect, useState } from "react";
import { AppShell, StatusBadge } from "@/components/AppShell";
import { apiFetch, formatMoney } from "@/lib/api";
import { useAuth } from "@/lib/auth";

interface Customer { id: string; name: string; }
interface Invoice {
  id: string;
  number: string;
  currency: string;
  issue_date: string;
  due_date: string;
  total_amount: string;
  paid_amount: string;
  status: string;
}

export default function InvoicesPage() {
  const { user, organization } = useAuth();
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [form, setForm] = useState({ customer_id: "", description: "Consulting services", quantity: "1", unit_price: "1000", tax_rate: "0.1" });
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    try {
      const [invs, custs] = await Promise.all([
        apiFetch<Invoice[]>("/api/v1/invoices"),
        apiFetch<Customer[]>("/api/v1/customers"),
      ]);
      setInvoices(invs);
      setCustomers(custs);
      if (custs.length > 0 && !form.customer_id) setForm((prev) => ({ ...prev, customer_id: custs[0].id }));
    } catch (e) {
      setError((e as Error).message);
    }
  };

  useEffect(() => {
    if (user) void load();
  }, [user]);

  return (
    <AppShell title="Invoices & AR" subtitle="Issuing and paying invoices automatically posts balanced AR/Revenue/Cash journal entries">
      {error && <div className="alert alert-error">{error}</div>}
      <div className="grid" style={{ gap: "1.25rem" }}>
        <form className="card grid grid-4" onSubmit={async (e) => {
          e.preventDefault();
          await apiFetch("/api/v1/invoices", {
            method: "POST",
            body: JSON.stringify({
              customer_id: form.customer_id,
              currency: organization?.base_currency ?? "USD",
              issue_date: "2026-12-29",
              due_date: "2027-01-28",
              lines: [{ description: form.description, quantity: form.quantity, unit_price: form.unit_price, tax_rate: form.tax_rate }],
            }),
          });
          void load();
        }}>
          <div>
            <label className="label">Customer</label>
            <select className="select" required value={form.customer_id} onChange={(e) => setForm({ ...form, customer_id: e.target.value })}>
              {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div><label className="label">Line Description</label><input className="input" required value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
          <div><label className="label">Unit Price</label><input className="input" type="number" step="0.01" required value={form.unit_price} onChange={(e) => setForm({ ...form, unit_price: e.target.value })} /></div>
          <div style={{ display: "flex", alignItems: "flex-end" }}><button className="btn btn-primary" type="submit" style={{ width: "100%" }}>Create Draft</button></div>
        </form>

        <div className="card table-wrap">
          <table className="table">
            <thead><tr><th>Number</th><th>Issue Date</th><th>Due Date</th><th>Total</th><th>Paid</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
              {invoices.length === 0 ? <tr><td colSpan={7} style={{ color: "var(--muted)" }}>No invoices yet.</td></tr> : invoices.map((inv) => {
                const remaining = (Number.parseFloat(inv.total_amount) - Number.parseFloat(inv.paid_amount)).toFixed(2);
                return (
                  <tr key={inv.id}>
                    <td><strong>{inv.number}</strong></td>
                    <td>{inv.issue_date}</td>
                    <td>{inv.due_date}</td>
                    <td>{formatMoney(inv.total_amount, inv.currency)}</td>
                    <td>{formatMoney(inv.paid_amount, inv.currency)}</td>
                    <td><StatusBadge status={inv.status} /></td>
                    <td style={{ display: "flex", gap: "0.4rem" }}>
                      {inv.status === "draft" && <button className="btn btn-sm btn-primary" onClick={async () => { await apiFetch(`/api/v1/invoices/${inv.id}/issue`, { method: "POST" }); void load(); }}>Issue</button>}
                      {(inv.status === "issued" || inv.status === "partially_paid") && (
                        <button className="btn btn-sm btn-accent" onClick={async () => {
                          await apiFetch(`/api/v1/invoices/${inv.id}/payments`, {
                            method: "POST",
                            body: JSON.stringify({ amount: remaining, payment_date: "2026-12-29", idempotency_key: `${inv.id}-full` }),
                          });
                          void load();
                        }}>Mark Paid</button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </AppShell>
  );
}
