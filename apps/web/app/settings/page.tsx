"use client";

import React, { useEffect, useState } from "react";
import { AppShell, StatusBadge } from "@/components/AppShell";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth";

interface AuditEntry { id: string; action: string; resource_type: string; created_at: string; }
interface WebhookEndpoint {
  id: string;
  name: string;
  provider: string;
  url: string;
  events: string[];
  is_active: boolean;
  has_secret: boolean;
}
interface WebhookDelivery {
  id: string;
  endpoint_id: string;
  provider: string;
  event_type: string;
  status: string;
  http_status: number | null;
  response_excerpt: string | null;
  created_at: string;
}

const PROVIDERS = [
  { value: "generic", label: "Generic JSON Webhook" },
  { value: "slack", label: "Slack Incoming Webhook" },
  { value: "discord", label: "Discord Webhook" },
  { value: "teams", label: "Microsoft Teams" },
  { value: "telegram", label: "Telegram Bot" },
  { value: "whatsapp", label: "WhatsApp Gateway" },
  { value: "email", label: "Email Relay Webhook" },
];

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

  const [webhooks, setWebhooks] = useState<WebhookEndpoint[]>([]);
  const [deliveries, setDeliveries] = useState<WebhookDelivery[]>([]);
  const [whForm, setWhForm] = useState({ name: "", provider: "slack", url: "", secret: "", events: "*" });
  const [whMsg, setWhMsg] = useState<string | null>(null);
  const [whErr, setWhErr] = useState<string | null>(null);
  const [notifForm, setNotifForm] = useState({ title: "", body: "", category: "info", dispatch_webhooks: true });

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

  const loadWebhooks = () => {
    apiFetch<WebhookEndpoint[]>("/api/v1/webhooks").then(setWebhooks).catch(() => {});
    apiFetch<WebhookDelivery[]>("/api/v1/webhooks/deliveries?limit=15").then(setDeliveries).catch(() => {});
  };

  useEffect(() => {
    if (!user) return;
    apiFetch<AuditEntry[]>("/api/v1/audit-logs?limit=20").then(setAudits).catch(() => {});
    apiFetch<typeof cpStatus>("/api/v1/control-plane/status").then(setCpStatus).catch(() => {});
    loadWebhooks();
  }, [user]);

  return (
    <AppShell title="Pengaturan, Branding & Webhook" subtitle="Konfigurasi white-label, notifikasi multi-vendor webhook, status deployment, dan audit log">
      <div className="grid" style={{ gap: "1.25rem" }}>
        {saved && <div className="alert alert-success">Konfigurasi branding berhasil disimpan.</div>}
        <form className="card grid grid-2" onSubmit={async (e) => {
          e.preventDefault();
          await apiFetch("/api/v1/branding", { method: "PATCH", body: JSON.stringify(form) });
          await refreshBranding();
          setSaved(true);
        }}>
          <div><label className="label">Nama Aplikasi</label><input className="input" value={form.app_name} onChange={(e) => setForm({ ...form, app_name: e.target.value })} /></div>
          <div><label className="label">Nama Perusahaan</label><input className="input" value={form.company_name} onChange={(e) => setForm({ ...form, company_name: e.target.value })} /></div>
          <div><label className="label">Warna Utama</label><input className="input" type="color" value={form.primary_color} onChange={(e) => setForm({ ...form, primary_color: e.target.value })} /></div>
          <div><label className="label">Warna Aksen</label><input className="input" type="color" value={form.accent_color} onChange={(e) => setForm({ ...form, accent_color: e.target.value })} /></div>
          <div><label className="label">Headline Login</label><input className="input" value={form.login_headline} onChange={(e) => setForm({ ...form, login_headline: e.target.value })} /></div>
          <div><label className="label">Teks Footer</label><input className="input" value={form.footer_text} onChange={(e) => setForm({ ...form, footer_text: e.target.value })} /></div>
          <div><button className="btn btn-primary" type="submit">Simpan White-Label Branding</button></div>
        </form>

        <section id="webhooks" className="card grid" style={{ gap: "1rem" }}>
          <div>
            <h3 style={{ margin: "0 0 0.25rem" }}>Notifikasi &amp; Multi-Vendor Webhook</h3>
            <p style={{ margin: 0, fontSize: "0.84rem", color: "var(--text-muted)" }}>
              Hubungkan event ERP ke Slack, Discord, Microsoft Teams, Telegram, WhatsApp, Email Relay, atau HTTP Generic (HMAC-SHA256 signed).
            </p>
          </div>
          {whMsg && <div className="alert alert-success">{whMsg}</div>}
          {whErr && <div className="alert alert-error">{whErr}</div>}

          <form className="grid grid-4" onSubmit={async (e) => {
            e.preventDefault();
            setWhErr(null);
            setWhMsg(null);
            try {
              const events = whForm.events.split(",").map((s) => s.trim()).filter(Boolean);
              await apiFetch("/api/v1/webhooks", {
                method: "POST",
                body: JSON.stringify({
                  name: whForm.name.trim(),
                  provider: whForm.provider,
                  url: whForm.url.trim(),
                  secret: whForm.secret.trim() || null,
                  events: events.length ? events : ["*"],
                }),
              });
              setWhForm({ name: "", provider: "slack", url: "", secret: "", events: "*" });
              setWhMsg("Webhook endpoint berhasil ditambahkan.");
              loadWebhooks();
            } catch (err) {
              setWhErr((err as Error).message);
            }
          }}>
            <div><label className="label">Nama Webhook</label><input className="input" required placeholder="Ops Slack" value={whForm.name} onChange={(e) => setWhForm({ ...whForm, name: e.target.value })} /></div>
            <div><label className="label">Vendor / Provider</label><select className="select" value={whForm.provider} onChange={(e) => setWhForm({ ...whForm, provider: e.target.value })}>{PROVIDERS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}</select></div>
            <div><label className="label">Endpoint URL</label><input className="input" type="url" required placeholder="https://hooks.slack.com/..." value={whForm.url} onChange={(e) => setWhForm({ ...whForm, url: e.target.value })} /></div>
            <div><label className="label">HMAC Secret (Opsional)</label><input className="input" placeholder="rahasia-signing" value={whForm.secret} onChange={(e) => setWhForm({ ...whForm, secret: e.target.value })} /></div>
            <div style={{ gridColumn: "1 / -1", display: "flex", gap: "0.75rem", flexWrap: "wrap", alignItems: "flex-end" }}>
              <div style={{ flex: "1 1 240px" }}><label className="label">Events (pisah koma, atau * untuk semua)</label><input className="input" value={whForm.events} onChange={(e) => setWhForm({ ...whForm, events: e.target.value })} /></div>
              <button className="btn btn-primary" type="submit">Tambah Webhook</button>
            </div>
          </form>

          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Nama</th><th>Vendor</th><th>URL</th><th>Status</th><th>Aksi</th></tr></thead>
              <tbody>
                {webhooks.length === 0 ? (
                  <tr><td colSpan={5} style={{ color: "var(--text-muted)" }}>Belum ada webhook terdaftar.</td></tr>
                ) : webhooks.map((ep) => (
                  <tr key={ep.id}>
                    <td><strong>{ep.name}</strong>{ep.has_secret ? " (HMAC)" : ""}</td>
                    <td><span className="badge badge-blue">{ep.provider}</span></td>
                    <td style={{ maxWidth: 260, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{ep.url}</td>
                    <td><StatusBadge status={ep.is_active ? "active" : "closed"} /></td>
                    <td style={{ display: "flex", gap: "0.35rem", flexWrap: "wrap" }}>
                      <button className="btn btn-sm" onClick={async () => {
                        setWhErr(null);
                        try {
                          const d = await apiFetch<WebhookDelivery>(`/api/v1/webhooks/${ep.id}/test`, { method: "POST" });
                          setWhMsg(`Test ping ${ep.name}: ${d.status} (HTTP ${d.http_status ?? "N/A"})`);
                          loadWebhooks();
                        } catch (err) { setWhErr((err as Error).message); }
                      }}>Test</button>
                      <button className="btn btn-sm" onClick={async () => { await apiFetch(`/api/v1/webhooks/${ep.id}/toggle`, { method: "PATCH" }); loadWebhooks(); }}>Toggle</button>
                      <button className="btn btn-sm btn-danger" onClick={async () => { await apiFetch(`/api/v1/webhooks/${ep.id}`, { method: "DELETE" }); loadWebhooks(); }}>Hapus</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <form className="grid grid-3" style={{ paddingTop: "0.75rem", borderTop: "1px solid var(--border-subtle)" }} onSubmit={async (e) => {
            e.preventDefault();
            setWhErr(null);
            try {
              const res = await apiFetch<{ notification_id: string; webhooks_dispatched: number }>("/api/v1/notifications/broadcast", {
                method: "POST",
                body: JSON.stringify(notifForm),
              });
              setNotifForm({ title: "", body: "", category: "info", dispatch_webhooks: true });
              setWhMsg(`Notifikasi terkirim (webhook terpicu: ${res.webhooks_dispatched}).`);
              loadWebhooks();
            } catch (err) {
              setWhErr((err as Error).message);
            }
          }}>
            <div><label className="label">Kirim Notifikasi (Judul)</label><input className="input" required placeholder="Pembayaran Diterima" value={notifForm.title} onChange={(e) => setNotifForm({ ...notifForm, title: e.target.value })} /></div>
            <div><label className="label">Pesan</label><input className="input" required placeholder="Invoice INV-001 telah lunas" value={notifForm.body} onChange={(e) => setNotifForm({ ...notifForm, body: e.target.value })} /></div>
            <div style={{ display: "flex", alignItems: "flex-end" }}><button className="btn btn-accent" type="submit" style={{ width: "100%" }}>Kirim Notifikasi &amp; Webhook</button></div>
          </form>

          {deliveries.length > 0 && (
            <div className="table-wrap">
              <h4 style={{ margin: "0.25rem 0 0.5rem" }}>Riwayat Pengiriman Webhook</h4>
              <table className="table">
                <thead><tr><th>Vendor</th><th>Event</th><th>Status</th><th>HTTP</th><th>Waktu (UTC)</th></tr></thead>
                <tbody>
                  {deliveries.map((d) => (
                    <tr key={d.id}>
                      <td>{d.provider}</td>
                      <td>{d.event_type}</td>
                      <td><StatusBadge status={d.status === "sent" ? "active" : "rejected"} /></td>
                      <td>{d.http_status ?? "-"}</td>
                      <td>{d.created_at}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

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
