"use client";

import React, { useEffect, useState } from "react";
import { AppShell, StatusBadge } from "@/components/AppShell";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth";

interface Vendor {
  id: string;
  code: string;
  name: string;
  email: string | null;
  currency: string;
  payment_terms_days: number;
  status: string;
}

export default function VendorsPage() {
  const { user, organization } = useAuth();
  const [items, setItems] = useState<Vendor[]>([]);
  const [form, setForm] = useState({ code: "", name: "", email: "", payment_terms_days: 30, currency: organization?.base_currency ?? "USD" });
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    apiFetch<Vendor[]>("/api/v1/vendors").then(setItems).catch((e) => setError(e.message));
  };

  useEffect(() => {
    if (user) load();
  }, [user]);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch("/api/v1/vendors", { method: "POST", body: JSON.stringify(form) });
      setForm({ code: "", name: "", email: "", payment_terms_days: 30, currency: organization?.base_currency ?? "USD" });
      load();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <AppShell title="Vendors" subtitle="Supplier directory linked to Procurement and Assets">
      {error && <div className="alert alert-error">{error}</div>}
      <div className="grid" style={{ gap: "1.25rem" }}>
        <form onSubmit={create} className="card grid grid-4">
          <div><label className="label">Code</label><input className="input" required value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="VEND-001" /></div>
          <div><label className="label">Name</label><input className="input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
          <div><label className="label">Payment Terms (days)</label><input className="input" type="number" min={0} value={form.payment_terms_days} onChange={(e) => setForm({ ...form, payment_terms_days: Number(e.target.value) })} /></div>
          <div style={{ display: "flex", alignItems: "flex-end" }}><button className="btn btn-primary" type="submit" style={{ width: "100%" }}>Add Vendor</button></div>
        </form>
        <div className="card table-wrap">
          <table className="table">
            <thead><tr><th>Code</th><th>Name</th><th>Email</th><th>Currency</th><th>Terms</th><th>Status</th></tr></thead>
            <tbody>
              {items.length === 0 ? (
                <tr><td colSpan={6} style={{ color: "var(--muted)" }}>No vendors yet.</td></tr>
              ) : items.map((v) => (
                <tr key={v.id}>
                  <td><strong>{v.code}</strong></td>
                  <td>{v.name}</td>
                  <td>{v.email || "-"}</td>
                  <td>{v.currency}</td>
                  <td>Net {v.payment_terms_days}</td>
                  <td><StatusBadge status={v.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </AppShell>
  );
}
