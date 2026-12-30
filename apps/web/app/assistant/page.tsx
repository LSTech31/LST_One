"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { MarkdownText } from "@/components/MarkdownText";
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
    guardrail?: "topic_filter" | "token_budget_reached" | string;
    scope_label?: string;
    source?: string;
    tokens_used?: number;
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
  branch_id?: string | null;
  scope_label: string;
  allowed_divisions: string[];
  model_name: string;
  daily_token_limit: number;
  tokens_used_today: number;
  is_enabled: boolean;
}

interface BotConfig {
  provider_name: string;
  base_url: string;
  model_name: string;
  api_key: string;
  system_prompt: string;
  max_tokens_per_reply: number;
  daily_token_limit: number;
  tokens_used_today: number;
  is_enabled: boolean;
  has_api_key: boolean;
}

const MAX_INPUT = 600;

const SMART_PROMPTS = [
  { label: "Analisa Stok", query: "Analisa stok barang yang menipis atau habis beserta rekomendasinya" },
  { label: "Rasio Piutang", query: "Bagaimana kondisi rasio penagihan faktur dan piutang saat ini?" },
  { label: "Status Kanban", query: "Cek tiket kanban yang overdue atau menunggu review/QA" },
  { label: "Rekap PO", query: "Daftar purchase order terbaru dan mana yang siap GRN" },
  { label: "SDM & Cuti", query: "Tampilkan jumlah karyawan aktif dan pengajuan cuti pending" },
  { label: "Cakupan Akses", query: "Ringkasan data apa saja yang bisa saya analisa?" },
];

function formatTime(iso?: string): string {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

export default function AssistantPage() {
  const { user, hasPermission } = useAuth();
  const canConfigure = hasPermission("chatbot.configure");

  const [tab, setTab] = useState<"chat" | "settings">("chat");
  const [ctx, setCtx] = useState<BotContext | null>(null);
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [showInfo, setShowInfo] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [cfg, setCfg] = useState<BotConfig>({
    provider_name: "builtin",
    base_url: "",
    model_name: "lst-erp-assistant",
    api_key: "",
    system_prompt: "",
    max_tokens_per_reply: 450,
    daily_token_limit: 50000,
    tokens_used_today: 0,
    is_enabled: true,
    has_api_key: false,
  });

  const endRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const loadContext = () => {
    apiFetch<BotContext>("/api/v1/chatbot/context").then(setCtx).catch(() => {});
  };

  useEffect(() => {
    if (!user) return;
    loadContext();
    apiFetch<ChatMsg[]>("/api/v1/chatbot/history").then(setMessages).catch(() => {});
    if (canConfigure) {
      apiFetch<Partial<BotConfig>>("/api/v1/chatbot/config")
        .then((c) =>
          setCfg({
            provider_name: c.provider_name ?? "builtin",
            base_url: c.base_url ?? "",
            model_name: c.model_name ?? "lst-erp-assistant",
            api_key: "",
            system_prompt: c.system_prompt ?? "",
            max_tokens_per_reply: c.max_tokens_per_reply ?? 450,
            daily_token_limit: c.daily_token_limit ?? 50000,
            tokens_used_today: c.tokens_used_today ?? 0,
            is_enabled: c.is_enabled ?? true,
            has_api_key: Boolean(c.has_api_key),
          })
        )
        .catch(() => {});
    }
  }, [user, canConfigure]);

  useEffect(() => {
    if (messages.length > 0 || sending) {
      endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
    }
  }, [messages.length, sending]);

  const tokenStats = useMemo(() => {
    const used = ctx?.tokens_used_today ?? cfg.tokens_used_today ?? 0;
    const limit = Math.max(1, ctx?.daily_token_limit ?? cfg.daily_token_limit ?? 50000);
    const pct = Math.min(100, Math.round((used / limit) * 100));
    const color = pct >= 90 ? "#dc2626" : pct >= 70 ? "#d97706" : "#00abc9";
    return { used, limit, pct, color };
  }, [ctx, cfg.daily_token_limit, cfg.tokens_used_today]);

  const userInitials = useMemo(() => {
    const name = ctx?.user_name || user?.full_name || "U";
    return name
      .split(" ")
      .filter(Boolean)
      .slice(0, 2)
      .map((s) => s[0]?.toUpperCase() ?? "")
      .join("");
  }, [ctx?.user_name, user?.full_name]);

  const sendQuery = async (text: string) => {
    const q = text.trim();
    if (!q || sending || q.length > MAX_INPUT) return;
    setErr(null);
    setMsg(null);
    setInput("");
    const optimistic: ChatMsg = {
      id: `tmp-${Date.now()}`,
      role: "user",
      content: q,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimistic]);
    setSending(true);
    try {
      const reply = await apiFetch<ChatMsg>(
        "/api/v1/chatbot/ask",
        {
          method: "POST",
          body: JSON.stringify({ message: q }),
        },
        45000
      );
      setMessages((prev) => [...prev, reply]);
      if ((reply.payload?.tokens_used ?? 0) > 0) {
        setCtx((prev) =>
          prev
            ? { ...prev, tokens_used_today: prev.tokens_used_today + (reply.payload?.tokens_used ?? 0) }
            : prev
        );
      }
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setSending(false);
      textareaRef.current?.focus();
    }
  };

  const handleClear = async () => {
    if (clearing || messages.length === 0) return;
    setClearing(true);
    setErr(null);
    try {
      await apiFetch("/api/v1/chatbot/history", { method: "DELETE" });
      setMessages([]);
      setMsg("Riwayat percakapan dibersihkan.");
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setClearing(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void sendQuery(input);
    }
  };

  return (
    <AppShell
      title="Asisten AI ERP"
      subtitle="Analisa data perusahaan berbasis izin divisi dengan guardrail anti-boros token"
      actions={
        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <button
            type="button"
            className={`btn btn-sm ${tab === "chat" ? "btn-primary" : ""}`}
            onClick={() => setTab("chat")}
          >
            Workspace Chat
          </button>
          {canConfigure && (
            <button
              type="button"
              className={`btn btn-sm ${tab === "settings" ? "btn-primary" : ""}`}
              onClick={() => setTab("settings")}
            >
              Pengaturan Model &amp; Guardrail
            </button>
          )}
        </div>
      }
    >
      <div style={{ display: "grid", gap: "1rem", width: "100%" }}>
        {msg && <div className="alert alert-success">{msg}</div>}
        {err && <div className="alert alert-error">{err}</div>}

        {tab === "chat" && (
          <div style={{ display: "grid", gap: "1rem", width: "100%" }}>
            {/* Spacious Top Context Strip (replaces cramped left sidebar) */}
            <div
              className="card"
              style={{
                background: "linear-gradient(135deg, #061320 0%, #0f2537 100%)",
                color: "#f1f5f9",
                border: "1px solid rgba(34, 211, 238, 0.25)",
                padding: "0.95rem 1.25rem",
                display: "grid",
                gap: "0.85rem",
              }}
            >
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "1rem",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
                  <div
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: 11,
                      background: "rgba(0, 171, 201, 0.2)",
                      border: "1px solid rgba(34, 211, 238, 0.45)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      color: "#67e8f9",
                      flexShrink: 0,
                    }}
                  >
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M12 8V4H8" />
                      <rect width="16" height="12" x="4" y="8" rx="2" />
                      <path d="M2 14h2M20 14h2M15 13v2M9 13v2" />
                    </svg>
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
                      <span style={{ fontWeight: 700, fontSize: "0.96rem" }}>
                        {ctx?.organization_name ?? "Workspace"}
                      </span>
                      <span
                        style={{
                          fontSize: "0.69rem",
                          padding: "2px 9px",
                          borderRadius: 999,
                          background: ctx?.scope === "workspace" ? "#00abc9" : "#d97706",
                          color: "#061320",
                          fontWeight: 700,
                        }}
                      >
                        {ctx?.scope === "workspace" ? "HQ (Workspace)" : "Scope Cabang"}
                      </span>
                      <span
                        style={{
                          fontSize: "0.69rem",
                          padding: "2px 9px",
                          borderRadius: 999,
                          background: "rgba(255,255,255,0.1)",
                          color: "#cbd5e1",
                          fontWeight: 500,
                        }}
                      >
                        {ctx?.model_name ?? "lst-erp-assistant"}
                      </span>
                    </div>
                    <div style={{ fontSize: "0.75rem", color: "#94a3b8", marginTop: 2 }}>
                      {ctx?.scope_label ?? "Memuat cakupan..."} | Penanya: {ctx?.user_name ?? user?.full_name ?? "-"}
                    </div>
                  </div>
                </div>

                {/* Right compact budget + actions */}
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "1rem" }}>
                  <div style={{ minWidth: 190, display: "grid", gap: 4 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.72rem", color: "#cbd5e1" }}>
                      <span>Kuota Token Harian</span>
                      <span style={{ fontWeight: 700 }}>
                        {tokenStats.used.toLocaleString("id-ID")} / {tokenStats.limit.toLocaleString("id-ID")}
                      </span>
                    </div>
                    <div style={{ height: 6, borderRadius: 999, background: "rgba(255,255,255,0.14)", overflow: "hidden" }}>
                      <div
                        style={{
                          height: "100%",
                          width: `${tokenStats.pct}%`,
                          background: tokenStats.color,
                          borderRadius: 999,
                          transition: "width 0.3s ease",
                        }}
                      />
                    </div>
                  </div>

                  <div style={{ display: "flex", gap: 6 }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => setShowInfo((v) => !v)}
                      style={{
                        background: "rgba(255,255,255,0.08)",
                        color: "#e2e8f0",
                        border: "1px solid rgba(255,255,255,0.16)",
                      }}
                    >
                      {showInfo ? "Tutup Info Akses" : "Info Akses & Guardrail"}
                    </button>
                    {messages.length > 0 && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={clearing}
                        onClick={() => void handleClear()}
                        style={{
                          background: "rgba(239,68,68,0.15)",
                          color: "#fecaca",
                          border: "1px solid rgba(239,68,68,0.35)",
                        }}
                      >
                        {clearing ? "Membersihkan..." : "Bersihkan Chat"}
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {showInfo && (
                <div
                  style={{
                    paddingTop: "0.75rem",
                    borderTop: "1px solid rgba(255,255,255,0.1)",
                    display: "flex",
                    flexWrap: "wrap",
                    justifyContent: "space-between",
                    gap: "0.75rem",
                    fontSize: "0.76rem",
                  }}
                >
                  <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
                    <span style={{ color: "#94a3b8", fontWeight: 600 }}>Akses Divisi:</span>
                    {ctx && ctx.allowed_divisions.length > 0 ? (
                      ctx.allowed_divisions.map((d) => (
                        <span
                          key={d}
                          style={{
                            fontSize: "0.71rem",
                            padding: "2px 8px",
                            borderRadius: 6,
                            background: "rgba(0, 171, 201, 0.16)",
                            color: "#67e8f9",
                            border: "1px solid rgba(34, 211, 238, 0.25)",
                          }}
                        >
                          {d}
                        </span>
                      ))
                    ) : (
                      <span style={{ color: "#cbd5e1" }}>Akses dasar</span>
                    )}
                  </div>
                  <div style={{ color: "#94a3b8" }}>
                    Proteksi: Filter topik umum/jailbreak (0 tok) | Maks. {MAX_INPUT} karakter | Rate limit 15 req/menit
                  </div>
                </div>
              )}
            </div>

            {/* Full-Width Natural Flow Chat Area (NO inner scrollbar) */}
            <section
              className="card"
              style={{
                padding: 0,
                display: "flex",
                flexDirection: "column",
                width: "100%",
              }}
            >
              {/* Header Bar */}
              <div
                style={{
                  padding: "0.8rem 1.25rem",
                  borderBottom: "1px solid var(--border-subtle)",
                  display: "flex",
                  flexWrap: "wrap",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: "50%",
                      background: ctx?.is_enabled === false ? "#dc2626" : "#10b981",
                      display: "inline-block",
                    }}
                  />
                  <span style={{ fontWeight: 600, fontSize: "0.88rem" }}>
                    {ctx?.is_enabled === false ? "Asisten Nonaktif" : "Siap Menganalisa Data Real-time"}
                  </span>
                </div>
                <span style={{ fontSize: "0.74rem", color: "var(--text-muted)" }}>
                  Sumber token dihitung dari `usage.total_tokens` provider LLM (model internal = 0 token)
                </span>
              </div>

              {/* Message Stream - flows naturally with page scroll */}
              <div
                style={{
                  padding: "1.5rem 1.25rem",
                  display: "flex",
                  flexDirection: "column",
                  gap: "1.15rem",
                  minHeight: 360,
                }}
              >
                {messages.length === 0 ? (
                  <div
                    style={{
                      margin: "auto",
                      width: "100%",
                      maxWidth: 760,
                      textAlign: "center",
                      display: "grid",
                      gap: "1.1rem",
                      padding: "2rem 0.5rem",
                    }}
                  >
                    <div
                      style={{
                        width: 58,
                        height: 58,
                        borderRadius: 16,
                        margin: "0 auto",
                        background: "linear-gradient(135deg, rgba(0,171,201,0.16), rgba(0,123,145,0.22))",
                        color: "#007b91",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M12 8V4H8" />
                        <rect width="16" height="12" x="4" y="8" rx="2" />
                        <path d="M2 14h2M20 14h2M15 13v2M9 13v2" />
                      </svg>
                    </div>
                    <div>
                      <h3 style={{ margin: "0 0 6px", fontSize: "1.2rem" }}>Analis ERP Cerdas Workspace Anda</h3>
                      <p style={{ margin: "0 auto", maxWidth: 560, fontSize: "0.88rem", color: "var(--text-muted)", lineHeight: 1.6 }}>
                        Tanyakan kondisi stok, rasio piutang faktur, backlog Kanban, pengadaan, atau SDM. Setiap jawaban disaring otomatis sesuai izin divisi Anda dan tampil luas tanpa scroll bertumpuk.
                      </p>
                    </div>
                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
                        gap: 10,
                        textAlign: "left",
                      }}
                    >
                      {SMART_PROMPTS.map((p) => (
                        <button
                          key={p.label}
                          type="button"
                          onClick={() => void sendQuery(p.query)}
                          style={{
                            padding: "0.85rem 1rem",
                            borderRadius: 12,
                            border: "1px solid var(--border-subtle)",
                            background: "var(--bg-surface)",
                            cursor: "pointer",
                            textAlign: "left",
                            transition: "border-color 0.2s ease, transform 0.15s ease",
                          }}
                        >
                          <div style={{ fontWeight: 700, fontSize: "0.83rem", color: "var(--text-primary)", marginBottom: 4 }}>
                            <span style={{ color: "#00abc9", marginRight: 6 }}>+</span>
                            {p.label}
                          </div>
                          <div style={{ fontSize: "0.75rem", color: "var(--text-muted)", lineHeight: 1.4 }}>{p.query}</div>
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  messages.map((m) => {
                    const isUser = m.role === "user";
                    const isRefused = m.payload?.kind === "refused";
                    const isTopicFilter = m.payload?.guardrail === "topic_filter";
                    const isBudgetHit = m.payload?.guardrail === "token_budget_reached";
                    const tok = m.payload?.tokens_used ?? 0;

                    return (
                      <div
                        key={m.id}
                        className="lst-animate-in"
                        style={{
                          display: "flex",
                          gap: 12,
                          justifyContent: isUser ? "flex-end" : "flex-start",
                          alignItems: "flex-start",
                        }}
                      >
                        {!isUser && (
                          <div
                            style={{
                              width: 34,
                              height: 34,
                              borderRadius: 10,
                              flexShrink: 0,
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              background: isRefused ? "#fee2e2" : "rgba(0, 171, 201, 0.14)",
                              color: isRefused ? "#dc2626" : "#007b91",
                              border: isRefused ? "1px solid #fecaca" : "1px solid rgba(0, 171, 201, 0.3)",
                            }}
                          >
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                              {isRefused ? (
                                <>
                                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                                  <path d="m9 9 6 6M15 9l-6 6" />
                                </>
                              ) : (
                                <>
                                  <path d="M12 8V4H8" />
                                  <rect width="16" height="12" x="4" y="8" rx="2" />
                                  <path d="M15 13v2M9 13v2" />
                                </>
                              )}
                            </svg>
                          </div>
                        )}

                        <div style={{ maxWidth: isUser ? "68%" : "92%", width: isUser ? "auto" : "100%", display: "grid", gap: 5 }}>
                          <div
                            style={{
                              padding: "0.95rem 1.15rem",
                              borderRadius: isUser ? "14px 4px 14px 14px" : "4px 14px 14px 14px",
                              background: isUser
                                ? "linear-gradient(135deg, #007b91, #006678)"
                                : isRefused
                                ? "#fef2f2"
                                : "var(--bg-canvas, #f4f5f9)",
                              color: isUser ? "#ffffff" : isRefused ? "#991b1b" : "var(--text-primary)",
                              border: isUser
                                ? "none"
                                : isRefused
                                ? "1px solid #fecaca"
                                : "1px solid var(--border-subtle)",
                            }}
                          >
                            {isRefused && (
                              <div
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: 5,
                                  fontSize: "0.69rem",
                                  fontWeight: 700,
                                  textTransform: "uppercase",
                                  letterSpacing: "0.05em",
                                  padding: "2px 8px",
                                  borderRadius: 999,
                                  background: "#fee2e2",
                                  color: "#991b1b",
                                  marginBottom: 6,
                                }}
                              >
                                {isTopicFilter ? "Guardrail Topik Aktif (0 Token)" : "Ditolak Permission Firewall"}
                              </div>
                            )}

                            {isBudgetHit && (
                              <div
                                style={{
                                  display: "inline-block",
                                  fontSize: "0.69rem",
                                  fontWeight: 700,
                                  padding: "2px 8px",
                                  borderRadius: 999,
                                  background: "#fef3c7",
                                  color: "#92400e",
                                  marginBottom: 6,
                                }}
                              >
                                Fallback Analisa Internal Gratis
                              </div>
                            )}

                            {isUser ? (
                              <div style={{ fontSize: "0.9rem", lineHeight: 1.6, whiteSpace: "pre-wrap" }}>{m.content}</div>
                            ) : (
                              <MarkdownText content={m.content} />
                            )}

                            {m.payload?.blocks && m.payload.blocks.length > 0 && (
                              <div className="grid" style={{ gap: "0.85rem", marginTop: "0.95rem" }}>
                                {m.payload.blocks.map((b, idx) => {
                                  if (b.type === "kpis" && Array.isArray(b.items)) {
                                    const kpis = b.items as { label: string; value: string }[];
                                    return (
                                      <div
                                        key={idx}
                                        style={{
                                          display: "grid",
                                          gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
                                          gap: "0.7rem",
                                        }}
                                      >
                                        {kpis.map((k) => (
                                          <div
                                            key={k.label}
                                            style={{
                                              padding: "0.75rem 0.9rem",
                                              borderRadius: 10,
                                              background: "var(--bg-surface)",
                                              border: "1px solid var(--border-subtle)",
                                            }}
                                          >
                                            <div style={{ fontSize: "0.72rem", color: "var(--text-muted)", marginBottom: 3 }}>{k.label}</div>
                                            <div style={{ fontSize: "1.08rem", fontWeight: 700, color: "var(--text-primary)" }}>{k.value}</div>
                                          </div>
                                        ))}
                                      </div>
                                    );
                                  }
                                  if (b.type === "table" && b.columns && b.rows) {
                                    return (
                                      <div
                                        key={idx}
                                        className="table-wrap"
                                        style={{
                                          padding: "0.8rem 0.95rem",
                                          borderRadius: 10,
                                          background: "var(--bg-surface)",
                                          border: "1px solid var(--border-subtle)",
                                        }}
                                      >
                                        {b.title && (
                                          <div style={{ fontWeight: 700, fontSize: "0.83rem", marginBottom: 8, color: "var(--text-primary)" }}>
                                            {b.title}
                                          </div>
                                        )}
                                        <table className="table" style={{ fontSize: "0.82rem" }}>
                                          <thead>
                                            <tr>
                                              {b.columns.map((c) => (
                                                <th key={c}>{c}</th>
                                              ))}
                                            </tr>
                                          </thead>
                                          <tbody>
                                            {b.rows.length === 0 ? (
                                              <tr>
                                                <td colSpan={b.columns.length} style={{ color: "var(--text-muted)" }}>
                                                  Tidak ada data.
                                                </td>
                                              </tr>
                                            ) : (
                                              b.rows.map((r, ri) => (
                                                <tr key={ri}>
                                                  {r.map((cell, ci) => (
                                                    <td key={ci}>{cell}</td>
                                                  ))}
                                                </tr>
                                              ))
                                            )}
                                          </tbody>
                                        </table>
                                      </div>
                                    );
                                  }
                                  if (b.type === "list" && Array.isArray(b.items)) {
                                    return (
                                      <div
                                        key={idx}
                                        style={{
                                          padding: "0.85rem 0.95rem",
                                          borderRadius: 10,
                                          background: "var(--bg-surface)",
                                          border: "1px solid var(--border-subtle)",
                                        }}
                                      >
                                        {b.title && (
                                          <div style={{ fontWeight: 700, fontSize: "0.83rem", marginBottom: 8, color: "var(--text-primary)" }}>
                                            {b.title}
                                          </div>
                                        )}
                                        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                                          {(b.items as string[]).map((it) => (
                                            <span key={it} className="badge badge-blue">
                                              {it}
                                            </span>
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

                          <div
                            style={{
                              display: "flex",
                              gap: 8,
                              alignItems: "center",
                              justifyContent: isUser ? "flex-end" : "flex-start",
                              fontSize: "0.7rem",
                              color: "var(--text-muted)",
                              padding: "0 4px",
                            }}
                          >
                            {!isUser && m.payload?.source && <span>{m.payload.source}</span>}
                            {!isUser && (
                              <span
                                style={{
                                  padding: "1px 7px",
                                  borderRadius: 999,
                                  background: tok > 0 ? "rgba(0,171,201,0.12)" : "rgba(16,185,129,0.12)",
                                  color: tok > 0 ? "#007b91" : "#047857",
                                  fontWeight: 600,
                                }}
                              >
                                {tok} tok
                              </span>
                            )}
                            {!isUser && (
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard?.writeText(m.content).then(() => {
                                    setCopiedId(m.id);
                                    setTimeout(() => setCopiedId((prev) => (prev === m.id ? null : prev)), 1800);
                                  }).catch(() => {});
                                }}
                                style={{
                                  background: "transparent",
                                  border: "none",
                                  padding: "0 4px",
                                  cursor: "pointer",
                                  fontSize: "0.7rem",
                                  color: copiedId === m.id ? "#047857" : "var(--text-muted)",
                                  fontWeight: copiedId === m.id ? 600 : 400,
                                }}
                              >
                                {copiedId === m.id ? "Tersalin" : "Salin"}
                              </button>
                            )}
                            {m.created_at && <span>{formatTime(m.created_at)}</span>}
                          </div>
                        </div>

                        {isUser && (
                          <div
                            style={{
                              width: 34,
                              height: 34,
                              borderRadius: 10,
                              flexShrink: 0,
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              background: "#061320",
                              color: "#67e8f9",
                              fontWeight: 700,
                              fontSize: "0.74rem",
                            }}
                          >
                            {userInitials}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}

                {sending && (
                  <div style={{ display: "flex", gap: 10, alignItems: "center", fontSize: "0.84rem", color: "var(--text-muted)" }}>
                    <div
                      style={{
                        width: 30,
                        height: 30,
                        borderRadius: 8,
                        background: "rgba(0,171,201,0.12)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        color: "#007b91",
                      }}
                    >
                      ...
                    </div>
                    <span>Memeriksa guardrail, izin divisi, dan menganalisa data workspace...</span>
                  </div>
                )}
                <div ref={endRef} />
              </div>

              {/* Quick Prompt Chips + Sticky Bottom Composer */}
              <div
                style={{
                  position: "sticky",
                  bottom: 0,
                  padding: "0.85rem 1.25rem 1rem",
                  borderTop: "1px solid var(--border-subtle)",
                  background: "var(--bg-surface)",
                  display: "grid",
                  gap: 8,
                  zIndex: 10,
                }}
              >
                {messages.length > 0 && (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                    {SMART_PROMPTS.map((p) => (
                      <button
                        key={p.label}
                        type="button"
                        className="btn btn-sm"
                        disabled={sending}
                        onClick={() => void sendQuery(p.query)}
                        style={{ fontSize: "0.74rem", padding: "0.28rem 0.65rem" }}
                      >
                        <span style={{ color: "#00abc9", fontWeight: 700, marginRight: 4 }}>+</span>
                        {p.label}
                      </button>
                    ))}
                  </div>
                )}

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void sendQuery(input);
                  }}
                  style={{ display: "grid", gap: 6 }}
                >
                  <div style={{ display: "flex", gap: 10, alignItems: "flex-end" }}>
                    <textarea
                      ref={textareaRef}
                      className="textarea"
                      rows={1}
                      maxLength={MAX_INPUT}
                      placeholder="Tanya analisa bisnis workspace Anda (contoh: Analisa stok menipis atau rasio piutang)..."
                      value={input}
                      onChange={(e) => setInput(e.target.value)}
                      onKeyDown={handleKeyDown}
                      style={{ resize: "none", minHeight: 44, maxHeight: 140, lineHeight: 1.5 }}
                    />
                    <button
                      className="btn btn-primary"
                      type="submit"
                      disabled={sending || !input.trim() || ctx?.is_enabled === false}
                      style={{ height: 44, paddingInline: "1.35rem", flexShrink: 0 }}
                    >
                      {sending ? "Proses..." : "Kirim"}
                    </button>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.71rem", color: "var(--text-muted)" }}>
                    <span>Tekan Enter untuk kirim, Shift+Enter untuk baris baru.</span>
                    <span style={{ color: input.length > MAX_INPUT - 60 ? "#d97706" : "var(--text-muted)" }}>
                      {input.length} / {MAX_INPUT}
                    </span>
                  </div>
                </form>
              </div>
            </section>
          </div>
        )}

        {tab === "settings" && canConfigure && (
          <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 740px) minmax(240px, 1fr)", gap: "1rem", alignItems: "start" }}>
            <form
              className="card grid"
              style={{ gap: "0.95rem" }}
              onSubmit={async (e) => {
                e.preventDefault();
                setErr(null);
                setMsg(null);
                try {
                  const updated = await apiFetch<Partial<BotConfig>>("/api/v1/chatbot/config", {
                    method: "PUT",
                    body: JSON.stringify({
                      provider_name: cfg.provider_name,
                      base_url: cfg.base_url || null,
                      model_name: cfg.model_name,
                      api_key: cfg.api_key || null,
                      system_prompt: cfg.system_prompt || null,
                      max_tokens_per_reply: Number(cfg.max_tokens_per_reply),
                      daily_token_limit: Number(cfg.daily_token_limit),
                      is_enabled: cfg.is_enabled,
                    }),
                  });
                  setCfg((prev) => ({
                    ...prev,
                    provider_name: updated.provider_name ?? prev.provider_name,
                    base_url: updated.base_url ?? "",
                    model_name: updated.model_name ?? prev.model_name,
                    system_prompt: updated.system_prompt ?? "",
                    max_tokens_per_reply: updated.max_tokens_per_reply ?? prev.max_tokens_per_reply,
                    daily_token_limit: updated.daily_token_limit ?? prev.daily_token_limit,
                    tokens_used_today: updated.tokens_used_today ?? prev.tokens_used_today,
                    is_enabled: updated.is_enabled ?? prev.is_enabled,
                    has_api_key: Boolean(updated.has_api_key),
                    api_key: "",
                  }));
                  loadContext();
                  setMsg("Pengaturan model & guardrail AI berhasil disimpan.");
                } catch (e2) {
                  setErr((e2 as Error).message);
                }
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <h3 style={{ margin: 0 }}>Pengaturan Model &amp; Guardrail AI</h3>
                <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: "0.82rem", cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={cfg.is_enabled}
                    onChange={(e) => setCfg({ ...cfg, is_enabled: e.target.checked })}
                  />
                  Aktifkan Asisten
                </label>
              </div>
              <p style={{ margin: 0, fontSize: "0.83rem", color: "var(--text-muted)", lineHeight: 1.5 }}>
                Mendukung 1 endpoint OpenAI-compatible (OpenAI, Ollama, vLLM, LiteLLM, Gemini). Kosongkan Base URL &amp; API Key untuk memakai analisa internal gratis tanpa biaya token.
              </p>

              <div className="grid grid-2">
                <div>
                  <label className="label">Nama Provider</label>
                  <input
                    className="input"
                    value={cfg.provider_name}
                    onChange={(e) => setCfg({ ...cfg, provider_name: e.target.value })}
                    placeholder="builtin / openai / ollama"
                  />
                </div>
                <div>
                  <label className="label">Nama Model</label>
                  <input
                    className="input"
                    value={cfg.model_name}
                    onChange={(e) => setCfg({ ...cfg, model_name: e.target.value })}
                    placeholder="lst-erp-assistant / gpt-4o-mini"
                  />
                </div>
              </div>

              <div>
                <label className="label">Base URL Endpoint (opsional)</label>
                <input
                  className="input"
                  value={cfg.base_url}
                  onChange={(e) => setCfg({ ...cfg, base_url: e.target.value })}
                  placeholder="https://api.openai.com/v1"
                />
              </div>

              <div>
                <label className="label">API Key {cfg.has_api_key ? "(tersimpan - isi untuk mengganti)" : "(opsional)"}</label>
                <input
                  className="input"
                  type="password"
                  value={cfg.api_key}
                  onChange={(e) => setCfg({ ...cfg, api_key: e.target.value })}
                  placeholder="sk-..."
                />
              </div>

              <div className="grid grid-2">
                <div>
                  <label className="label">Maks. Token per Jawaban (120-1200)</label>
                  <input
                    className="input"
                    type="number"
                    min={120}
                    max={1200}
                    value={cfg.max_tokens_per_reply}
                    onChange={(e) => setCfg({ ...cfg, max_tokens_per_reply: Number(e.target.value) })}
                  />
                </div>
                <div>
                  <label className="label">Batas Token Harian Org (1000-1000000)</label>
                  <input
                    className="input"
                    type="number"
                    min={1000}
                    max={1000000}
                    value={cfg.daily_token_limit}
                    onChange={(e) => setCfg({ ...cfg, daily_token_limit: Number(e.target.value) })}
                  />
                </div>
              </div>

              <div>
                <label className="label">System Prompt Khusus (opsional)</label>
                <textarea
                  className="textarea"
                  rows={3}
                  value={cfg.system_prompt}
                  onChange={(e) => setCfg({ ...cfg, system_prompt: e.target.value })}
                  placeholder="Instruksi tambahan gaya bahasa atau fokus analisa untuk model eksternal..."
                />
              </div>

              <div>
                <button type="submit" className="btn btn-primary">
                  Simpan Pengaturan Model
                </button>
              </div>
            </form>

            {/* Right Usage Summary Card */}
            <aside className="card grid" style={{ gap: "0.75rem" }}>
              <h4 style={{ margin: 0, fontSize: "0.9rem" }}>Pemakaian Token Hari Ini</h4>
              <div style={{ fontSize: "1.6rem", fontWeight: 700, color: tokenStats.color }}>
                {tokenStats.used.toLocaleString("id-ID")}
                <span style={{ fontSize: "0.8rem", fontWeight: 500, color: "var(--text-muted)", marginLeft: 6 }}>
                  / {tokenStats.limit.toLocaleString("id-ID")} tok
                </span>
              </div>
              <div style={{ height: 8, borderRadius: 999, background: "var(--border-subtle)", overflow: "hidden" }}>
                <div style={{ height: "100%", width: `${tokenStats.pct}%`, background: tokenStats.color, borderRadius: 999 }} />
              </div>
              <div style={{ fontSize: "0.78rem", color: "var(--text-muted)", lineHeight: 1.55 }}>
                Angka diambil dari field <code>usage.total_tokens</code> respons provider LLM (OpenAI / Ollama / LiteLLM / Gemini). Saat kuota harian tercapai, asisten otomatis beralih ke mesin analisa internal (0 token).
              </div>
            </aside>
          </div>
        )}
      </div>
    </AppShell>
  );
}
