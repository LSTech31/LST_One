"use client";

import React, { useEffect, useState } from "react";
import { AppShell, StatusBadge } from "@/components/AppShell";
import { apiFetch, formatMoney } from "@/lib/api";
import { useAuth } from "@/lib/auth";

interface PR { id: string; number: string; title: string; estimated_total: string; currency: string; status: string; }
interface PO { id: string; number: string; order_date: string; total_amount: string; currency: string; status: string; }

export default function ProcurementPage() {
  const { user, organization } = useAuth();
  const [prs, setPrs] = useState<PR[]>([]);
  const [pos, setPos] = useState<PO[]>([]);
  const [title, setTitle] = useState("");
  const [estimate, setEstimate] = useState("500");

  const load = async () => {
    const [r, o] = await Promise.all([
      apiFetch<PR[]>("/api/v1/procurement/requests"),
      apiFetch<PO[]>("/api/v1/procurement/orders"),
    ]);
    setPrs(r);
    setPos(o);
  };

  useEffect(() => {
    if (user) void load();
  }, [user]);

  return (
    <AppShell title="Procurement" subtitle="Purchase requests, approvals, purchase orders, and goods receipts linked to Inventory">
      <div className="grid" style={{ gap: "1.25rem" }}>
        <form className="card grid grid-3" onSubmit={async (e) => {
          e.preventDefault();
          await apiFetch("/api/v1/procurement/requests", {
            method: "POST",
            body: JSON.stringify({ title, estimated_total: estimate, currency: organization?.base_currency ?? "USD" }),
          });
          setTitle("");
          void load();
        }}>
          <div><label className="label">Request Title</label><input className="input" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Office monitors" /></div>
          <div><label className="label">Estimated Total</label><input className="input" type="number" step="0.01" value={estimate} onChange={(e) => setEstimate(e.target.value)} /></div>
          <div style={{ display: "flex", alignItems: "flex-end" }}><button className="btn btn-primary" type="submit" style={{ width: "100%" }}>Submit PR</button></div>
        </form>

        <div className="card table-wrap">
          <h3 style={{ marginTop: 0 }}>Purchase Requests</h3>
          <table className="table">
            <thead><tr><th>Number</th><th>Title</th><th>Estimate</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>
              {prs.length === 0 ? <tr><td colSpan={5} style={{ color: "var(--muted)" }}>No purchase requests.</td></tr> : prs.map((r) => (
                <tr key={r.id}>
                  <td><strong>{r.number}</strong></td><td>{r.title}</td><td>{formatMoney(r.estimated_total, r.currency)}</td>
                  <td><StatusBadge status={r.status} /></td>
                  <td>{r.status === "pending" && <button className="btn btn-sm btn-primary" onClick={async () => { await apiFetch(`/api/v1/procurement/requests/${r.id}/approve`, { method: "POST" }); void load(); }}>Approve</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="card table-wrap">
          <h3 style={{ marginTop: 0 }}>Purchase Orders</h3>
          <table className="table">
            <thead><tr><th>Number</th><th>Order Date</th><th>Total</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>
              {pos.length === 0 ? <tr><td colSpan={5} style={{ color: "var(--muted)" }}>No purchase orders.</td></tr> : pos.map((o) => (
                <tr key={o.id}>
                  <td><strong>{o.number}</strong></td><td>{o.order_date}</td><td>{formatMoney(o.total_amount, o.currency)}</td>
                  <td><StatusBadge status={o.status} /></td>
                  <td>{o.status === "draft" && <button className="btn btn-sm btn-primary" onClick={async () => { await apiFetch(`/api/v1/procurement/orders/${o.id}/approve`, { method: "POST" }); void load(); }}>Approve</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </AppShell>
  );
}
