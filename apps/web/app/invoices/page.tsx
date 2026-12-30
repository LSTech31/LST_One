"use client";

import React, { useEffect, useMemo, useState } from "react";
import { AppShell, StatusBadge } from "@/components/AppShell";
import { apiFetch, formatMoney } from "@/lib/api";
import { useAuth } from "@/lib/auth";

interface Customer { id: string; code: string; name: string; }
interface Project { id: string; code: string; name: string; }
interface Invoice { id: string; customer_id: string; project_id: string | null; number: string; currency: string; issue_date: string; due_date: string; total_amount: string; paid_amount: string; status: string; }

export default function InvoicesPage() {
  const { user, organization } = useAuth();
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState({ customer_id: "", project_id: "", description: "Jasa implementasi", quantity: "1", unit_price: "1000000", tax_rate: "0.11" });
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const load = async () => {
    try {
      const [invs, custs, projs] = await Promise.all([
        apiFetch<Invoice[]>("/api/v1/invoices"),
        apiFetch<Customer[]>("/api/v1/customers").catch(() => []),
        apiFetch<Project[]>("/api/v1/projects").catch(() => []),
      ]);
      setInvoices(invs);
      setCustomers(custs);
      setProjects(projs);
      if (custs.length > 0 && !form.customer_id) setForm((prev) => ({ ...prev, customer_id: custs[0].id }));
    } catch (e) { setError((e as Error).message); }
  };

  useEffect(() => {
    if (user) void load();
  }, [user]);

  const customerMap = useMemo(() => Object.fromEntries(customers.map((c) => [c.id, c.name])), [customers]);
  const projectMap = useMemo(() => Object.fromEntries(projects.map((p) => [p.id, p.code])), [projects]);

  return (
    <AppShell
      title="Faktur & Piutang (Invoices & AR)"
      subtitle="Terhubung ke Pelanggan, Proyek, jurnal otomatis GL, dan notifikasi webhook multi-vendor"
      actions={<button type="button" className="btn btn-primary btn-sm" onClick={() => setShowModal(true)}>+ Buat Faktur</button>}
    >
      <div className="grid" style={{ gap: "1.1rem" }}>
        {msg && <div className="alert alert-success">{msg}</div>}
        {error && <div className="alert alert-error">{error}</div>}

        <div className="card table-wrap">
          <table className="table">
            <thead><tr><th>Nomor</th><th>Pelanggan</th><th>Proyek</th><th>Jatuh Tempo</th><th>Total</th><th>Terbayar</th><th>Status</th><th>Aksi</th></tr></thead>
            <tbody>
              {invoices.length === 0 ? <tr><td colSpan={8} style={{ color: "var(--text-muted)" }}>Belum ada faktur.</td></tr> : invoices.map((inv) => {
                const remaining = (Number.parseFloat(inv.total_amount) - Number.parseFloat(inv.paid_amount)).toFixed(2);
                return (
                  <tr key={inv.id}>
                    <td><strong>{inv.number}</strong></td>
                    <td>{customerMap[inv.customer_id] ?? "-"}</td>
                    <td>{inv.project_id ? projectMap[inv.project_id] ?? "-" : "-"}</td>
                    <td>{inv.due_date}</td>
                    <td>{formatMoney(inv.total_amount, inv.currency)}</td>
                    <td>{formatMoney(inv.paid_amount, inv.currency)}</td>
                    <td><StatusBadge status={inv.status} /></td>
                    <td style={{ display: "flex", gap: 6 }}>
                      {inv.status === "draft" && <button className="btn btn-sm btn-primary" onClick={async () => { await apiFetch(`/api/v1/invoices/${inv.id}/issue`, { method: "POST" }); setMsg(`Faktur ${inv.number} terbit & jurnal AR/webhook terpicu.`); void load(); }}>Issue</button>}
                      {(inv.status === "issued" || inv.status === "partially_paid") && (
                        <button className="btn btn-sm btn-accent" onClick={async () => {
                          await apiFetch(`/api/v1/invoices/${inv.id}/payments`, {
                            method: "POST",
                            body: JSON.stringify({ amount: remaining, payment_date: "2026-12-30", idempotency_key: `${inv.id}-full` }),
                          });
                          setMsg(`Pembayaran ${inv.number} tercatat & jurnal Kas/webhook terpicu.`);
                          void load();
                        }}>Tandai Lunas</button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {showModal && (
        <div role="dialog" aria-modal="true" style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,0.55)", display: "flex", alignItems: "center", justifyContent: "center", padding: "1rem", zIndex: 100 }}>
          <form className="card grid" style={{ width: "100%", maxWidth: 480, gap: "0.9rem" }} onSubmit={async (e) => {
            e.preventDefault();
            try {
              await apiFetch("/api/v1/invoices", {
                method: "POST",
                body: JSON.stringify({
                  customer_id: form.customer_id,
                  project_id: form.project_id || null,
                  currency: organization?.base_currency ?? "IDR",
                  issue_date: "2026-12-30",
                  due_date: "2027-01-29",
                  lines: [{ description: form.description, quantity: form.quantity, unit_price: form.unit_price, tax_rate: form.tax_rate }],
                }),
              });
              setShowModal(false);
              setMsg("Draft faktur berhasil dibuat.");
              void load();
            } catch (e2) { setError((e2 as Error).message); }
          }}>
            <h3 style={{ margin: 0 }}>Buat Draft Faktur</h3>
            <div>
              <label className="label">Pelanggan (Wajib)</label>
              <select className="select" required value={form.customer_id} onChange={(e) => setForm({ ...form, customer_id: e.target.value })}>
                <option value="">-- Pilih Pelanggan --</option>
                {customers.map((c) => <option key={c.id} value={c.id}>{c.code} - {c.name}</option>)}
              </select>
            </div>
            <div>
              <label className="label">Proyek Terkait (Opsional)</label>
              <select className="select" value={form.project_id} onChange={(e) => setForm({ ...form, project_id: e.target.value })}>
                <option value="">-- Tanpa Proyek --</option>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.code} - {p.name}</option>)}
              </select>
            </div>
            <div><label className="label">Deskripsi Item</label><input className="input" required value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
            <div className="grid grid-3">
              <div><label className="label">Qty</label><input className="input" type="number" min="1" step="any" required value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} /></div>
              <div><label className="label">Harga Satuan</label><input className="input" type="number" min="0" step="0.01" required value={form.unit_price} onChange={(e) => setForm({ ...form, unit_price: e.target.value })} /></div>
              <div><label className="label">Pajak (0.11=11%)</label><input className="input" type="number" min="0" max="1" step="0.01" value={form.tax_rate} onChange={(e) => setForm({ ...form, tax_rate: e.target.value })} /></div>
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" className="btn" onClick={() => setShowModal(false)}>Batal</button>
              <button type="submit" className="btn btn-primary">Simpan Draft</button>
            </div>
          </form>
        </div>
      )}
    </AppShell>
  );
}
