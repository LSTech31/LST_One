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
  department_id: string | null;
  department_name: string | null;
  last_login_at: string | null;
}

interface RoleRow {
  id: string;
  name: string;
  description: string | null;
  permissions: string[];
}

interface BranchRow {
  id: string;
  code: string;
  name: string;
  city: string | null;
  country: string | null;
  is_headquarters: boolean;
  status: string;
}

export default function UsersPage() {
  const { user, hasPermission } = useAuth();
  const canManageUsers = hasPermission("users.manage");
  const canManageOrg = hasPermission("org.manage");

  const [users, setUsers] = useState<UserRow[]>([]);
  const [roles, setRoles] = useState<RoleRow[]>([]);
  const [branches, setBranches] = useState<BranchRow[]>([]);
  const [branchFilter, setBranchFilter] = useState<string>("");

  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const [userForm, setUserForm] = useState({
    full_name: "",
    email: "",
    password: "",
    role_id: "",
    branch_id: "",
  });

  const [branchForm, setBranchForm] = useState({
    code: "",
    name: "",
    city: "",
    country: "Indonesia",
  });

  const loadAll = async (filterBranchId = branchFilter) => {
    try {
      const qs = filterBranchId ? `?branch_id=${encodeURIComponent(filterBranchId)}` : "";
      const [u, r, b] = await Promise.all([
        apiFetch<UserRow[]>(`/api/v1/users${qs}`),
        apiFetch<RoleRow[]>("/api/v1/roles"),
        apiFetch<BranchRow[]>("/api/v1/branches"),
      ]);
      setUsers(u);
      setRoles(r);
      setBranches(b);
      if (r.length > 0 && !userForm.role_id) {
        const defaultRole = r.find((x) => x.name === "Employee") ?? r[0];
        setUserForm((prev) => ({ ...prev, role_id: defaultRole.id }));
      }
      if (b.length > 0 && !userForm.branch_id) {
        setUserForm((prev) => ({ ...prev, branch_id: b[0].id }));
      }
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  useEffect(() => {
    if (user) void loadAll();
  }, [user]);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    setMsg(null);
    if (userForm.full_name.trim().length < 2) {
      setErr("Nama lengkap minimal 2 karakter.");
      return;
    }
    if (!isValidEmail(userForm.email)) {
      setErr("Masukkan format email yang valid (contoh: staff@perusahaan.com).");
      return;
    }
    if (userForm.password.length < 8) {
      setErr("Password minimal 8 karakter.");
      return;
    }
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
      setUserForm((prev) => ({ ...prev, full_name: "", email: "", password: "" }));
      setMsg("Akun pengguna baru berhasil dibuat dan siap digunakan untuk login.");
      void loadAll();
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  const handleCreateBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    setMsg(null);
    if (!branchForm.code.trim() || !branchForm.name.trim()) {
      setErr("Kode dan nama site/cabang wajib diisi.");
      return;
    }
    try {
      await apiFetch("/api/v1/branches", {
        method: "POST",
        body: JSON.stringify({
          code: branchForm.code.trim().toUpperCase(),
          name: branchForm.name.trim(),
          city: branchForm.city.trim() || null,
          country: branchForm.country.trim() || null,
        }),
      });
      setBranchForm({ code: "", name: "", city: "", country: "Indonesia" });
      setMsg("Site / cabang baru berhasil ditambahkan.");
      void loadAll();
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  const handleToggleStatus = async (u: UserRow) => {
    setErr(null);
    setMsg(null);
    const nextStatus = u.status === "active" ? "disabled" : "active";
    try {
      await apiFetch(`/api/v1/users/${u.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: nextStatus }),
      });
      setMsg(`Status ${u.email} diubah menjadi ${nextStatus}.`);
      void loadAll();
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  const handleChangeRole = async (u: UserRow, roleId: string) => {
    setErr(null);
    setMsg(null);
    try {
      await apiFetch(`/api/v1/users/${u.id}`, {
        method: "PATCH",
        body: JSON.stringify({ role_ids: roleId ? [roleId] : [] }),
      });
      setMsg(`Peran untuk ${u.email} berhasil diperbarui.`);
      void loadAll();
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  return (
    <AppShell
      title="Manajemen Pengguna & Site"
      subtitle="Buat akun login terpisah untuk setiap tim, peran (RBAC), dan cabang/site operasional"
    >
      <div className="grid" style={{ gap: "1.25rem" }}>
        {msg && <div className="alert alert-success">{msg}</div>}
        {err && <div className="alert alert-error">{err}</div>}

        {canManageUsers && (
          <form onSubmit={handleCreateUser} noValidate className="card grid" style={{ gap: "0.9rem" }}>
            <h3 style={{ margin: 0 }}>Tambah Akun Pengguna Baru</h3>
            <div className="grid grid-4">
              <div>
                <label className="label">Nama Lengkap</label>
                <input
                  className="input"
                  required
                  placeholder="Siti Aminah"
                  value={userForm.full_name}
                  onChange={(e) => setUserForm({ ...userForm, full_name: e.target.value })}
                />
              </div>
              <div>
                <label className="label">Email Login</label>
                <input
                  className="input"
                  type="email"
                  required
                  placeholder="siti@perusahaan.com"
                  value={userForm.email}
                  onChange={(e) => setUserForm({ ...userForm, email: e.target.value })}
                />
              </div>
              <div>
                <label className="label">Password Awal (min. 8)</label>
                <input
                  className="input"
                  type="password"
                  minLength={8}
                  required
                  placeholder="••••••••"
                  value={userForm.password}
                  onChange={(e) => setUserForm({ ...userForm, password: e.target.value })}
                />
              </div>
              <div>
                <label className="label">Peran (RBAC)</label>
                <select
                  className="select"
                  value={userForm.role_id}
                  onChange={(e) => setUserForm({ ...userForm, role_id: e.target.value })}
                >
                  {roles.map((r) => (
                    <option key={r.id} value={r.id}>{r.name}</option>
                  ))}
                </select>
              </div>
            </div>
            <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap", alignItems: "flex-end" }}>
              <div style={{ flex: "1 1 240px" }}>
                <label className="label">Site / Cabang</label>
                <select
                  className="select"
                  value={userForm.branch_id}
                  onChange={(e) => setUserForm({ ...userForm, branch_id: e.target.value })}
                >
                  <option value="">Semua / Pusat</option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>{b.code} - {b.name}</option>
                  ))}
                </select>
              </div>
              <button className="btn btn-primary" type="submit">
                Buat Akun Pengguna
              </button>
            </div>
          </form>
        )}

        <div className="card table-wrap">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.75rem", flexWrap: "wrap", marginBottom: "0.85rem" }}>
            <h3 style={{ margin: 0 }}>Daftar Pengguna ({users.length})</h3>
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
              <label className="label" style={{ margin: 0 }}>Filter Site:</label>
              <select
                className="select"
                style={{ width: "auto", minWidth: 180 }}
                value={branchFilter}
                onChange={(e) => {
                  const val = e.target.value;
                  setBranchFilter(val);
                  void loadAll(val);
                }}
              >
                <option value="">Semua Site / Cabang</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>{b.code} - {b.name}</option>
                ))}
              </select>
            </div>
          </div>

          <table className="table">
            <thead>
              <tr>
                <th>Nama</th>
                <th>Email</th>
                <th>Site / Cabang</th>
                <th>Peran (RBAC)</th>
                <th>Status</th>
                <th>Login Terakhir</th>
                {canManageUsers && <th>Aksi</th>}
              </tr>
            </thead>
            <tbody>
              {users.length === 0 ? (
                <tr><td colSpan={7} style={{ color: "var(--text-muted)" }}>Belum ada pengguna pada filter ini.</td></tr>
              ) : users.map((u) => {
                const currentRole = roles.find((r) => u.roles.includes(r.name));
                return (
                  <tr key={u.id}>
                    <td><strong>{u.full_name}</strong></td>
                    <td>{u.email}</td>
                    <td>{u.branch_name || "Pusat / Umum"}</td>
                    <td>
                      {canManageUsers ? (
                        <select
                          className="select"
                          style={{ width: "auto", minWidth: 150, padding: "0.3rem 0.5rem", fontSize: "0.8rem" }}
                          value={currentRole?.id ?? ""}
                          onChange={(e) => void handleChangeRole(u, e.target.value)}
                        >
                          {roles.map((r) => (
                            <option key={r.id} value={r.id}>{r.name}</option>
                          ))}
                        </select>
                      ) : (
                        u.roles.join(", ") || "-"
                      )}
                    </td>
                    <td><StatusBadge status={u.status} /></td>
                    <td style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>
                      {u.last_login_at ? new Date(u.last_login_at).toLocaleString("id-ID") : "Belum pernah"}
                    </td>
                    {canManageUsers && (
                      <td>
                        {u.id !== user?.id && (
                          <button
                            className={`btn btn-sm ${u.status === "active" ? "btn-danger" : "btn-accent"}`}
                            onClick={() => void handleToggleStatus(u)}
                          >
                            {u.status === "active" ? "Nonaktifkan" : "Aktifkan"}
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <section className="card grid" style={{ gap: "0.9rem" }}>
          <h3 style={{ margin: 0 }}>Daftar Site / Cabang ({branches.length})</h3>
          {canManageOrg && (
            <form onSubmit={handleCreateBranch} className="grid grid-4">
              <div><label className="label">Kode Site</label><input className="input" required placeholder="SBY" value={branchForm.code} onChange={(e) => setBranchForm({ ...branchForm, code: e.target.value })} /></div>
              <div><label className="label">Nama Site / Cabang</label><input className="input" required placeholder="Site Surabaya" value={branchForm.name} onChange={(e) => setBranchForm({ ...branchForm, name: e.target.value })} /></div>
              <div><label className="label">Kota</label><input className="input" placeholder="Surabaya" value={branchForm.city} onChange={(e) => setBranchForm({ ...branchForm, city: e.target.value })} /></div>
              <div style={{ display: "flex", alignItems: "flex-end" }}><button className="btn btn-primary" type="submit" style={{ width: "100%" }}>Tambah Site</button></div>
            </form>
          )}
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Kode</th><th>Nama Site</th><th>Kota</th><th>Negara</th><th>Status</th></tr></thead>
              <tbody>
                {branches.map((b) => (
                  <tr key={b.id}>
                    <td><strong>{b.code}</strong></td>
                    <td>{b.name}{b.is_headquarters ? " (HQ)" : ""}</td>
                    <td>{b.city || "-"}</td>
                    <td>{b.country || "-"}</td>
                    <td><StatusBadge status={b.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
