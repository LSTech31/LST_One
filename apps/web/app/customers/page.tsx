"use client";

import React, { useEffect, useState } from "react";
import { AppShell, StatusBadge } from "@/components/AppShell";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { CURRENCY_OPTIONS, isValidEmail } from "@/lib/validation";

interface Customer {
  id: string;
  code: string;
  name: string;
  email: string | null;
  phone: string | null;
  currency: string;
  status: string;
}

export default function CustomersPage() {
  const { user, organization } = useAuth();
  const [items, setItems] = useState<Customer[]>([]);
  const [form, setForm] = useState({ code: "", name: "", email: "", phone: "", currency: organization?.base_currency ?? "USD" });
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    apiFetch<Customer[]>("/api/v1/customers").then(setItems).catch((e) => setError(e.message));
  };

  useEffect(() => {
    if (user) load();
  }, [user]);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!form.code.trim() || !form.name.trim()) {
      setError("Customer code and name are required.");
      return;
    }
    if (form.email.trim() && !isValidEmail(form.email)) {
      setError("Enter a valid customer email address (e.g. billing@client.com).");
      return;
    }
    try {
      await apiFetch("/api/v1/customers", {
        method: "POST",
        body: JSON.stringify({ ...form, email: form.email.trim() || null }),
      });
      setForm({ code: "", name: "", email: "", phone: "", currency: organization?.base_currency ?? "USD" });
      load();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <AppShell title="Customers" subtitle="Shared customer directory linked to Projects, Invoices, and CRM">
      {error && <div className="alert alert-error">{error}</div>}
      <div className="grid" style={{ gap: "1.25rem" }}>
        <form onSubmit={create} noValidate className="card grid grid-4">
          <div><label className="label">Code</label><input className="input" required value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="CUST-001" /></div>
          <div><label className="label">Name</label><input className="input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
          <div><label className="label">Email</label><input className="input" type="email" placeholder="billing@client.com" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
          <div><label className="label">Currency</label><select className="select" value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })}>{CURRENCY_OPTIONS.map((c) => <option key={c.code} value={c.code}>{c.code}</option>)}</select></div>
          <div style={{ display: "flex", alignItems: "flex-end" }}><button className="btn btn-primary" type="submit" style={{ width: "100%" }}>Add Customer</button></div>
        </form>
        <div className="card table-wrap">
          <table className="table">
            <thead><tr><th>Code</th><th>Name</th><th>Email</th><th>Currency</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>
              {items.length === 0 ? (
                <tr><td colSpan={6} style={{ color: "var(--muted)" }}>No customers yet.</td></tr>
              ) : items.map((c) => (
                <tr key={c.id}>
                  <td><strong>{c.code}</strong></td>
                  <td>{c.name}</td>
                  <td>{c.email || "-"}</td>
                  <td>{c.currency}</td>
                  <td><StatusBadge status={c.status} /></td>
                  <td>{c.status === "active" && <button className="btn btn-sm" onClick={async () => { await apiFetch(`/api/v1/customers/${c.id}/archive`, { method: "POST" }); load(); }}>Archive</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </AppShell>
  );
}
