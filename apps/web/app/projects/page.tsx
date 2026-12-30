"use client";

import React, { useEffect, useMemo, useState } from "react";
import { AppShell, StatusBadge } from "@/components/AppShell";
import { apiFetch, formatMoney } from "@/lib/api";
import { useAuth } from "@/lib/auth";

interface Project { id: string; code: string; name: string; customer_id: string | null; status: string; budget_amount: string; currency: string; }
interface Customer { id: string; code: string; name: string; }
interface Timesheet { id: string; project_id: string; work_date: string; duration_minutes: number; hourly_rate: string; approval_status: string; }

export default function ProjectsPage() {
  const { user, organization } = useAuth();
  const [projects, setProjects] = useState<Project[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [timesheets, setTimesheets] = useState<Timesheet[]>([]);
  const [showProjectModal, setShowProjectModal] = useState(false);
  const [showTsModal, setShowTsModal] = useState(false);
  const [form, setForm] = useState({ code: "", name: "", customer_id: "", budget_amount: "5000000" });
  const [tsForm, setTsForm] = useState({ project_id: "", work_date: "2026-12-30", duration_minutes: 60, hourly_rate: "75000" });
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const load = async () => {
    try {
      const [p, c, t] = await Promise.all([
        apiFetch<Project[]>("/api/v1/projects"),
        apiFetch<Customer[]>("/api/v1/customers").catch(() => []),
        apiFetch<Timesheet[]>("/api/v1/timesheets"),
      ]);
      setProjects(p);
      setCustomers(c);
      setTimesheets(t);
      if (p.length > 0 && !tsForm.project_id) setTsForm((prev) => ({ ...prev, project_id: p[0].id }));
    } catch (e) { setError((e as Error).message); }
  };

  useEffect(() => {
    if (user) void load();
  }, [user]);

  const customerMap = useMemo(() => Object.fromEntries(customers.map((c) => [c.id, c.name])), [customers]);
  const projectMap = useMemo(() => Object.fromEntries(projects.map((p) => [p.id, `${p.code} - ${p.name}`])), [projects]);

  return (
    <AppShell
      title="Proyek & Timesheet"
      subtitle="Proyek terhubung ke Pelanggan, jam kerja tim, dan perhitungan profitabilitas"
      actions={
        <>
          <button type="button" className="btn btn-sm" onClick={() => setShowTsModal(true)}>+ Log Timesheet</button>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setShowProjectModal(true)}>+ Proyek Baru</button>
        </>
      }
    >
      <div className="grid" style={{ gap: "1.1rem" }}>
        {msg && <div className="alert alert-success">{msg}</div>}
        {error && <div className="alert alert-error">{error}</div>}

        <div className="card table-wrap">
          <h3 style={{ marginTop: 0 }}>Daftar Proyek ({projects.length})</h3>
          <table className="table">
            <thead><tr><th>Kode</th><th>Nama Proyek</th><th>Pelanggan</th><th>Anggaran</th><th>Status</th></tr></thead>
            <tbody>
              {projects.length === 0 ? <tr><td colSpan={5} style={{ color: "var(--text-muted)" }}>Belum ada proyek.</td></tr> : projects.map((p) => (
                <tr key={p.id}>
                  <td><strong>{p.code}</strong></td>
                  <td>{p.name}</td>
                  <td>{p.customer_id ? customerMap[p.customer_id] ?? "-" : "-"}</td>
                  <td>{formatMoney(p.budget_amount, p.currency)}</td>
                  <td><StatusBadge status={p.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="card table-wrap">
          <h3 style={{ marginTop: 0 }}>Timesheet ({timesheets.length})</h3>
          <table className="table">
            <thead><tr><th>Proyek</th><th>Tanggal</th><th>Durasi</th><th>Tarif/Jam</th><th>Status</th><th>Aksi</th></tr></thead>
            <tbody>
              {timesheets.length === 0 ? <tr><td colSpan={6} style={{ color: "var(--text-muted)" }}>Belum ada timesheet.</td></tr> : timesheets.map((t) => (
                <tr key={t.id}>
                  <td>{projectMap[t.project_id] ?? t.project_id}</td>
                  <td>{t.work_date}</td>
                  <td>{t.duration_minutes}m</td>
                  <td>{formatMoney(t.hourly_rate, organization?.base_currency ?? "IDR")}</td>
                  <td><StatusBadge status={t.approval_status} /></td>
                  <td>{t.approval_status === "submitted" && <button className="btn btn-sm btn-primary" onClick={async () => { await apiFetch(`/api/v1/timesheets/${t.id}/approve`, { method: "POST" }); setMsg("Timesheet disetujui."); void load(); }}>Approve</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {showProjectModal && (
        <div role="dialog" aria-modal="true" style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,0.55)", display: "flex", alignItems: "center", justifyContent: "center", padding: "1rem", zIndex: 100 }}>
          <form className="card grid" style={{ width: "100%", maxWidth: 460, gap: "0.9rem" }} onSubmit={async (e) => {
            e.preventDefault();
            try {
              await apiFetch("/api/v1/projects", {
                method: "POST",
                body: JSON.stringify({ ...form, customer_id: form.customer_id || null, currency: organization?.base_currency ?? "IDR" }),
              });
              setForm({ code: "", name: "", customer_id: "", budget_amount: "5000000" });
              setShowProjectModal(false);
              setMsg("Proyek baru berhasil dibuat.");
              void load();
            } catch (e2) { setError((e2 as Error).message); }
          }}>
            <h3 style={{ margin: 0 }}>Tambah Proyek Baru</h3>
            <div className="grid grid-2">
              <div><label className="label">Kode</label><input className="input" required placeholder="PRJ-01" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} /></div>
              <div><label className="label">Anggaran</label><input className="input" type="number" min={0} step="0.01" value={form.budget_amount} onChange={(e) => setForm({ ...form, budget_amount: e.target.value })} /></div>
            </div>
            <div><label className="label">Nama Proyek</label><input className="input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
            <div>
              <label className="label">Pelanggan (Opsional)</label>
              <select className="select" value={form.customer_id} onChange={(e) => setForm({ ...form, customer_id: e.target.value })}>
                <option value="">-- Internal / Tanpa Pelanggan --</option>
                {customers.map((c) => <option key={c.id} value={c.id}>{c.code} - {c.name}</option>)}
              </select>
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" className="btn" onClick={() => setShowProjectModal(false)}>Batal</button>
              <button type="submit" className="btn btn-primary">Simpan Proyek</button>
            </div>
          </form>
        </div>
      )}

      {showTsModal && (
        <div role="dialog" aria-modal="true" style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,0.55)", display: "flex", alignItems: "center", justifyContent: "center", padding: "1rem", zIndex: 100 }}>
          <form className="card grid" style={{ width: "100%", maxWidth: 420, gap: "0.9rem" }} onSubmit={async (e) => {
            e.preventDefault();
            try {
              await apiFetch("/api/v1/timesheets", { method: "POST", body: JSON.stringify(tsForm) });
              setShowTsModal(false);
              setMsg("Timesheet berhasil dicatat.");
              void load();
            } catch (e2) { setError((e2 as Error).message); }
          }}>
            <h3 style={{ margin: 0 }}>Log Timesheet</h3>
            <div>
              <label className="label">Proyek</label>
              <select className="select" required value={tsForm.project_id} onChange={(e) => setTsForm({ ...tsForm, project_id: e.target.value })}>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.code} - {p.name}</option>)}
              </select>
            </div>
            <div className="grid grid-2">
              <div><label className="label">Tanggal</label><input className="input" type="date" value={tsForm.work_date} onChange={(e) => setTsForm({ ...tsForm, work_date: e.target.value })} /></div>
              <div><label className="label">Durasi (menit)</label><input className="input" type="number" min={1} max={1440} value={tsForm.duration_minutes} onChange={(e) => setTsForm({ ...tsForm, duration_minutes: Number(e.target.value) })} /></div>
            </div>
            <div><label className="label">Tarif per Jam</label><input className="input" type="number" min={0} value={tsForm.hourly_rate} onChange={(e) => setTsForm({ ...tsForm, hourly_rate: e.target.value })} /></div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" className="btn" onClick={() => setShowTsModal(false)}>Batal</button>
              <button type="submit" className="btn btn-primary">Simpan</button>
            </div>
          </form>
        </div>
      )}
    </AppShell>
  );
}
