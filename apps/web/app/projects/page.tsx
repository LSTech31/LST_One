"use client";

import React, { useEffect, useState } from "react";
import { AppShell, StatusBadge } from "@/components/AppShell";
import { apiFetch, formatMoney } from "@/lib/api";
import { useAuth } from "@/lib/auth";

interface Project {
  id: string;
  code: string;
  name: string;
  status: string;
  budget_amount: string;
  currency: string;
}

interface Timesheet {
  id: string;
  project_id: string;
  work_date: string;
  duration_minutes: number;
  hourly_rate: string;
  approval_status: string;
}

export default function ProjectsPage() {
  const { user, organization } = useAuth();
  const [projects, setProjects] = useState<Project[]>([]);
  const [timesheets, setTimesheets] = useState<Timesheet[]>([]);
  const [form, setForm] = useState({ code: "", name: "", budget_amount: "5000", currency: organization?.base_currency ?? "USD" });
  const [tsForm, setTsForm] = useState({ project_id: "", work_date: "2026-12-29", duration_minutes: 60, hourly_rate: "75" });
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    try {
      const [p, t] = await Promise.all([
        apiFetch<Project[]>("/api/v1/projects"),
        apiFetch<Timesheet[]>("/api/v1/timesheets"),
      ]);
      setProjects(p);
      setTimesheets(t);
      if (p.length > 0 && !tsForm.project_id) setTsForm((prev) => ({ ...prev, project_id: p[0].id }));
    } catch (e) {
      setError((e as Error).message);
    }
  };

  useEffect(() => {
    if (user) void load();
  }, [user]);

  return (
    <AppShell title="Projects & Timesheets" subtitle="Project delivery, task tracking, billable hours, and profitability">
      {error && <div className="alert alert-error">{error}</div>}
      <div className="grid" style={{ gap: "1.25rem" }}>
        <form className="card grid grid-4" onSubmit={async (e) => {
          e.preventDefault();
          await apiFetch("/api/v1/projects", { method: "POST", body: JSON.stringify(form) });
          setForm({ code: "", name: "", budget_amount: "5000", currency: organization?.base_currency ?? "USD" });
          void load();
        }}>
          <div><label className="label">Code</label><input className="input" required value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="PRJ-01" /></div>
          <div><label className="label">Project Name</label><input className="input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
          <div><label className="label">Budget</label><input className="input" type="number" step="0.01" value={form.budget_amount} onChange={(e) => setForm({ ...form, budget_amount: e.target.value })} /></div>
          <div style={{ display: "flex", alignItems: "flex-end" }}><button className="btn btn-primary" type="submit" style={{ width: "100%" }}>Create Project</button></div>
        </form>

        <div className="card table-wrap">
          <h3 style={{ marginTop: 0 }}>Projects</h3>
          <table className="table">
            <thead><tr><th>Code</th><th>Name</th><th>Budget</th><th>Status</th></tr></thead>
            <tbody>
              {projects.length === 0 ? <tr><td colSpan={4} style={{ color: "var(--muted)" }}>No projects yet.</td></tr> : projects.map((p) => (
                <tr key={p.id}>
                  <td><strong>{p.code}</strong></td>
                  <td>{p.name}</td>
                  <td>{formatMoney(p.budget_amount, p.currency)}</td>
                  <td><StatusBadge status={p.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <form className="card grid grid-4" onSubmit={async (e) => {
          e.preventDefault();
          await apiFetch("/api/v1/timesheets", { method: "POST", body: JSON.stringify(tsForm) });
          void load();
        }}>
          <div>
            <label className="label">Project</label>
            <select className="select" required value={tsForm.project_id} onChange={(e) => setTsForm({ ...tsForm, project_id: e.target.value })}>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.code} — {p.name}</option>)}
            </select>
          </div>
          <div><label className="label">Work Date</label><input className="input" type="date" value={tsForm.work_date} onChange={(e) => setTsForm({ ...tsForm, work_date: e.target.value })} /></div>
          <div><label className="label">Minutes</label><input className="input" type="number" min={1} max={1440} value={tsForm.duration_minutes} onChange={(e) => setTsForm({ ...tsForm, duration_minutes: Number(e.target.value) })} /></div>
          <div style={{ display: "flex", alignItems: "flex-end" }}><button className="btn btn-accent" type="submit" style={{ width: "100%" }}>Log Timesheet</button></div>
        </form>

        <div className="card table-wrap">
          <h3 style={{ marginTop: 0 }}>Timesheets</h3>
          <table className="table">
            <thead><tr><th>Date</th><th>Minutes</th><th>Rate</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>
              {timesheets.length === 0 ? <tr><td colSpan={5} style={{ color: "var(--muted)" }}>No timesheets logged.</td></tr> : timesheets.map((t) => (
                <tr key={t.id}>
                  <td>{t.work_date}</td>
                  <td>{t.duration_minutes}m</td>
                  <td>{formatMoney(t.hourly_rate)}</td>
                  <td><StatusBadge status={t.approval_status} /></td>
                  <td>{t.approval_status === "submitted" && <button className="btn btn-sm" onClick={async () => { await apiFetch(`/api/v1/timesheets/${t.id}/approve`, { method: "POST" }); void load(); }}>Approve</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </AppShell>
  );
}
