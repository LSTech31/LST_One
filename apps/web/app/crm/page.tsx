"use client";

import React, { useEffect, useState } from "react";
import { AppShell, StatusBadge } from "@/components/AppShell";
import { apiFetch, formatMoney } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { isValidEmail } from "@/lib/validation";

interface Lead { id: string; name: string; company: string | null; email: string | null; status: string; }
interface Opportunity { id: string; title: string; stage: string; expected_value: string; currency: string; probability: number; }
interface Quotation { id: string; number: string; total_amount: string; currency: string; status: string; }

export default function CrmPage() {
  const { user } = useAuth();
  const [leads, setLeads] = useState<Lead[]>([]);
  const [opps, setOpps] = useState<Opportunity[]>([]);
  const [quotes, setQuotes] = useState<Quotation[]>([]);
  const [form, setForm] = useState({ name: "", company: "", email: "" });

  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    const [l, o, q] = await Promise.all([
      apiFetch<Lead[]>("/api/v1/crm/leads"),
      apiFetch<Opportunity[]>("/api/v1/crm/opportunities"),
      apiFetch<Quotation[]>("/api/v1/crm/quotations"),
    ]);
    setLeads(l);
    setOpps(o);
    setQuotes(q);
  };

  useEffect(() => {
    if (user) void load();
  }, [user]);

  return (
    <AppShell title="CRM & Sales" subtitle="Leads, opportunities pipeline, quotations convertible to Projects, and support tickets">
      {error && <div className="alert alert-error">{error}</div>}
      <div className="grid" style={{ gap: "1.25rem" }}>
        <form className="card grid grid-4" noValidate onSubmit={async (e) => {
          e.preventDefault();
          setError(null);
          if (!form.name.trim()) {
            setError("Lead name is required.");
            return;
          }
          if (form.email.trim() && !isValidEmail(form.email)) {
            setError("Enter a valid lead email address.");
            return;
          }
          try {
            await apiFetch("/api/v1/crm/leads", {
              method: "POST",
              body: JSON.stringify({ ...form, email: form.email.trim() || null }),
            });
            setForm({ name: "", company: "", email: "" });
            void load();
          } catch (err) {
            setError((err as Error).message);
          }
        }}>
          <div><label className="label">Lead Name</label><input className="input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
          <div><label className="label">Company</label><input className="input" value={form.company} onChange={(e) => setForm({ ...form, company: e.target.value })} /></div>
          <div><label className="label">Email</label><input className="input" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
          <div style={{ display: "flex", alignItems: "flex-end" }}><button className="btn btn-primary" type="submit" style={{ width: "100%" }}>Add Lead</button></div>
        </form>

        <div className="card table-wrap">
          <h3 style={{ marginTop: 0 }}>Leads</h3>
          <table className="table">
            <thead><tr><th>Name</th><th>Company</th><th>Email</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>
              {leads.length === 0 ? <tr><td colSpan={5} style={{ color: "var(--muted)" }}>No leads yet.</td></tr> : leads.map((l) => (
                <tr key={l.id}>
                  <td><strong>{l.name}</strong></td><td>{l.company || "-"}</td><td>{l.email || "-"}</td><td><StatusBadge status={l.status} /></td>
                  <td>{l.status === "new" && <button className="btn btn-sm btn-accent" onClick={async () => { await apiFetch(`/api/v1/crm/leads/${l.id}/convert`, { method: "POST" }); void load(); }}>Convert to Customer</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="grid grid-2">
          <div className="card table-wrap">
            <h3 style={{ marginTop: 0 }}>Opportunities ({opps.length})</h3>
            <table className="table">
              <thead><tr><th>Title</th><th>Stage</th><th>Value</th></tr></thead>
              <tbody>
                {opps.map((o) => <tr key={o.id}><td>{o.title}</td><td><StatusBadge status={o.stage} /></td><td>{formatMoney(o.expected_value, o.currency)}</td></tr>)}
              </tbody>
            </table>
          </div>
          <div className="card table-wrap">
            <h3 style={{ marginTop: 0 }}>Quotations ({quotes.length})</h3>
            <table className="table">
              <thead><tr><th>Number</th><th>Total</th><th>Status</th><th>Action</th></tr></thead>
              <tbody>
                {quotes.map((q) => (
                  <tr key={q.id}>
                    <td>{q.number}</td><td>{formatMoney(q.total_amount, q.currency)}</td><td><StatusBadge status={q.status} /></td>
                    <td>{q.status === "draft" && <button className="btn btn-sm btn-primary" onClick={async () => { await apiFetch(`/api/v1/crm/quotations/${q.id}/accept`, { method: "POST" }); void load(); }}>Accept</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
