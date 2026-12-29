"use client";

import React, { useEffect, useState } from "react";
import { AppShell, StatusBadge } from "@/components/AppShell";
import { apiFetch, formatMoney } from "@/lib/api";
import { useAuth } from "@/lib/auth";

interface Asset { id: string; asset_tag: string; name: string; category: string; purchase_cost: string; accumulated_depreciation: string; currency: string; status: string; }

export default function AssetsPage() {
  const { user, organization } = useAuth();
  const [items, setItems] = useState<Asset[]>([]);
  const [form, setForm] = useState({ asset_tag: "", name: "", category: "IT", purchase_cost: "1200", useful_life_months: 36 });

  const load = () => {
    apiFetch<Asset[]>("/api/v1/assets").then(setItems).catch(() => {});
  };

  useEffect(() => {
    if (user) load();
  }, [user]);

  return (
    <AppShell title="Asset Management" subtitle="Asset register, assignments, maintenance, and straight-line depreciation posting">
      <div className="grid" style={{ gap: "1.25rem" }}>
        <form className="card grid grid-4" onSubmit={async (e) => {
          e.preventDefault();
          await apiFetch("/api/v1/assets", {
            method: "POST",
            body: JSON.stringify({ ...form, currency: organization?.base_currency ?? "USD" }),
          });
          setForm({ asset_tag: "", name: "", category: "IT", purchase_cost: "1200", useful_life_months: 36 });
          load();
        }}>
          <div><label className="label">Asset Tag</label><input className="input" required value={form.asset_tag} onChange={(e) => setForm({ ...form, asset_tag: e.target.value })} placeholder="AST-001" /></div>
          <div><label className="label">Name</label><input className="input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
          <div><label className="label">Cost</label><input className="input" type="number" step="0.01" value={form.purchase_cost} onChange={(e) => setForm({ ...form, purchase_cost: e.target.value })} /></div>
          <div style={{ display: "flex", alignItems: "flex-end" }}><button className="btn btn-primary" type="submit" style={{ width: "100%" }}>Register Asset</button></div>
        </form>
        <div className="card table-wrap">
          <table className="table">
            <thead><tr><th>Tag</th><th>Name</th><th>Category</th><th>Cost</th><th>Accum. Dep.</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>
              {items.length === 0 ? <tr><td colSpan={7} style={{ color: "var(--muted)" }}>No assets registered.</td></tr> : items.map((a) => (
                <tr key={a.id}>
                  <td><strong>{a.asset_tag}</strong></td><td>{a.name}</td><td>{a.category}</td>
                  <td>{formatMoney(a.purchase_cost, a.currency)}</td><td>{formatMoney(a.accumulated_depreciation, a.currency)}</td>
                  <td><StatusBadge status={a.status} /></td>
                  <td><button className="btn btn-sm" onClick={async () => { await apiFetch(`/api/v1/assets/${a.id}/depreciate`, { method: "POST" }); load(); }}>Run Dep.</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </AppShell>
  );
}
