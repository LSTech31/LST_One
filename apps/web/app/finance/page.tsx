"use client";

import React, { useEffect, useState } from "react";
import { AppShell, StatusBadge } from "@/components/AppShell";
import { apiFetch, formatMoney } from "@/lib/api";
import { useAuth } from "@/lib/auth";

interface Account { id: string; code: string; name: string; account_type: string; }
interface Journal { id: string; journal_number: string; entry_date: string; description: string; status: string; total_debit: string; total_credit: string; }
interface TrialBalance { currency: string; total_debit: string; total_credit: string; is_balanced: boolean; accounts: { code: string; name: string; account_type: string; debit: string; credit: string; balance: string }[]; }

export default function FinancePage() {
  const { user } = useAuth();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [journals, setJournals] = useState<Journal[]>([]);
  const [tb, setTb] = useState<TrialBalance | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    try {
      const [a, j, t] = await Promise.all([
        apiFetch<Account[]>("/api/v1/finance/accounts"),
        apiFetch<Journal[]>("/api/v1/finance/journals"),
        apiFetch<TrialBalance>("/api/v1/finance/reports/trial-balance"),
      ]);
      setAccounts(a);
      setJournals(j);
      setTb(t);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  useEffect(() => {
    if (user) void load();
  }, [user]);

  return (
    <AppShell
      title="Finance & Accounting Ledger"
      subtitle="Double-entry chart of accounts, immutable posted journals, reversals, and trial balance"
      actions={
        <button className="btn btn-primary btn-sm" onClick={async () => {
          await apiFetch("/api/v1/finance/accounts/seed-defaults", { method: "POST" });
          void load();
        }}>Seed Default Accounts</button>
      }
    >
      {error && <div className="alert alert-error">{error}</div>}
      <div className="grid" style={{ gap: "1.25rem" }}>
        {tb && (
          <div className="grid grid-3">
            <div className="card"><div className="label">Total Debit</div><div style={{ fontSize: "1.3rem", fontWeight: 700 }}>{formatMoney(tb.total_debit, tb.currency)}</div></div>
            <div className="card"><div className="label">Total Credit</div><div style={{ fontSize: "1.3rem", fontWeight: 700 }}>{formatMoney(tb.total_credit, tb.currency)}</div></div>
            <div className="card"><div className="label">Ledger Integrity</div><div style={{ fontSize: "1.1rem", fontWeight: 700, color: tb.is_balanced ? "var(--success)" : "var(--danger)" }}>{tb.is_balanced ? "Balanced" : "Out of balance"}</div></div>
          </div>
        )}

        <div className="card table-wrap">
          <h3 style={{ marginTop: 0 }}>Journal Entries</h3>
          <table className="table">
            <thead><tr><th>Number</th><th>Date</th><th>Description</th><th>Debit</th><th>Credit</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>
              {journals.length === 0 ? <tr><td colSpan={7} style={{ color: "var(--muted)" }}>No journal entries yet.</td></tr> : journals.map((j) => (
                <tr key={j.id}>
                  <td><strong>{j.journal_number}</strong></td>
                  <td>{j.entry_date}</td>
                  <td>{j.description}</td>
                  <td>{formatMoney(j.total_debit)}</td>
                  <td>{formatMoney(j.total_credit)}</td>
                  <td><StatusBadge status={j.status} /></td>
                  <td>
                    {j.status === "draft" && <button className="btn btn-sm btn-primary" onClick={async () => { await apiFetch(`/api/v1/finance/journals/${j.id}/post`, { method: "POST" }); void load(); }}>Post</button>}
                    {j.status === "posted" && <button className="btn btn-sm" onClick={async () => { await apiFetch(`/api/v1/finance/journals/${j.id}/reverse`, { method: "POST" }); void load(); }}>Reverse</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="card table-wrap">
          <h3 style={{ marginTop: 0 }}>Chart of Accounts ({accounts.length})</h3>
          <table className="table">
            <thead><tr><th>Code</th><th>Account Name</th><th>Type</th></tr></thead>
            <tbody>
              {accounts.map((a) => (
                <tr key={a.id}><td><strong>{a.code}</strong></td><td>{a.name}</td><td style={{ textTransform: "capitalize" }}>{a.account_type}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </AppShell>
  );
}
