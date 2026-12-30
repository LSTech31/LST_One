"use client";

import React, { useEffect, useMemo, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth";

interface Stage { id: string; key: string; name: string; position: number; is_done: boolean; }
interface Tag { id: string; name: string; color: string; }
interface Ticket {
  id: string;
  ticket_code: string;
  subject: string;
  description: string | null;
  stage_key: string;
  priority: string;
  manhours: string;
  client_name: string | null;
  product_name: string | null;
  project_name: string | null;
  division: string | null;
  sprint: string | null;
  repeat_rule: string;
  labels: string[];
  attachment_url: string | null;
  start_date: string | null;
  due_date: string | null;
  done_date: string | null;
  reported_by_name: string | null;
  assignee_id: string | null;
  assignee_name: string | null;
}
interface CommentItem { id: string; author_name: string; comment_type: string; body: string; created_at: string; }
interface UserOption { id: string; full_name: string; email: string; }

const PRIORITIES = [
  "1. Urgent (Kritis)",
  "2. High (Tinggi)",
  "3. Normal (Sedang)",
  "4. Low (Rendah)",
];

function priorityColor(p: string): string {
  if (p.startsWith("1")) return "#dc2626";
  if (p.startsWith("2")) return "#d97706";
  if (p.startsWith("4")) return "#64748b";
  return "#007b91";
}

function daysAgoLabel(dueDate: string | null): { text: string; overdue: boolean } | null {
  if (!dueDate) return null;
  const due = new Date(`${dueDate}T00:00:00`);
  const now = new Date();
  const diffDays = Math.floor((now.getTime() - due.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays > 0) return { text: `${dueDate} | ${diffDays} hari lalu`, overdue: true };
  if (diffDays === 0) return { text: `${dueDate} | Hari ini`, overdue: false };
  return { text: `${dueDate} | ${Math.abs(diffDays)} hari lagi`, overdue: false };
}

function initials(name: string | null): string {
  if (!name) return "?";
  const parts = name.trim().split(/\s+/);
  return parts.length > 1 ? `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase() : parts[0].slice(0, 2).toUpperCase();
}

export default function KanbanPage() {
  const { user, hasPermission } = useAuth();
  const canCreate = hasPermission("kanban.create");
  const canManage = hasPermission("kanban.manage");
  const canConfigure = hasPermission("kanban.configure");

  const [view, setView] = useState<"board" | "list" | "settings">("board");
  const [stages, setStages] = useState<Stage[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [users, setUsers] = useState<UserOption[]>([]);

  const [search, setSearch] = useState("");
  const [assignToMe, setAssignToMe] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const [showNew, setShowNew] = useState(false);
  const [newForm, setNewForm] = useState({
    subject: "",
    description: "",
    stage_key: "backlog",
    priority: "3. Normal (Sedang)",
    manhours: "1",
    client_name: "",
    product_name: "",
    project_name: "",
    division: "Core",
    sprint: "",
    due_date: "",
    assignee_id: "",
    labels: [] as string[],
  });

  const [selected, setSelected] = useState<Ticket | null>(null);
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [commentType, setCommentType] = useState<"message" | "note">("note");
  const [commentBody, setCommentBody] = useState("");

  const [newStage, setNewStage] = useState({ key: "", name: "", position: 11, is_done: false });
  const [newTag, setNewTag] = useState({ name: "", color: "#007b91" });

  const loadAll = async () => {
    try {
      const qs = new URLSearchParams();
      if (assignToMe) qs.set("assigned_to_me", "true");
      if (search.trim()) qs.set("search", search.trim());
      const [cfg, tks, usrs] = await Promise.all([
        apiFetch<{ stages: Stage[]; tags: Tag[] }>("/api/v1/kanban/config"),
        apiFetch<Ticket[]>(`/api/v1/kanban/tickets?${qs.toString()}`),
        apiFetch<UserOption[]>("/api/v1/users").catch(() => []),
      ]);
      setStages(cfg.stages);
      setTags(cfg.tags);
      setTickets(tks);
      setUsers(usrs);
    } catch (e) { setErr((e as Error).message); }
  };

  useEffect(() => {
    if (user) void loadAll();
  }, [user, assignToMe, search]);

  const openTicket = async (t: Ticket) => {
    setSelected(t);
    try {
      const c = await apiFetch<CommentItem[]>(`/api/v1/kanban/tickets/${t.id}/comments`);
      setComments(c);
    } catch { setComments([]); }
  };

  const moveStage = async (t: Ticket, nextKey: string) => {
    try {
      const updated = await apiFetch<Ticket>(`/api/v1/kanban/tickets/${t.id}`, {
        method: "PATCH",
        body: JSON.stringify({ stage_key: nextKey }),
      });
      setTickets((prev) => prev.map((x) => (x.id === t.id ? updated : x)));
      if (selected?.id === t.id) setSelected(updated);
      setMsg(`Tiket ${t.ticket_code} dipindahkan ke ${stages.find((s) => s.key === nextKey)?.name ?? nextKey}.`);
    } catch (e) { setErr((e as Error).message); }
  };

  const tagColorMap = useMemo(() => Object.fromEntries(tags.map((t) => [t.name, t.color])), [tags]);

  const counts = useMemo(() => ({
    total: tickets.length,
    progress: tickets.filter((t) => ["on_progress", "need_fix", "in_qa"].includes(t.stage_key)).length,
    review: tickets.filter((t) => ["code_review", "ready_for_qa", "ready_to_deploy"].includes(t.stage_key)).length,
    done: tickets.filter((t) => t.stage_key === "done").length,
  }), [tickets]);

  return (
    <AppShell
      title="Kanban & Tugas Karyawan"
      subtitle="Pantau progres pekerjaan tim, alur review/QA, tag custom, dan catatan aktivitas"
      actions={
        canCreate ? (
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setShowNew(true)}>
            + Buat Tiket Baru
          </button>
        ) : (
          <span className="badge badge-blue">Mode Penerima Tugas</span>
        )
      }
    >
      <div className="grid" style={{ gap: "1rem" }}>
        {msg && <div className="alert alert-success">{msg}</div>}
        {err && <div className="alert alert-error">{err}</div>}

        {/* Visual KPI Banner */}
        <div className="grid grid-4">
          {[
            { label: "Total Tiket", value: counts.total, color: "#007b91", bg: "#e6f4f7", icon: "M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2M9 5a2 2 0 0 0 2 2h2a2 2 0 0 0 2-2M9 5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2" },
            { label: "Sedang Dikerjakan", value: counts.progress, color: "#d97706", bg: "#fef3c7", icon: "M12 8v4l3 3m6-3a9 9 0 1 1-18 0 9 9 0 0 1 18 0z" },
            { label: "Review / QA", value: counts.review, color: "#7c3aed", bg: "#f5f3ff", icon: "M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" },
            { label: "Selesai (Done)", value: counts.done, color: "#15803d", bg: "#dcfce7", icon: "M9 12l2 2 4-4m6 2a9 9 0 1 1-18 0 9 9 0 0 1 18 0z" },
          ].map((k) => (
            <div key={k.label} className="card" style={{ display: "flex", alignItems: "center", gap: "0.85rem" }}>
              <div style={{ width: 42, height: 42, borderRadius: 12, background: k.bg, color: k.color, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={k.icon} /></svg>
              </div>
              <div>
                <div style={{ fontSize: "0.76rem", color: "var(--text-muted)", fontWeight: 600 }}>{k.label}</div>
                <div style={{ fontSize: "1.4rem", fontWeight: 800 }}>{k.value}</div>
              </div>
            </div>
          ))}
        </div>

        {/* Toolbar */}
        <div className="card" style={{ padding: "0.65rem 0.9rem", display: "flex", gap: "0.65rem", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap" }}>
            <button type="button" className={`btn btn-sm ${view === "board" ? "btn-primary" : ""}`} onClick={() => setView("board")}>Board Kanban</button>
            <button type="button" className={`btn btn-sm ${view === "list" ? "btn-primary" : ""}`} onClick={() => setView("list")}>Daftar List</button>
            {canConfigure && (
              <button type="button" className={`btn btn-sm ${view === "settings" ? "btn-primary" : ""}`} onClick={() => setView("settings")}>Pengaturan Tag &amp; Kolom</button>
            )}
          </div>
          <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", alignItems: "center", flex: "1 1 280px", justifyContent: "flex-end" }}>
            <button type="button" className={`btn btn-sm ${assignToMe ? "btn-accent" : ""}`} onClick={() => setAssignToMe((v) => !v)}>
              {assignToMe ? "Assign To Me: ON" : "Assign To Me"}
            </button>
            <input className="input" style={{ width: 220 }} type="search" placeholder="Cari tiket / kode..." value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
        </div>

        {/* BOARD VIEW */}
        {view === "board" && (
          <div style={{ display: "flex", gap: "0.85rem", overflowX: "auto", paddingBottom: "0.75rem", alignItems: "flex-start" }}>
            {stages.map((st) => {
              const colTickets = tickets.filter((t) => t.stage_key === st.key);
              return (
                <div
                  key={st.id}
                  style={{
                    minWidth: 272,
                    maxWidth: 272,
                    background: "var(--bg-muted, #eef2f6)",
                    borderRadius: 12,
                    padding: "0.7rem",
                    border: "1px solid var(--border-subtle)",
                    flexShrink: 0,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "0.65rem", padding: "0 2px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <strong style={{ fontSize: "0.88rem" }}>{st.name}</strong>
                      <span className="badge badge-blue">{colTickets.length}</span>
                    </div>
                    {canCreate && (
                      <button
                        type="button"
                        title={`Tambah tiket di ${st.name}`}
                        onClick={() => { setNewForm((p) => ({ ...p, stage_key: st.key })); setShowNew(true); }}
                        style={{ border: "none", background: "transparent", cursor: "pointer", fontSize: "1.1rem", color: "#007b91", fontWeight: 700 }}
                      >
                        +
                      </button>
                    )}
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", gap: "0.6rem" }}>
                    {colTickets.map((t) => {
                      const due = daysAgoLabel(t.due_date);
                      return (
                        <article
                          key={t.id}
                          onClick={() => void openTicket(t)}
                          className="card"
                          style={{ padding: "0.85rem", cursor: "pointer", borderLeft: `4px solid ${priorityColor(t.priority)}` }}
                        >
                          <div style={{ display: "flex", justifyContent: "space-between", gap: 6, marginBottom: 4 }}>
                            <code style={{ fontSize: "0.7rem", color: "#007b91", fontWeight: 700 }}>{t.ticket_code}</code>
                            <span style={{ fontSize: "0.7rem", color: "var(--text-muted)" }}>{Number.parseFloat(t.manhours).toFixed(2)}h</span>
                          </div>
                          <div style={{ fontWeight: 600, fontSize: "0.88rem", marginBottom: 6, lineHeight: 1.35 }}>{t.subject}</div>
                          <div style={{ fontSize: "0.74rem", color: "var(--text-muted)", display: "flex", flexDirection: "column", gap: 2 }}>
                            <div>Priority: {t.priority}</div>
                            {t.reported_by_name && <div>Approved: {t.reported_by_name}</div>}
                            {t.project_name && <div>Project: {t.project_name}</div>}
                          </div>
                          {t.labels.length > 0 && (
                            <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 6 }}>
                              {t.labels.map((lb) => (
                                <span key={lb} style={{ fontSize: "0.68rem", padding: "2px 7px", borderRadius: 999, background: tagColorMap[lb] || "#007b91", color: "#fff", fontWeight: 600 }}>
                                  {lb}
                                </span>
                              ))}
                            </div>
                          )}
                          {due && (
                            <div style={{ marginTop: 6, fontSize: "0.72rem", fontWeight: 600, color: due.overdue ? "#dc2626" : "var(--text-muted)" }}>
                              {due.text}
                            </div>
                          )}
                          <div style={{ marginTop: 8, paddingTop: 6, borderTop: "1px solid var(--border-subtle)", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                            <span style={{ fontSize: "0.74rem", color: "var(--text-muted)" }}>{t.assignee_name || "Unassigned"}</span>
                            <span style={{ width: 24, height: 24, borderRadius: "50%", background: "#007b91", color: "#fff", fontSize: "0.68rem", fontWeight: 700, display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
                              {initials(t.assignee_name)}
                            </span>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* LIST VIEW */}
        {view === "list" && (
          <div className="card table-wrap">
            <table className="table">
              <thead><tr><th>ID</th><th>Subject</th><th>Stage</th><th>Priority</th><th>Manhours</th><th>Project</th><th>Assignee</th><th>Due Date</th></tr></thead>
              <tbody>
                {tickets.length === 0 ? <tr><td colSpan={8} style={{ color: "var(--text-muted)" }}>Belum ada tiket.</td></tr> : tickets.map((t) => (
                  <tr key={t.id} style={{ cursor: "pointer" }} onClick={() => void openTicket(t)}>
                    <td><strong>{t.ticket_code}</strong></td>
                    <td>{t.subject}</td>
                    <td><span className="badge badge-blue">{stages.find((s) => s.key === t.stage_key)?.name ?? t.stage_key}</span></td>
                    <td>{t.priority}</td>
                    <td>{Number.parseFloat(t.manhours).toFixed(2)}</td>
                    <td>{t.project_name || "-"}</td>
                    <td>{t.assignee_name || "-"}</td>
                    <td>{t.due_date || "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* SETTINGS VIEW */}
        {view === "settings" && canConfigure && (
          <div className="grid grid-2">
            <div className="card grid" style={{ gap: "0.8rem" }}>
              <h3 style={{ margin: 0 }}>Kelola Kolom / Stage Kanban</h3>
              <form className="grid grid-3" onSubmit={async (e) => {
                e.preventDefault();
                await apiFetch("/api/v1/kanban/stages", { method: "POST", body: JSON.stringify(newStage) });
                setNewStage({ key: "", name: "", position: stages.length + 2, is_done: false });
                setMsg("Stage baru ditambahkan.");
                void loadAll();
              }}>
                <input className="input" required placeholder="key (mis. uat)" value={newStage.key} onChange={(e) => setNewStage({ ...newStage, key: e.target.value })} />
                <input className="input" required placeholder="Nama (mis. UAT)" value={newStage.name} onChange={(e) => setNewStage({ ...newStage, name: e.target.value })} />
                <button className="btn btn-primary btn-sm" type="submit">+ Tambah</button>
              </form>
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Urutan</th><th>Key</th><th>Nama</th><th>Aksi</th></tr></thead>
                  <tbody>
                    {stages.map((s) => (
                      <tr key={s.id}>
                        <td>{s.position}</td><td><code>{s.key}</code></td><td>{s.name}</td>
                        <td><button className="btn btn-sm btn-danger" onClick={async () => { await apiFetch(`/api/v1/kanban/stages/${s.id}`, { method: "DELETE" }); void loadAll(); }}>Hapus</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="card grid" style={{ gap: "0.8rem" }}>
              <h3 style={{ margin: 0 }}>Kelola Label / Tag</h3>
              <form style={{ display: "flex", gap: 8 }} onSubmit={async (e) => {
                e.preventDefault();
                await apiFetch("/api/v1/kanban/tags", { method: "POST", body: JSON.stringify(newTag) });
                setNewTag({ name: "", color: "#007b91" });
                setMsg("Tag baru ditambahkan.");
                void loadAll();
              }}>
                <input className="input" required placeholder="Nama tag (mis. infra)" value={newTag.name} onChange={(e) => setNewTag({ ...newTag, name: e.target.value })} />
                <input className="input" type="color" style={{ width: 54, padding: 2 }} value={newTag.color} onChange={(e) => setNewTag({ ...newTag, color: e.target.value })} />
                <button className="btn btn-primary btn-sm" type="submit">+ Tambah</button>
              </form>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                {tags.map((tg) => (
                  <span key={tg.id} style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "5px 10px", borderRadius: 999, background: tg.color, color: "#fff", fontSize: "0.8rem", fontWeight: 600 }}>
                    {tg.name}
                    <button type="button" onClick={async () => { await apiFetch(`/api/v1/kanban/tags/${tg.id}`, { method: "DELETE" }); void loadAll(); }} style={{ border: "none", background: "transparent", color: "#fff", cursor: "pointer", fontWeight: 700 }}>x</button>
                  </span>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* NEW TICKET MODAL */}
      {showNew && (
        <div role="dialog" aria-modal="true" style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,0.55)", display: "flex", alignItems: "center", justifyContent: "center", padding: "1rem", zIndex: 100 }}>
          <form className="card grid" style={{ width: "100%", maxWidth: 600, maxHeight: "90vh", overflowY: "auto", gap: "0.85rem" }} onSubmit={async (e) => {
            e.preventDefault();
            setErr(null);
            try {
              await apiFetch("/api/v1/kanban/tickets", {
                method: "POST",
                body: JSON.stringify({
                  ...newForm,
                  due_date: newForm.due_date || null,
                  assignee_id: newForm.assignee_id || null,
                }),
              });
              setShowNew(false);
              setNewForm({ subject: "", description: "", stage_key: "backlog", priority: "3. Normal (Sedang)", manhours: "1", client_name: "", product_name: "", project_name: "", division: "Core", sprint: "", due_date: "", assignee_id: "", labels: [] });
              setMsg("Tiket baru berhasil dibuat!");
              void loadAll();
            } catch (e2) { setErr((e2 as Error).message); }
          }}>
            <h3 style={{ margin: 0 }}>Buat Tiket Kanban Baru</h3>
            <div><label className="label">Subject / Judul</label><input className="input" required placeholder="[ Configuration ] Setup Server" value={newForm.subject} onChange={(e) => setNewForm({ ...newForm, subject: e.target.value })} /></div>
            <div className="grid grid-3">
              <div><label className="label">Stage</label><select className="select" value={newForm.stage_key} onChange={(e) => setNewForm({ ...newForm, stage_key: e.target.value })}>{stages.map((s) => <option key={s.key} value={s.key}>{s.name}</option>)}</select></div>
              <div><label className="label">Priority</label><select className="select" value={newForm.priority} onChange={(e) => setNewForm({ ...newForm, priority: e.target.value })}>{PRIORITIES.map((p) => <option key={p} value={p}>{p}</option>)}</select></div>
              <div><label className="label">Manhours</label><input className="input" type="number" step="0.5" min="0" value={newForm.manhours} onChange={(e) => setNewForm({ ...newForm, manhours: e.target.value })} /></div>
            </div>
            <div className="grid grid-2">
              <div><label className="label">Client / Pelanggan</label><input className="input" value={newForm.client_name} onChange={(e) => setNewForm({ ...newForm, client_name: e.target.value })} /></div>
              <div><label className="label">Project</label><input className="input" placeholder="Maintenance" value={newForm.project_name} onChange={(e) => setNewForm({ ...newForm, project_name: e.target.value })} /></div>
            </div>
            <div className="grid grid-3">
              <div><label className="label">Divisi</label><input className="input" value={newForm.division} onChange={(e) => setNewForm({ ...newForm, division: e.target.value })} /></div>
              <div><label className="label">Sprint</label><input className="input" placeholder="#26 W52 2026" value={newForm.sprint} onChange={(e) => setNewForm({ ...newForm, sprint: e.target.value })} /></div>
              <div><label className="label">Due Date</label><input className="input" type="date" value={newForm.due_date} onChange={(e) => setNewForm({ ...newForm, due_date: e.target.value })} /></div>
            </div>
            {canManage && users.length > 0 && (
              <div><label className="label">Assign Ke Karyawan</label><select className="select" value={newForm.assignee_id} onChange={(e) => setNewForm({ ...newForm, assignee_id: e.target.value })}><option value="">Diri Sendiri</option>{users.map((u) => <option key={u.id} value={u.id}>{u.full_name} ({u.email})</option>)}</select></div>
            )}
            <div>
              <label className="label">Labels / Tags</label>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {tags.map((tg) => {
                  const active = newForm.labels.includes(tg.name);
                  return (
                    <button key={tg.id} type="button" onClick={() => setNewForm((p) => ({ ...p, labels: active ? p.labels.filter((x) => x !== tg.name) : [...p.labels, tg.name] }))} style={{ border: `1px solid ${tg.color}`, background: active ? tg.color : "transparent", color: active ? "#fff" : tg.color, borderRadius: 999, padding: "3px 10px", fontSize: "0.76rem", fontWeight: 600, cursor: "pointer" }}>
                      {tg.name}
                    </button>
                  );
                })}
              </div>
            </div>
            <div><label className="label">Description</label><textarea className="textarea" rows={3} value={newForm.description} onChange={(e) => setNewForm({ ...newForm, description: e.target.value })} /></div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" className="btn" onClick={() => setShowNew(false)}>Batal</button>
              <button type="submit" className="btn btn-primary">Simpan Tiket</button>
            </div>
          </form>
        </div>
      )}

      {/* TICKET DETAIL MODAL (Screenshots 1 & 2) */}
      {selected && (
        <div role="dialog" aria-modal="true" style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,0.58)", display: "flex", alignItems: "center", justifyContent: "center", padding: "1rem", zIndex: 100 }}>
          <div className="card grid" style={{ width: "100%", maxWidth: 820, maxHeight: "92vh", overflowY: "auto", gap: "1rem" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <code style={{ fontWeight: 700, color: "#007b91" }}>{selected.ticket_code}</code>
                  <button type="button" className="btn btn-sm" onClick={() => { void navigator.clipboard.writeText(selected.ticket_code); setMsg(`Kode ${selected.ticket_code} disalin.`); }}>COPY</button>
                </div>
                <h2 style={{ margin: "0.35rem 0 0", fontSize: "1.2rem" }}>{selected.subject}</h2>
              </div>
              <button type="button" className="btn btn-sm" onClick={() => setSelected(null)}>Tutup</button>
            </div>

            {/* State Progress Bar */}
            <div style={{ display: "flex", gap: 4, flexWrap: "wrap", padding: 6, background: "var(--bg-muted, #f1f5f9)", borderRadius: 10 }}>
              {stages.map((s) => {
                const active = selected.stage_key === s.key;
                return (
                  <button key={s.key} type="button" onClick={() => void moveStage(selected, s.key)} className={`btn btn-sm ${active ? "btn-primary" : ""}`} style={{ fontSize: "0.72rem", padding: "4px 9px" }}>
                    {s.name}
                  </button>
                );
              })}
            </div>

            {/* Two-Column Metadata */}
            <div className="grid grid-2" style={{ fontSize: "0.86rem", padding: "0.75rem 0", borderTop: "1px solid var(--border-subtle)", borderBottom: "1px solid var(--border-subtle)" }}>
              <div className="grid" style={{ gap: 6 }}>
                <div><strong>Priority:</strong> {selected.priority}</div>
                <div><strong>Manhours:</strong> {Number.parseFloat(selected.manhours).toFixed(2)}</div>
                <div><strong>Client:</strong> {selected.client_name || "-"}</div>
                <div><strong>Product:</strong> {selected.product_name || "-"}</div>
                <div><strong>Project:</strong> {selected.project_name || "-"}</div>
                <div><strong>Labels:</strong> {selected.labels.length ? selected.labels.join(", ") : "-"}</div>
              </div>
              <div className="grid" style={{ gap: 6 }}>
                <div><strong>Start Date:</strong> {selected.start_date || "-"}</div>
                <div><strong>Due Date:</strong> {selected.due_date || "-"}</div>
                <div><strong>Done Date:</strong> {selected.done_date ? new Date(selected.done_date).toLocaleString("id-ID") : "-"}</div>
                <div><strong>Reported To:</strong> {selected.reported_by_name || "-"}</div>
                <div><strong>Assignee:</strong> {selected.assignee_name || "Unassigned"}</div>
                <div><strong>Divisi / Sprint:</strong> {selected.division || "-"} / {selected.sprint || "-"}</div>
              </div>
            </div>

            <div>
              <strong style={{ fontSize: "0.86rem" }}>Description</strong>
              <p style={{ margin: "0.35rem 0 0", whiteSpace: "pre-wrap", fontSize: "0.86rem", color: "var(--text-secondary)" }}>
                {selected.description || "Belum ada deskripsi."}
              </p>
            </div>

            {/* Activity / Log Note / Send Message */}
            <div style={{ borderTop: "1px solid var(--border-subtle)", paddingTop: "0.85rem" }}>
              <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
                <button type="button" className={`btn btn-sm ${commentType === "message" ? "btn-primary" : ""}`} onClick={() => setCommentType("message")}>Send message</button>
                <button type="button" className={`btn btn-sm ${commentType === "note" ? "btn-accent" : ""}`} onClick={() => setCommentType("note")}>Log note</button>
              </div>
              <form style={{ display: "flex", gap: 8, marginBottom: 12 }} onSubmit={async (e) => {
                e.preventDefault();
                if (!commentBody.trim()) return;
                const c = await apiFetch<CommentItem>(`/api/v1/kanban/tickets/${selected.id}/comments`, {
                  method: "POST",
                  body: JSON.stringify({ comment_type: commentType, body: commentBody }),
                });
                setComments((prev) => [c, ...prev]);
                setCommentBody("");
              }}>
                <input className="input" placeholder="Tulis pesan atau catatan progres pengerjaan..." value={commentBody} onChange={(e) => setCommentBody(e.target.value)} />
                <button className="btn btn-primary btn-sm" type="submit">Kirim</button>
              </form>
              <div className="grid" style={{ gap: 8 }}>
                {comments.map((c) => (
                  <div key={c.id} style={{ padding: "0.7rem 0.9rem", borderRadius: 10, border: "1px solid var(--border-subtle)", background: c.comment_type === "note" ? "rgba(16,185,129,0.08)" : "rgba(0,171,201,0.08)", fontSize: "0.84rem" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                      <strong>{c.author_name} ({c.comment_type})</strong>
                      <span style={{ fontSize: "0.74rem", color: "var(--text-muted)" }}>{new Date(c.created_at).toLocaleString("id-ID")}</span>
                    </div>
                    <div style={{ whiteSpace: "pre-wrap" }}>{c.body}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
