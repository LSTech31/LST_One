"use client";

import React, { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { apiFetch, formatMoney } from "@/lib/api";
import { useAuth } from "@/lib/auth";

interface ValuationItem { product_id: string; sku: string; name: string; on_hand: string; unit_cost: string; total_value: string; }
interface Valuation { currency: string; total_value: string; items: ValuationItem[]; }

export default function InventoryPage() {
  const { user, organization } = useAuth();
  const [val, setVal] = useState<Valuation | null>(null);
  const [form, setForm] = useState({ sku: "", name: "", unit_cost: "100", sale_price: "150" });

  const load = () => {
    apiFetch<Valuation>("/api/v1/inventory/valuation").then(setVal).catch(() => {});
  };

  useEffect(() => {
    if (user) load();
  }, [user]);

  return (
    <AppShell title="Inventory & Stock Ledger" subtitle="Append-only stock movements with real-time on-hand quantities and valuation">
      <div className="grid" style={{ gap: "1.25rem" }}>
        <div className="card">
          <div className="label">Total Inventory Valuation</div>
          <div style={{ fontSize: "1.5rem", fontWeight: 700 }}>{formatMoney(val?.total_value ?? "0", val?.currency ?? organization?.base_currency)}</div>
        </div>
        <form className="card grid grid-4" onSubmit={async (e) => {
          e.preventDefault();
          await apiFetch("/api/v1/inventory/products", {
            method: "POST",
            body: JSON.stringify({ ...form, currency: organization?.base_currency ?? "USD" }),
          });
          setForm({ sku: "", name: "", unit_cost: "100", sale_price: "150" });
          load();
        }}>
          <div><label className="label">SKU</label><input className="input" required value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} placeholder="SKU-001" /></div>
          <div><label className="label">Product Name</label><input className="input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
          <div><label className="label">Unit Cost</label><input className="input" type="number" step="0.01" value={form.unit_cost} onChange={(e) => setForm({ ...form, unit_cost: e.target.value })} /></div>
          <div style={{ display: "flex", alignItems: "flex-end" }}><button className="btn btn-primary" type="submit" style={{ width: "100%" }}>Add Product</button></div>
        </form>
        <div className="card table-wrap">
          <table className="table">
            <thead><tr><th>SKU</th><th>Product</th><th>On Hand</th><th>Unit Cost</th><th>Total Value</th></tr></thead>
            <tbody>
              {!val || val.items.length === 0 ? <tr><td colSpan={5} style={{ color: "var(--muted)" }}>No products registered.</td></tr> : val.items.map((item) => (
                <tr key={item.product_id}>
                  <td><strong>{item.sku}</strong></td><td>{item.name}</td><td>{item.on_hand}</td>
                  <td>{formatMoney(item.unit_cost, val.currency)}</td><td>{formatMoney(item.total_value, val.currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </AppShell>
  );
}
