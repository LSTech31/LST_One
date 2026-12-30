"use client";

import React, { useEffect, useMemo, useState } from "react";
import { AppShell, StatusBadge } from "@/components/AppShell";
import { apiFetch, formatMoney } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { CURRENCY_OPTIONS, validatePositiveNumber } from "@/lib/validation";

interface Expense { id: string; project_id: string | null; category: string; description: string; amount: string; currency: string; expense_date: string; status: string; journal_entry_id: string | null; }
interface Project { id: string; code: string; name: string; }

export default function ExpensesPage() {
  const { user, organization } = useAuth();
  const [items, setItems] = useState<Expense[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState({ category: "Operasional", description: "", amount: "", currency: organization?.base_currency ?? "IDR", expense_date: "2026-12-30", project_id: "" });
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const load = async () => {
    try {
      const [e, p] = await Promise.all([
        apiFetch<Expense[]>("/api/v1/expenses"),
        apiFetch<Project[]>("/api/v1/projects").catch(() => []),
      ]);
      setItems(e);
      setProjects(p);
    } catch (err) { setError((err as Error).message); }
  };

  useEffect(() => {
    if (user) void load();
  }, [user]);

  const projectMap = useMemo(() => Object.fromEntries(projects.map((p) => [p.id, `${p.code} - ${p.name}`])), [projects]);

  return (
    <AppShell
      title="Pengeluaran (Expenses)"
      subtitle="Terhubung ke Proyek, jurnal double-entry GL, dan webhook otomatis saat disetujui/reimburse"
      actions={<button type="button" className="btn btn-primary btn-sm" onClick={() => setShowModal(true)}>+ Ajukan Pengeluaran</button>}
    >
      <div className="grid" style={{ gap: "1.1rem" }}>
        {msg && <div className="alert alert-success">{msg}</div>}
        {error && <div className="alert alert-error">{error}</div>}

        <div className="card table-wrap">
          <table className="table">
            <thead><tr><th>Tanggal</th><th>Kategori</th><th>Deskripsi</th><th>Proyek</th><th>Nominal</th><th>Status</th><th>Aksi</th></tr></thead>
            <tbody>
              {items.length === 0 ? <tr><td colSpan={7} style={{ color: "var(--text-muted)" }}>Belum ada pengeluaran diajukan.</td></tr> : items.map((x) => (
                <tr key={x.id}>
                  <td>{x.expense_date}</td>
                  <td>{x.category}</td>
                  <td>{x.description}</td>
                  <td>{x.project_id ? projectMap[x.project_id] ?? "-" : "-"}</td>
                  <td>{formatMoney(x.amount, x.currency)}</td>
                  <td><StatusBadge status={x.status} /></td>
                  <td style={{ display: "flex", gap: 6 }}>
                    {x.status === "submitted" && <button className="btn btn-sm btn-primary" onClick={async () => { await apiFetch(`/api/v1/expenses/${x.id}/approve`, { method: "POST" }); setMsg("Pengeluaran disetujui & jurnal GL/webhook terpicu."); void load(); }}>Approve</button>}
                    {x.status === "approved" && <button className="btn btn-sm btn-accent" onClick={async () => { await apiFetch(`/api/v1/expenses/${x.id}/reimburse`, { method: "POST" }); setMsg("Reimburse selesai & jurnal Kas terposting."); void load(); }}>Reimburse</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {showModal && (
        <div role="dialog" aria-modal="true" style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,0.55)", display: "flex", alignItems: "center", justifyContent: "center", padding: "1rem", zIndex: 100 }}>
          <form className="card grid" style={{ width: "100%", maxWidth: 460, gap: "0.9rem" }} noValidate onSubmit={async (e) => {
            e.preventDefault();
            setError(null);
            if (!form.category.trim() || !form.description.trim()) {
              setError("Kategori dan deskripsi wajib diisi.");
              return;
            }
            const amtErr = validatePositiveNumber(form.amount, "Nominal");
            if (amtErr) { setError(amtErr); return; }
            try {
              await apiFetch("/api/v1/expenses", {
                method: "POST",
                body: JSON.stringify({ ...form, project_id: form.project_id || null }),
              });
              setForm({ category: "Operasional", description: "", amount: "", currency: organization?.base_currency ?? "IDR", expense_date: "2026-12-30", project_id: "" });
              setShowModal(false);
              setMsg("Pengeluaran berhasil diajukan.");
              void load();
            } catch (err) { setError((err as Error).message); }
          }}>
            <h3 style={{ margin: 0 }}>Ajukan Pengeluaran</h3>
            <div className="grid grid-2">
              <div><label className="label">Kategori</label><input className="input" required value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} /></div>
              <div><label className="label">Tanggal</label><input className="input" type="date" required value={form.expense_date} onChange={(e) => setForm({ ...form, expense_date: e.target.value })} /></div>
            </div>
            <div><label className="label">Deskripsi</label><input className="input" required value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
            <div className="grid grid-2">
              <div><label className="label">Nominal</label><input className="input" type="number" step="0.01" min="0.01" required value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></div>
              <div><label className="label">Mata Uang</label><select className="select" value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })}>{CURRENCY_OPTIONS.map((c) => <option key={c.code} value={c.code}>{c.code}</option>)}</select></div>
            </div>
            <div>
              <label className="label">Proyek Terkait (Opsional)</label>
              <select className="select" value={form.project_id} onChange={(e) => setForm({ ...form, project_id: e.target.value })}>
                <option value="">-- Biaya Umum / Non-Proyek --</option>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.code} - {p.name}</option>)}
              </select>
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" className="btn" onClick={() => setShowModal(false)}>Batal</button>
              <button type="submit" className="btn btn-primary">Ajukan</button>
            </div>
          </form>
        </div>
      )}
    </AppShell>
  );
}
