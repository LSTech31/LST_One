"use client";

import React, { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth";

interface AuditEntry { id: string; action: string; resource_type: string; created_at: string; }

export default function SettingsPage() {
  const { user, branding, refreshBranding } = useAuth();
  const [form, setForm] = useState({
    app_name: branding.app_name,
    company_name: branding.company_name,
    primary_color: branding.primary_color,
    accent_color: branding.accent_color,
    login_headline: branding.login_headline,
    footer_text: branding.footer_text,
  });
  const [saved, setSaved] = useState(false);
  const [audits, setAudits] = useState<AuditEntry[]>([]);
  const [cpStatus, setCpStatus] = useState<{ deployment_mode: string; control_plane_configured: boolean; tenancy_strategy: string } | null>(null);

  useEffect(() => {
    setForm({
      app_name: branding.app_name,
      company_name: branding.company_name,
      primary_color: branding.primary_color,
      accent_color: branding.accent_color,
      login_headline: branding.login_headline,
      footer_text: branding.footer_text,
    });
  }, [branding]);

  useEffect(() => {
    if (!user) return;
    apiFetch<AuditEntry[]>("/api/v1/audit-logs?limit=20").then(setAudits).catch(() => {});
    apiFetch<typeof cpStatus>("/api/v1/control-plane/status").then(setCpStatus).catch(() => {});
  }, [user]);

  return (
    <AppShell title="Settings & White-Label" subtitle="Tenant branding configuration, deployment mode, and security audit trail">
      <div className="grid" style={{ gap: "1.25rem" }}>
        {saved && <div className="alert alert-success">Branding configuration saved.</div>}
        <form className="card grid grid-2" onSubmit={async (e) => {
          e.preventDefault();
          await apiFetch("/api/v1/branding", { method: "PATCH", body: JSON.stringify(form) });
          await refreshBranding();
          setSaved(true);
        }}>
          <div><label className="label">Application Name</label><input className="input" value={form.app_name} onChange={(e) => setForm({ ...form, app_name: e.target.value })} /></div>
          <div><label className="label">Company Name</label><input className="input" value={form.company_name} onChange={(e) => setForm({ ...form, company_name: e.target.value })} /></div>
          <div><label className="label">Primary Brand Color</label><input className="input" type="color" value={form.primary_color} onChange={(e) => setForm({ ...form, primary_color: e.target.value })} /></div>
          <div><label className="label">Accent Color</label><input className="input" type="color" value={form.accent_color} onChange={(e) => setForm({ ...form, accent_color: e.target.value })} /></div>
          <div><label className="label">Login Headline</label><input className="input" value={form.login_headline} onChange={(e) => setForm({ ...form, login_headline: e.target.value })} /></div>
          <div><label className="label">Footer Text</label><input className="input" value={form.footer_text} onChange={(e) => setForm({ ...form, footer_text: e.target.value })} /></div>
          <div><button className="btn btn-primary" type="submit">Save White-Label Branding</button></div>
        </form>

        {cpStatus && (
          <div className="card grid grid-3">
            <div><span className="label">Deployment Mode</span><strong>{cpStatus.deployment_mode}</strong></div>
            <div><span className="label">Tenancy Strategy</span><strong>{cpStatus.tenancy_strategy}</strong></div>
            <div><span className="label">Control Plane DB</span><strong>{cpStatus.control_plane_configured ? "Configured" : "Standalone Self-Hosted"}</strong></div>
          </div>
        )}

        <div className="card table-wrap">
          <h3 style={{ marginTop: 0 }}>Recent Audit Logs</h3>
          <table className="table">
            <thead><tr><th>Action</th><th>Resource</th><th>Timestamp (UTC)</th></tr></thead>
            <tbody>
              {audits.length === 0 ? <tr><td colSpan={3} style={{ color: "var(--muted)" }}>No audit events visible.</td></tr> : audits.map((a) => (
                <tr key={a.id}><td><strong>{a.action}</strong></td><td>{a.resource_type}</td><td>{a.created_at}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </AppShell>
  );
}
