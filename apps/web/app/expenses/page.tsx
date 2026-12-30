"use client";

import React, { useEffect, useState } from "react";
import { AppShell, StatusBadge } from "@/components/AppShell";
import { apiFetch, formatMoney } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { CURRENCY_OPTIONS, validatePositiveNumber } from "@/lib/validation";

interface Expense {
  id: string;
  category: string;
  description: string;
  amount: string;
  currency: string;
  expense_date: string;
  status: string;
  journal_entry_id: string | null;
}

export default function ExpensesPage() {
  const { user, organization } = useAuth();
  const [items, setItems] = useState<Expense[]>([]);
  const [form, setForm] = useState({ category: "Operations", description: "", amount: "", currency: organization?.base_currency ?? "USD", expense_date: "2026-12-29" });
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    apiFetch<Expense[]>("/api/v1/expenses").then(setItems).catch((e) => setError(e.message));
  };

  useEffect(() => {
    if (user) load();
  }, [user]);

  return (
    <AppShell title="Expenses" subtitle="Approving an expense automatically posts a balanced double-entry journal in Finance">
      {error && <div className="alert alert-error">{error}</div>}
      <div className="grid" style={{ gap: "1.25rem" }}>
        <form className="card grid grid-4" noValidate onSubmit={async (e) => {
          e.preventDefault();
          setError(null);
          if (!form.category.trim() || !form.description.trim()) {
            setError("Category and description are required.");
            return;
          }
          const amtErr = validatePositiveNumber(form.amount, "Amount");
          if (amtErr) {
            setError(amtErr);
            return;
          }
          try {
            await apiFetch("/api/v1/expenses", { method: "POST", body: JSON.stringify(form) });
            setForm({ category: "Operations", description: "", amount: "", currency: organization?.base_currency ?? "USD", expense_date: "2026-12-29" });
            load();
          } catch (err) {
            setError((err as Error).message);
          }
        }}>
          <div><label className="label">Category</label><input className="input" required value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} /></div>
          <div><label className="label">Description</label><input className="input" required value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
          <div><label className="label">Amount</label><input className="input" type="number" step="0.01" min="0.01" required value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></div>
          <div><label className="label">Currency</label><select className="select" value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })}>{CURRENCY_OPTIONS.map((c) => <option key={c.code} value={c.code}>{c.code}</option>)}</select></div>
          <div style={{ display: "flex", alignItems: "flex-end" }}><button className="btn btn-primary" type="submit" style={{ width: "100%" }}>Submit Expense</button></div>
        </form>

        <div className="card table-wrap">
          <table className="table">
            <thead><tr><th>Date</th><th>Category</th><th>Description</th><th>Amount</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
              {items.length === 0 ? <tr><td colSpan={6} style={{ color: "var(--muted)" }}>No expenses submitted.</td></tr> : items.map((x) => (
                <tr key={x.id}>
                  <td>{x.expense_date}</td>
                  <td>{x.category}</td>
                  <td>{x.description}</td>
                  <td>{formatMoney(x.amount, x.currency)}</td>
                  <td><StatusBadge status={x.status} /></td>
                  <td style={{ display: "flex", gap: "0.4rem" }}>
                    {x.status === "submitted" && <button className="btn btn-sm btn-primary" onClick={async () => { await apiFetch(`/api/v1/expenses/${x.id}/approve`, { method: "POST" }); load(); }}>Approve</button>}
                    {x.status === "approved" && <button className="btn btn-sm btn-accent" onClick={async () => { await apiFetch(`/api/v1/expenses/${x.id}/reimburse`, { method: "POST" }); load(); }}>Reimburse</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </AppShell>
  );
}
