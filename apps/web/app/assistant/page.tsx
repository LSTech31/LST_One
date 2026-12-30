"use client";

import React, { useEffect, useRef, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth";

interface BotBlock {
  type: "kpis" | "table" | "list";
  title?: string;
  items?: { label: string; value: string }[] | string[];
  columns?: string[];
  rows?: string[][];
}

interface ChatMsg {
  id: string;
  role: "user" | "assistant";
  content: string;
  scope?: string;
  payload?: {
    kind?: "answer" | "refused";
    scope_label?: string;
    denied_domains?: string[];
    missing_permissions?: string[];
    allowed_divisions?: string[];
    blocks?: BotBlock[];
  };
  created_at?: string;
}

interface BotContext {
  organization_name: string;
  user_name: string;
  scope: string;
  scope_label: string;
  allowed_divisions: string[];
  model_name: string;
  is_enabled: boolean;
}

const SUGGESTIONS = [
  "Ringkasan apa saja yang bisa saya tanyakan?",
  "Cek stok inventaris barang",
  "Tampilkan data karyawan dan cuti",
  "Ringkasan faktur dan piutang",
  "Status tiket kanban saya",
  "Daftar purchase order terbaru",
];

export default function AssistantPage() {
  const { user, hasPermission } = useAuth();
  const canConfigure = hasPermission("chatbot.configure");

  const [tab, setTab] = useState<"chat" | "settings">("chat");
  const [ctx, setCtx] = useState<BotContext | null>(null);
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const [cfg, setCfg] = useState({
    provider_name: "builtin",
    base_url: "",
    model_name: "lst-erp-assistant",
    api_key: "",
    system_prompt: "",
    is_enabled: true,
    has_api_key: false,
  });

  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!user) return;
    apiFetch<BotContext>("/api/v1/chatbot/context").then(setCtx).catch(() => {});
    apiFetch<ChatMsg[]>("/api/v1/chatbot/history").then(setMessages).catch(() => {});
    if (canConfigure) {
      apiFetch<typeof cfg>("/api/v1/chatbot/config")
        .then((c) => setCfg({ ...c, base_url: c.base_url ?? "", system_prompt: c.system_prompt ?? "", api_key: "" }))
        .catch(() => {});
    }
  }, [user, canConfigure]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  const sendQuery = async (text: string) => {
    const q = text.trim();
    if (!q || sending) return;
    setErr(null);
    setInput("");
    const optimistic: ChatMsg = { id: `tmp-${Date.now()}`, role: "user", content: q };
    setMessages((prev) => [...prev, optimistic]);
    setSending(true);
    try {
      const reply = await apiFetch<ChatMsg>("/api/v1/chatbot/ask", {
        method: "POST",
        body: JSON.stringify({ message: q }),
      });
      setMessages((prev) => [...prev, reply]);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setSending(false);
    }
  };

  return (
    <AppShell
      title="Asisten AI ERP"
      subtitle="Asisten interaktif sadar cakupan (HQ vs Cabang) dan terfilter ketat oleh hak akses divisi Anda"
      actions={
        <div style={{ display: "flex", gap: 6 }}>
          <button type="button" className={`btn btn-sm ${tab === "chat" ? "btn-primary" : ""}`} onClick={() => setTab("chat")}>Chat</button>
          {canConfigure && (
            <button type="button" className={`btn btn-sm ${tab === "settings" ? "btn-primary" : ""}`} onClick={() => setTab("settings")}>Pengaturan Model</button>
          )}
        </div>
      }
    >
      <div className="grid" style={{ gap: "1rem" }}>
        {msg && <div className="alert alert-success">{msg}</div>}
        {err && <div className="alert alert-error">{err}</div>}

        {/* Context & Scope Banner */}
        {ctx && (
          <div className="card" style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "0.75rem", background: "linear-gradient(135deg, rgba(6,19,32,0.96), rgba(15,31,44,0.96))", color: "#f1f5f9", border: "1px solid rgba(34,211,238,0.28)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <div style={{ width: 42, height: 42, borderRadius: 12, background: "rgba(0,171,201,0.22)", border: "1px solid rgba(34,211,238,0.45)", display: "flex", alignItems: "center", justifyContent: "center", color: "#67e8f9" }}>
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 8V4H8"/><rect width="16" height="12" x="4" y="8" rx="2"/><path d="M2 14h2M20 14h2M15 13v2M9 13v2"/></svg>
              </div>
              <div>
                <div style={{ fontWeight: 700, fontSize: "0.95rem" }}>
                  {ctx.organization_name} | {ctx.scope_label}
                </div>
                <div style={{ fontSize: "0.76rem", color: "#94a3b8" }}>
                  Penanya: {ctx.user_name} · Model: {ctx.model_name}
                </div>
              </div>
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
              <span style={{ fontSize: "0.72rem", padding: "3px 9px", borderRadius: 999, background: ctx.scope === "workspace" ? "#00abc9" : "#d97706", color: "#061320", fontWeight: 700 }}>
                {ctx.scope === "workspace" ? "Scope: HQ (Workspace)" : "Scope: Cabang"}
              </span>
              {ctx.allowed_divisions.slice(0, 4).map((d) => (
                <span key={d} style={{ fontSize: "0.7rem", padding: "3px 8px", borderRadius: 999, background: "rgba(255,255,255,0.1)", color: "#e2e8f0" }}>
                  {d}
                </span>
              ))}
            </div>
          </div>
        )}

        {tab === "chat" && (
          <div className="card grid" style={{ gap: "0.9rem" }}>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, justifyContent: "space-between", alignItems: "center" }}>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {SUGGESTIONS.map((s) => (
                  <button key={s} type="button" className="btn btn-sm" onClick={() => void sendQuery(s)}>
                    {s}
                  </button>
                ))}
              </div>
              {messages.length > 0 && (
                <button type="button" className="btn btn-sm" onClick={async () => {
                  await apiFetch("/api/v1/chatbot/history", { method: "DELETE" });
                  setMessages([]);
                }}>
                  Bersihkan
                </button>
              )}
            </div>

            <div style={{ minHeight: 340, maxHeight: 520, overflowY: "auto", display: "flex", flexDirection: "column", gap: "0.85rem", padding: "0.5rem 0.25rem" }}>
              {messages.length === 0 ? (
                <div style={{ textAlign: "center", padding: "3rem 1rem", color: "var(--text-muted)" }}>
                  Tanyakan data sesuai hak akses divisi Anda. Jika Anda menanyakan data di luar izin, sistem akan menolaknya otomatis.
                </div>
              ) : messages.map((m) => {
                const isUser = m.role === "user";
                const isRefused = m.payload?.kind === "refused";
                return (
                  <div key={m.id} style={{ display: "flex", justifyContent: isUser ? "flex-end" : "flex-start" }}>
                    <div
                      className="lst-animate-in"
                      style={{
                        maxWidth: isUser ? "75%" : "92%",
                        padding: "0.85rem 1rem",
                        borderRadius: 14,
                        background: isUser ? "#007b91" : isRefused ? "#fef2f2" : "var(--bg-muted, #f1f5f9)",
                        color: isUser ? "#ffffff" : isRefused ? "#991b1b" : "var(--text-primary)",
                        border: isRefused ? "1px solid #fecaca" : "1px solid var(--border-subtle)",
                      }}
                    >
                      {isRefused && (
                        <div style={{ fontSize: "0.72rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 4 }}>
                          Akses Ditolak oleh Permission Firewall
                        </div>
                      )}
                      <div style={{ fontSize: "0.88rem", lineHeight: 1.55 }}>{m.content}</div>

                      {m.payload?.blocks && m.payload.blocks.length > 0 && (
                        <div className="grid" style={{ gap: "0.75rem", marginTop: "0.8rem" }}>
                          {m.payload.blocks.map((b, idx) => {
                            if (b.type === "kpis" && Array.isArray(b.items)) {
                              return (
                                <div key={idx} className="grid grid-3">
                                  {(b.items as { label: string; value: string }[]).map((k) => (
                                    <div key={k.label} className="card" style={{ padding: "0.7rem" }}>
                                      <div style={{ fontSize: "0.72rem", color: "var(--text-muted)" }}>{k.label}</div>
                                      <div style={{ fontSize: "1.1rem", fontWeight: 700 }}>{k.value}</div>
                                    </div>
                                  ))}
                                </div>
                              );
                            }
                            if (b.type === "table" && b.columns && b.rows) {
                              return (
                                <div key={idx} className="card table-wrap" style={{ padding: "0.7rem" }}>
                                  {b.title && <div style={{ fontWeight: 700, fontSize: "0.84rem", marginBottom: 6 }}>{b.title}</div>}
                                  <table className="table">
                                    <thead><tr>{b.columns.map((c) => <th key={c}>{c}</th>)}</tr></thead>
                                    <tbody>
                                      {b.rows.length === 0 ? (
                                        <tr><td colSpan={b.columns.length} style={{ color: "var(--text-muted)" }}>Tidak ada data.</td></tr>
                                      ) : b.rows.map((r, ri) => (
                                        <tr key={ri}>{r.map((cell, ci) => <td key={ci}>{cell}</td>)}</tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              );
                            }
                            if (b.type === "list" && Array.isArray(b.items)) {
                              return (
                                <div key={idx} className="card" style={{ padding: "0.75rem" }}>
                                  {b.title && <div style={{ fontWeight: 700, fontSize: "0.84rem", marginBottom: 6 }}>{b.title}</div>}
                                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                                    {(b.items as string[]).map((it) => (
                                      <span key={it} className="badge badge-blue">{it}</span>
                                    ))}
                                  </div>
                                </div>
                              );
                            }
                            return null;
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
              {sending && <div style={{ fontSize: "0.82rem", color: "var(--text-muted)" }}>Menganalisa izin dan mengambil data workspace...</div>}
              <div ref={endRef} />
            </div>

            <form
              style={{ display: "flex", gap: 8 }}
              onSubmit={(e) => {
                e.preventDefault();
                void sendQuery(input);
              }}
            >
              <input
                className="input"
                placeholder="Tanya sesuatu (contoh: Cek stok menipis, atau Daftar karyawan)..."
                value={input}
                onChange={(e) => setInput(e.target.value)}
              />
              <button className="btn btn-primary" type="submit" disabled={sending}>
                Kirim
              </button>
            </form>
          </div>
        )}

        {tab === "settings" && canConfigure && (
          <form
            className="card grid"
            style={{ gap: "0.9rem", maxWidth: 680 }}
            onSubmit={async (e) => {
              e.preventDefault();
              setErr(null); setMsg(null);
              try {
                const updated = await apiFetch<typeof cfg>("/api/v1/chatbot/config", {
                  method: "PUT",
                  body: JSON.stringify({
                    provider_name: cfg.provider_name,
                    base_url: cfg.base_url || null,
                    model_name: cfg.model_name,
                    api_key: cfg.api_key || null,
                    system_prompt: cfg.system_prompt || null,
                    is_enabled: cfg.is_enabled,
                  }),
                });
                setCfg({ ...updated, base_url: updated.base_url ?? "", system_prompt: updated.system_prompt ?? "", api_key: "" });
                setMsg("Pengaturan model AI berhasil disimpan.");
              } catch (e2) { setErr((e2 as Error).message); }
            }}
          >
            <h3 style={{ margin: 0 }}>Pengaturan Model AI (1 Endpoint OpenAI-Compatible)</h3>
            <p style={{ margin: 0, fontSize: "0.84rem", color: "var(--text-muted)" }}>
              Kosongkan Base URL &amp; API Key untuk memakai mesin query ERP internal bawaan yang aman &amp; cepat. Atau isi endpoint kompatibel OpenAI (Ollama, vLLM, OpenAI, LiteLLM, Gemini).
            </p>
            <div className="grid grid-2">
              <div><label className="label">Nama Provider</label><input className="input" value={cfg.provider_name} onChange={(e) => setCfg({ ...cfg, provider_name: e.target.value })} /></div>
              <div><label className="label">Nama Model</label><input className="input" value={cfg.model_name} onChange={(e) => setCfg({ ...cfg, model_name: e.target.value })} placeholder="lst-erp-assistant / gpt-4o-mini" /></div>
            </div>
            <div><label className="label">Base URL Endpoint (opsional)</label><input className="input" value={cfg.base_url} onChange={(e) => setCfg({ ...cfg, base_url: e.target.value })} placeholder="https://api.openai.com/v1" /></div>
            <div><label className="label">API Key {cfg.has_api_key ? "(tersimpan - isi untuk mengganti)" : "(opsional)"}</label><input className="input" type="password" value={cfg.api_key} onChange={(e) => setCfg({ ...cfg, api_key: e.target.value })} placeholder="sk-..." /></div>
            <div><label className="label">System Prompt Khusus (opsional)</label><textarea className="textarea" rows={3} value={cfg.system_prompt} onChange={(e) => setCfg({ ...cfg, system_prompt: e.target.value })} /></div>
            <div>
              <button type="submit" className="btn btn-primary">Simpan Pengaturan Model</button>
            </div>
          </form>
        )}
      </div>
    </AppShell>
  );
}
