"use client";

import React, { useEffect, useMemo, useState } from "react";
import { AppShell, StatusBadge } from "@/components/AppShell";
import { apiFetch, formatMoney } from "@/lib/api";
import { useAuth } from "@/lib/auth";

interface Asset { id: string; asset_tag: string; name: string; category: string; vendor_id: string | null; custodian_id: string | null; purchase_cost: string; accumulated_depreciation: string; currency: string; status: string; }
interface Vendor { id: string; code: string; name: string; }
interface UserOption { id: string; full_name: string; email: string; }

export default function AssetsPage() {
  const { user, organization } = useAuth();
  const [items, setItems] = useState<Asset[]>([]);
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [users, setUsers] = useState<UserOption[]>([]);
  const [showCreate, setShowCreate] = useState(false);
  const [assignModal, setAssignModal] = useState<Asset | null>(null);
  const [assignUserId, setAssignUserId] = useState("");
  const [assignLocation, setAssignLocation] = useState("");
  const [form, setForm] = useState({ asset_tag: "", name: "", category: "IT", vendor_id: "", purchase_cost: "1200000", useful_life_months: 36, location: "" });
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = async () => {
    try {
      const [a, v, u] = await Promise.all([
        apiFetch<Asset[]>("/api/v1/assets"),
        apiFetch<Vendor[]>("/api/v1/vendors").catch(() => []),
        apiFetch<UserOption[]>("/api/v1/users").catch(() => []),
      ]);
      setItems(a);
      setVendors(v);
      setUsers(u);
      if (u.length > 0 && !assignUserId) setAssignUserId(u[0].id);
    } catch (e) { setErr((e as Error).message); }
  };

  useEffect(() => {
    if (user) void load();
  }, [user]);

  const vendorMap = useMemo(() => Object.fromEntries(vendors.map((v) => [v.id, v.name])), [vendors]);
  const userMap = useMemo(() => Object.fromEntries(users.map((u) => [u.id, u.full_name])), [users]);

  return (
    <AppShell
      title="Manajemen Aset"
      subtitle="Registrasi aset terhubung ke Pemasok & Pemegang (Custodian) serta penyusutan garis lurus"
      actions={<button type="button" className="btn btn-primary btn-sm" onClick={() => setShowCreate(true)}>+ Tambah Aset</button>}
    >
      <div className="grid" style={{ gap: "1.1rem" }}>
        {msg && <div className="alert alert-success">{msg}</div>}
        {err && <div className="alert alert-error">{err}</div>}

        <div className="card table-wrap">
          <table className="table">
            <thead><tr><th>Tag</th><th>Nama</th><th>Kategori</th><th>Pemasok</th><th>Pemegang</th><th>Nilai</th><th>Akum. Dep.</th><th>Status</th><th>Aksi</th></tr></thead>
            <tbody>
              {items.length === 0 ? <tr><td colSpan={9} style={{ color: "var(--text-muted)" }}>Belum ada aset terdaftar.</td></tr> : items.map((a) => (
                <tr key={a.id}>
                  <td><strong>{a.asset_tag}</strong></td>
                  <td>{a.name}</td>
                  <td>{a.category}</td>
                  <td>{a.vendor_id ? vendorMap[a.vendor_id] ?? "-" : "-"}</td>
                  <td>{a.custodian_id ? userMap[a.custodian_id] ?? "-" : "-"}</td>
                  <td>{formatMoney(a.purchase_cost, a.currency)}</td>
                  <td>{formatMoney(a.accumulated_depreciation, a.currency)}</td>
                  <td><StatusBadge status={a.status} /></td>
                  <td style={{ display: "flex", gap: 4 }}>
                    <button className="btn btn-sm" onClick={() => setAssignModal(a)}>Assign</button>
                    <button className="btn btn-sm btn-accent" onClick={async () => {
                      try {
                        await apiFetch(`/api/v1/assets/${a.id}/depreciate`, { method: "POST" });
                        setMsg(`Penyusutan bulanan ${a.asset_tag} terposting ke jurnal GL.`);
                        void load();
                      } catch (e) { setErr((e as Error).message); }
                    }}>Dep.</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {showCreate && (
        <div role="dialog" aria-modal="true" style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,0.55)", display: "flex", alignItems: "center", justifyContent: "center", padding: "1rem", zIndex: 100 }}>
          <form className="card grid" style={{ width: "100%", maxWidth: 480, gap: "0.9rem" }} onSubmit={async (e) => {
            e.preventDefault();
            setErr(null);
            try {
              await apiFetch("/api/v1/assets", {
                method: "POST",
                body: JSON.stringify({ ...form, vendor_id: form.vendor_id || null, currency: organization?.base_currency ?? "IDR" }),
              });
              setForm({ asset_tag: "", name: "", category: "IT", vendor_id: "", purchase_cost: "1200000", useful_life_months: 36, location: "" });
              setShowCreate(false);
              setMsg("Aset berhasil didaftarkan.");
              void load();
            } catch (e2) { setErr((e2 as Error).message); }
          }}>
            <h3 style={{ margin: 0 }}>Tambah Aset Baru</h3>
            <div className="grid grid-2">
              <div><label className="label">Asset Tag</label><input className="input" required placeholder="AST-001" value={form.asset_tag} onChange={(e) => setForm({ ...form, asset_tag: e.target.value })} /></div>
              <div><label className="label">Kategori</label><input className="input" required value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} /></div>
            </div>
            <div><label className="label">Nama Aset</label><input className="input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
            <div>
              <label className="label">Pemasok (Opsional)</label>
              <select className="select" value={form.vendor_id} onChange={(e) => setForm({ ...form, vendor_id: e.target.value })}>
                <option value="">-- Pilih Pemasok --</option>
                {vendors.map((v) => <option key={v.id} value={v.id}>{v.code} - {v.name}</option>)}
              </select>
            </div>
            <div className="grid grid-2">
              <div><label className="label">Harga Perolehan</label><input className="input" type="number" min={0} step="0.01" value={form.purchase_cost} onChange={(e) => setForm({ ...form, purchase_cost: e.target.value })} /></div>
              <div><label className="label">Umur Manfaat (bulan)</label><input className="input" type="number" min={1} value={form.useful_life_months} onChange={(e) => setForm({ ...form, useful_life_months: Number(e.target.value) })} /></div>
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" className="btn" onClick={() => setShowCreate(false)}>Batal</button>
              <button type="submit" className="btn btn-primary">Simpan Aset</button>
            </div>
          </form>
        </div>
      )}

      {assignModal && (
        <div role="dialog" aria-modal="true" style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,0.55)", display: "flex", alignItems: "center", justifyContent: "center", padding: "1rem", zIndex: 100 }}>
          <form className="card grid" style={{ width: "100%", maxWidth: 420, gap: "0.9rem" }} onSubmit={async (e) => {
            e.preventDefault();
            try {
              await apiFetch(`/api/v1/assets/${assignModal.id}/assign`, {
                method: "POST",
                body: JSON.stringify({ custodian_id: assignUserId, location: assignLocation || null }),
              });
              setAssignModal(null);
              setMsg(`Aset ${assignModal.asset_tag} berhasil di-assign.`);
              void load();
            } catch (e2) { setErr((e2 as Error).message); }
          }}>
            <h3 style={{ margin: 0 }}>Assign Aset: {assignModal.asset_tag}</h3>
            <div>
              <label className="label">Pemegang (User)</label>
              <select className="select" required value={assignUserId} onChange={(e) => setAssignUserId(e.target.value)}>
                {users.map((u) => <option key={u.id} value={u.id}>{u.full_name} ({u.email})</option>)}
              </select>
            </div>
            <div><label className="label">Lokasi Penempatan</label><input className="input" placeholder="Kantor Jakarta Lt. 2" value={assignLocation} onChange={(e) => setAssignLocation(e.target.value)} /></div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" className="btn" onClick={() => setAssignModal(null)}>Batal</button>
              <button type="submit" className="btn btn-primary">Simpan</button>
            </div>
          </form>
        </div>
      )}
    </AppShell>
  );
}
