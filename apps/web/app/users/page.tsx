"use client";

import React, { useEffect, useState } from "react";
import { AppShell, StatusBadge } from "@/components/AppShell";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { isValidEmail } from "@/lib/validation";

interface UserRow {
  id: string;
  email: string;
  full_name: string;
  status: string;
  roles: string[];
  branch_id: string | null;
  branch_name: string | null;
  last_login_at: string | null;
}
interface RoleRow { id: string; name: string; description: string | null; permissions: string[]; }
interface BranchRow { id: string; code: string; name: string; city: string | null; country: string | null; is_headquarters: boolean; status: string; }
interface ApiKeyRow {
  id: string;
  name: string;
  key_prefix: string;
  division: string;
  permissions: string[];
  branch_name: string | null;
  expires_at: string | null;
  last_used_at: string | null;
  status: string;
}
interface PresetDivision { key: string; label: string; description: string; permissions: string[]; }
interface PermItem { key: string; module: string; description: string; }

export default function UsersPage() {
  const { user, hasPermission } = useAuth();
  const canManageUsers = hasPermission("users.manage");
  const canManageOrg = hasPermission("org.manage");

  const [tab, setTab] = useState<"users" | "api-keys" | "sites">("users");
  const [users, setUsers] = useState<UserRow[]>([]);
  const [roles, setRoles] = useState<RoleRow[]>([]);
  const [branches, setBranches] = useState<BranchRow[]>([]);
  const [apiKeys, setApiKeys] = useState<ApiKeyRow[]>([]);
  const [divisions, setDivisions] = useState<PresetDivision[]>([]);
  const [allPerms, setAllPerms] = useState<PermItem[]>([]);
  const [branchFilter, setBranchFilter] = useState("");

  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [createdRawKey, setCreatedRawKey] = useState<string | null>(null);

  const [userForm, setUserForm] = useState({ full_name: "", email: "", password: "", role_id: "", branch_id: "" });
  const [branchForm, setBranchForm] = useState({ code: "", name: "", city: "", country: "Indonesia" });
  const [keyForm, setKeyForm] = useState<{ name: string; division: string; branch_id: string; expires_in_days: string; permissions: string[] }>({
    name: "",
    division: "keuangan",
    branch_id: "",
    expires_in_days: "30",
    permissions: [],
  });

  const loadAll = async (filterBranchId = branchFilter) => {
    try {
      const qs = filterBranchId ? `?branch_id=${encodeURIComponent(filterBranchId)}` : "";
      const [u, r, b, keys, presets] = await Promise.all([
        apiFetch<UserRow[]>(`/api/v1/users${qs}`),
        apiFetch<RoleRow[]>("/api/v1/roles"),
        apiFetch<BranchRow[]>("/api/v1/branches"),
        apiFetch<ApiKeyRow[]>("/api/v1/api-keys").catch(() => []),
        apiFetch<{ divisions: PresetDivision[]; permissions: PermItem[] }>("/api/v1/api-keys/presets").catch(() => ({ divisions: [], permissions: [] })),
      ]);
      setUsers(u);
      setRoles(r);
      setBranches(b);
      setApiKeys(keys);
      setDivisions(presets.divisions);
      setAllPerms(presets.permissions);
      if (r.length > 0 && !userForm.role_id) {
        const def = r.find((x) => x.name === "Employee") ?? r[0];
        setUserForm((prev) => ({ ...prev, role_id: def.id }));
      }
      if (b.length > 0 && !userForm.branch_id) {
        setUserForm((prev) => ({ ...prev, branch_id: b[0].id }));
      }
      if (presets.divisions.length > 0 && keyForm.permissions.length === 0) {
        const fin = presets.divisions.find((d) => d.key === "keuangan") ?? presets.divisions[0];
        setKeyForm((prev) => ({ ...prev, division: fin.key, permissions: fin.permissions }));
      }
    } catch (e) { setErr((e as Error).message); }
  };

  useEffect(() => {
    if (user) void loadAll();
  }, [user]);

  const applyDivisionPreset = (divKey: string) => {
    const found = divisions.find((d) => d.key === divKey);
    setKeyForm((prev) => ({
      ...prev,
      division: divKey,
      permissions: found ? [...found.permissions] : prev.permissions,
    }));
  };

  const togglePerm = (permKey: string) => {
    setKeyForm((prev) => {
      const exists = prev.permissions.includes(permKey);
      return {
        ...prev,
        division: "custom",
        permissions: exists ? prev.permissions.filter((p) => p !== permKey) : [...prev.permissions, permKey],
      };
    });
  };

  return (
    <AppShell
      title="Pengguna, Role & API Key"
      subtitle="Kelola akun login per site, izin berbasis divisi (RBAC), dan API key dengan masa kadaluwarsa"
    >
      <div className="grid" style={{ gap: "1.1rem" }}>
        {msg && <div className="alert alert-success">{msg}</div>}
        {err && <div className="alert alert-error">{err}</div>}
        {createdRawKey && (
          <div className="card" style={{ borderColor: "#007b91", background: "#e6f4f7" }}>
            <strong style={{ color: "#162c3d" }}>API Key baru berhasil dibuat (simpan sekarang, hanya tampil sekali!):</strong>
            <div style={{ marginTop: 8, display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              <code style={{ padding: "8px 12px", borderRadius: 8, background: "#061320", color: "#67e8f9", fontSize: "0.85rem", wordBreak: "break-all" }}>
                {createdRawKey}
              </code>
              <button type="button" className="btn btn-sm btn-primary" onClick={() => { void navigator.clipboard.writeText(createdRawKey); setMsg("API key disalin ke clipboard."); }}>
                Salin Key
              </button>
              <button type="button" className="btn btn-sm" onClick={() => setCreatedRawKey(null)}>Tutup</button>
            </div>
          </div>
        )}

        <div className="card" style={{ padding: "0.5rem", display: "flex", gap: "0.4rem", flexWrap: "wrap" }}>
          <button className={`btn btn-sm ${tab === "users" ? "btn-primary" : ""}`} onClick={() => setTab("users")}>Pengguna ({users.length})</button>
          <button className={`btn btn-sm ${tab === "api-keys" ? "btn-primary" : ""}`} onClick={() => setTab("api-keys")}>API Key per Divisi ({apiKeys.length})</button>
          <button className={`btn btn-sm ${tab === "sites" ? "btn-primary" : ""}`} onClick={() => setTab("sites")}>Site / Cabang ({branches.length})</button>
        </div>

        {tab === "users" && (
          <div className="grid" style={{ gap: "1.1rem" }}>
            {canManageUsers && (
              <form className="card grid" style={{ gap: "0.9rem" }} noValidate onSubmit={async (e) => {
                e.preventDefault();
                setErr(null); setMsg(null);
                if (!isValidEmail(userForm.email)) { setErr("Masukkan format email yang valid."); return; }
                if (userForm.password.length < 8) { setErr("Password minimal 8 karakter."); return; }
                try {
                  await apiFetch("/api/v1/users", {
                    method: "POST",
                    body: JSON.stringify({
                      full_name: userForm.full_name.trim(),
                      email: userForm.email.trim().toLowerCase(),
                      password: userForm.password,
                      role_ids: userForm.role_id ? [userForm.role_id] : [],
                      branch_id: userForm.branch_id || null,
                    }),
                  });
                  setUserForm((p) => ({ ...p, full_name: "", email: "", password: "" }));
                  setMsg("Akun pengguna baru berhasil dibuat.");
                  void loadAll();
                } catch (e2) { setErr((e2 as Error).message); }
              }}>
                <h3 style={{ margin: 0 }}>Tambah Akun Pengguna</h3>
                <div className="grid grid-4">
                  <div><label className="label">Nama Lengkap</label><input className="input" required value={userForm.full_name} onChange={(e) => setUserForm({ ...userForm, full_name: e.target.value })} /></div>
                  <div><label className="label">Email Login</label><input className="input" type="email" required value={userForm.email} onChange={(e) => setUserForm({ ...userForm, email: e.target.value })} /></div>
                  <div><label className="label">Password Awal</label><input className="input" type="password" minLength={8} required value={userForm.password} onChange={(e) => setUserForm({ ...userForm, password: e.target.value })} /></div>
                  <div><label className="label">Peran (RBAC)</label><select className="select" value={userForm.role_id} onChange={(e) => setUserForm({ ...userForm, role_id: e.target.value })}>{roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></div>
                </div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-end" }}>
                  <div style={{ flex: "1 1 240px" }}><label className="label">Site / Cabang</label><select className="select" value={userForm.branch_id} onChange={(e) => setUserForm({ ...userForm, branch_id: e.target.value })}><option value="">Semua / Pusat</option>{branches.map((b) => <option key={b.id} value={b.id}>{b.code} - {b.name}</option>)}</select></div>
                  <button className="btn btn-primary" type="submit">Buat Akun</button>
                </div>
              </form>
            )}

            <div className="card table-wrap">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
                <h3 style={{ margin: 0 }}>Daftar Pengguna ({users.length})</h3>
                <select className="select" style={{ width: "auto", minWidth: 180 }} value={branchFilter} onChange={(e) => { setBranchFilter(e.target.value); void loadAll(e.target.value); }}>
                  <option value="">Semua Site / Cabang</option>
                  {branches.map((b) => <option key={b.id} value={b.id}>{b.code} - {b.name}</option>)}
                </select>
              </div>
              <table className="table">
                <thead><tr><th>Nama</th><th>Email</th><th>Site</th><th>Peran</th><th>Status</th><th>Aksi</th></tr></thead>
                <tbody>
                  {users.map((u) => {
                    const curRole = roles.find((r) => u.roles.includes(r.name));
                    return (
                      <tr key={u.id}>
                        <td><strong>{u.full_name}</strong></td>
                        <td>{u.email}</td>
                        <td>{u.branch_name || "Pusat"}</td>
                        <td>
                          {canManageUsers ? (
                            <select className="select" style={{ width: "auto", padding: "0.3rem 0.5rem", fontSize: "0.8rem" }} value={curRole?.id ?? ""} onChange={async (e) => {
                              await apiFetch(`/api/v1/users/${u.id}`, { method: "PATCH", body: JSON.stringify({ role_ids: e.target.value ? [e.target.value] : [] }) });
                              void loadAll();
                            }}>
                              {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                            </select>
                          ) : u.roles.join(", ")}
                        </td>
                        <td><StatusBadge status={u.status} /></td>
                        <td>{canManageUsers && u.id !== user?.id && (
                          <button className={`btn btn-sm ${u.status === "active" ? "btn-danger" : "btn-accent"}`} onClick={async () => {
                            await apiFetch(`/api/v1/users/${u.id}`, { method: "PATCH", body: JSON.stringify({ status: u.status === "active" ? "disabled" : "active" }) });
                            void loadAll();
                          }}>{u.status === "active" ? "Nonaktifkan" : "Aktifkan"}</button>
                        )}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === "api-keys" && (
          <div className="grid" style={{ gap: "1.1rem" }}>
            {canManageUsers && (
              <form className="card grid" style={{ gap: "0.9rem" }} onSubmit={async (e) => {
                e.preventDefault();
                setErr(null); setMsg(null); setCreatedRawKey(null);
                try {
                  const res = await apiFetch<{ raw_key: string }>("/api/v1/api-keys", {
                    method: "POST",
                    body: JSON.stringify({
                      name: keyForm.name.trim(),
                      division: keyForm.division,
                      branch_id: keyForm.branch_id || null,
                      expires_in_days: keyForm.expires_in_days ? Number(keyForm.expires_in_days) : null,
                      permissions: keyForm.permissions,
                    }),
                  });
                  setCreatedRawKey(res.raw_key);
                  setKeyForm((prev) => ({ ...prev, name: "" }));
                  void loadAll();
                } catch (e2) { setErr((e2 as Error).message); }
              }}>
                <div>
                  <h3 style={{ margin: "0 0 0.25rem" }}>Buat API Key (Per Divisi / Custom Permission)</h3>
                  <p style={{ margin: 0, fontSize: "0.83rem", color: "var(--text-muted)" }}>
                    API Key ini bisa dipakai untuk login langsung di halaman <strong>/login → tab API Key Divisi</strong> atau integrasi eksternal (`X-API-Key`).
                  </p>
                </div>
                <div className="grid grid-4">
                  <div><label className="label">Nama API Key</label><input className="input" required placeholder="Key Tim Keuangan JKT" value={keyForm.name} onChange={(e) => setKeyForm({ ...keyForm, name: e.target.value })} /></div>
                  <div>
                    <label className="label">Preset Divisi</label>
                    <select className="select" value={keyForm.division} onChange={(e) => applyDivisionPreset(e.target.value)}>
                      {divisions.map((d) => <option key={d.key} value={d.key}>{d.label}</option>)}
                      <option value="custom">Custom Permission</option>
                    </select>
                  </div>
                  <div>
                    <label className="label">Site / Cabang (Opsional)</label>
                    <select className="select" value={keyForm.branch_id} onChange={(e) => setKeyForm({ ...keyForm, branch_id: e.target.value })}>
                      <option value="">Semua Site</option>
                      {branches.map((b) => <option key={b.id} value={b.id}>{b.code} - {b.name}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="label">Masa Kadaluwarsa</label>
                    <select className="select" value={keyForm.expires_in_days} onChange={(e) => setKeyForm({ ...keyForm, expires_in_days: e.target.value })}>
                      <option value="7">7 Hari</option>
                      <option value="30">30 Hari</option>
                      <option value="90">90 Hari</option>
                      <option value="365">1 Tahun</option>
                      <option value="">Tidak pernah (Hati-hati)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <div className="label">Permission Aktif ({keyForm.permissions.length} dipilih - klik untuk custom)</div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(195px, 1fr))", gap: 6, maxHeight: 220, overflowY: "auto", padding: 10, border: "1px solid var(--border-subtle)", borderRadius: 10 }}>
                    {allPerms.map((p) => {
                      const checked = keyForm.permissions.includes(p.key);
                      return (
                        <label key={p.key} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: "0.78rem", cursor: "pointer" }}>
                          <input type="checkbox" checked={checked} onChange={() => togglePerm(p.key)} />
                          <span>{p.key}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
                <div><button type="submit" className="btn btn-primary">Generate API Key</button></div>
              </form>
            )}

            <div className="card table-wrap">
              <h3 style={{ marginTop: 0 }}>Daftar API Key ({apiKeys.length})</h3>
              <table className="table">
                <thead><tr><th>Nama</th><th>Prefix</th><th>Divisi</th><th>Izin</th><th>Site</th><th>Kadaluwarsa</th><th>Status</th><th>Aksi</th></tr></thead>
                <tbody>
                  {apiKeys.length === 0 ? <tr><td colSpan={8} style={{ color: "var(--text-muted)" }}>Belum ada API Key dibuat.</td></tr> : apiKeys.map((ak) => (
                    <tr key={ak.id}>
                      <td><strong>{ak.name}</strong></td>
                      <td><code>{ak.key_prefix}</code></td>
                      <td><span className="badge badge-blue">{ak.division}</span></td>
                      <td>{ak.permissions.length} izin</td>
                      <td>{ak.branch_name || "Semua"}</td>
                      <td style={{ fontSize: "0.8rem" }}>{ak.expires_at ? new Date(ak.expires_at).toLocaleDateString("id-ID") : "Selamanya"}</td>
                      <td><StatusBadge status={ak.status} /></td>
                      <td>{canManageUsers && ak.status === "active" && (
                        <button className="btn btn-sm btn-danger" onClick={async () => {
                          await apiFetch(`/api/v1/api-keys/${ak.id}/revoke`, { method: "POST" });
                          setMsg(`API key ${ak.name} dicabut.`);
                          void loadAll();
                        }}>Revoke</button>
                      )}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === "sites" && (
          <div className="card grid" style={{ gap: "0.9rem" }}>
            <h3 style={{ margin: 0 }}>Daftar Site / Cabang ({branches.length})</h3>
            {canManageOrg && (
              <form className="grid grid-4" onSubmit={async (e) => {
                e.preventDefault();
                await apiFetch("/api/v1/branches", { method: "POST", body: JSON.stringify({ ...branchForm, code: branchForm.code.toUpperCase() }) });
                setBranchForm({ code: "", name: "", city: "", country: "Indonesia" });
                setMsg("Site baru berhasil ditambahkan.");
                void loadAll();
              }}>
                <div><label className="label">Kode Site</label><input className="input" required placeholder="SBY" value={branchForm.code} onChange={(e) => setBranchForm({ ...branchForm, code: e.target.value })} /></div>
                <div><label className="label">Nama Site</label><input className="input" required placeholder="Site Surabaya" value={branchForm.name} onChange={(e) => setBranchForm({ ...branchForm, name: e.target.value })} /></div>
                <div><label className="label">Kota</label><input className="input" placeholder="Surabaya" value={branchForm.city} onChange={(e) => setBranchForm({ ...branchForm, city: e.target.value })} /></div>
                <div style={{ display: "flex", alignItems: "flex-end" }}><button className="btn btn-primary" type="submit" style={{ width: "100%" }}>Tambah Site</button></div>
              </form>
            )}
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Kode</th><th>Nama Site</th><th>Kota</th><th>Negara</th><th>Status</th></tr></thead>
                <tbody>
                  {branches.map((b) => (
                    <tr key={b.id}><td><strong>{b.code}</strong></td><td>{b.name}{b.is_headquarters ? " (HQ)" : ""}</td><td>{b.city || "-"}</td><td>{b.country || "-"}</td><td><StatusBadge status={b.status} /></td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
