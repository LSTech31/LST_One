"use client";

import React, { useEffect, useMemo, useState } from "react";
import { AppShell, StatusBadge } from "@/components/AppShell";
import { apiFetch, formatMoney } from "@/lib/api";
import { useAuth } from "@/lib/auth";

interface PR { id: string; number: string; title: string; estimated_total: string; currency: string; status: string; }
interface PO { id: string; vendor_id: string; number: string; order_date: string; total_amount: string; currency: string; status: string; }
interface GRN { id: string; purchase_order_id: string; warehouse_id: string; number: string; received_date: string; journal_entry_id: string | null; }
interface Vendor { id: string; code: string; name: string; }
interface Product { id: string; sku: string; name: string; unit_cost: string; default_vendor_id?: string | null; }
interface Warehouse { id: string; code: string; name: string; }

export default function ProcurementPage() {
  const { user, organization } = useAuth();
  const [tab, setTab] = useState<"orders" | "requests" | "receipts">("orders");
  const [prs, setPrs] = useState<PR[]>([]);
  const [pos, setPos] = useState<PO[]>([]);
  const [grns, setGrns] = useState<GRN[]>([]);
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);

  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const [prModal, setPrModal] = useState(false);
  const [prForm, setPrForm] = useState({ title: "", estimated_total: "500000", notes: "" });

  const [poModal, setPoModal] = useState(false);
  const [poForm, setPoForm] = useState({
    vendor_id: "",
    purchase_request_id: "",
    product_id: "",
    description: "",
    quantity: "1",
    unit_cost: "0",
    order_date: "2026-12-30",
  });

  const [grnModal, setGrnModal] = useState<PO | null>(null);
  const [grnWhId, setGrnWhId] = useState("");
  const [grnDate, setGrnDate] = useState("2026-12-30");

  const load = async () => {
    try {
      const [r, o, g, v, p, w] = await Promise.all([
        apiFetch<PR[]>("/api/v1/procurement/requests"),
        apiFetch<PO[]>("/api/v1/procurement/orders"),
        apiFetch<GRN[]>("/api/v1/procurement/receipts"),
        apiFetch<Vendor[]>("/api/v1/vendors").catch(() => []),
        apiFetch<Product[]>("/api/v1/inventory/products").catch(() => []),
        apiFetch<Warehouse[]>("/api/v1/inventory/warehouses").catch(() => []),
      ]);
      setPrs(r);
      setPos(o);
      setGrns(g);
      setVendors(v);
      setProducts(p);
      setWarehouses(w);
      if (v.length > 0 && !poForm.vendor_id) setPoForm((prev) => ({ ...prev, vendor_id: v[0].id }));
      if (w.length > 0 && !grnWhId) setGrnWhId(w[0].id);
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  useEffect(() => {
    if (user) void load();
  }, [user]);

  const vendorMap = useMemo(() => Object.fromEntries(vendors.map((v) => [v.id, v.name])), [vendors]);
  const poMap = useMemo(() => Object.fromEntries(pos.map((o) => [o.id, o.number])), [pos]);
  const whMap = useMemo(() => Object.fromEntries(warehouses.map((w) => [w.id, `${w.code} - ${w.name}`])), [warehouses]);

  const handleProductPick = (productId: string) => {
    const prod = products.find((p) => p.id === productId);
    setPoForm((prev) => ({
      ...prev,
      product_id: productId,
      description: prod ? `${prod.sku} - ${prod.name}` : prev.description,
      unit_cost: prod ? prod.unit_cost : prev.unit_cost,
      vendor_id: prod?.default_vendor_id || prev.vendor_id,
    }));
  };

  return (
    <AppShell
      title="Pengadaan (Procurement)"
      subtitle="PR, PO terhubung ke Pemasok & Produk, serta GRN otomatis menambah stok gudang & jurnal AP"
      actions={
        <>
          <button type="button" className="btn btn-sm" onClick={() => setPrModal(true)}>+ Buat PR</button>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setPoModal(true)}>+ Buat PO</button>
        </>
      }
    >
      <div className="grid" style={{ gap: "1.1rem" }}>
        {msg && <div className="alert alert-success">{msg}</div>}
        {err && <div className="alert alert-error">{err}</div>}

        <div className="grid grid-3">
          <div className="card"><div className="label">Purchase Requests</div><div style={{ fontSize: "1.4rem", fontWeight: 700 }}>{prs.length}</div></div>
          <div className="card"><div className="label">Purchase Orders</div><div style={{ fontSize: "1.4rem", fontWeight: 700 }}>{pos.length}</div></div>
          <div className="card"><div className="label">Goods Receipts (GRN)</div><div style={{ fontSize: "1.4rem", fontWeight: 700 }}>{grns.length}</div></div>
        </div>

        <div className="card" style={{ padding: "0.5rem", display: "flex", gap: "0.4rem", flexWrap: "wrap" }}>
          <button className={`btn btn-sm ${tab === "orders" ? "btn-primary" : ""}`} onClick={() => setTab("orders")}>Purchase Orders ({pos.length})</button>
          <button className={`btn btn-sm ${tab === "requests" ? "btn-primary" : ""}`} onClick={() => setTab("requests")}>Purchase Requests ({prs.length})</button>
          <button className={`btn btn-sm ${tab === "receipts" ? "btn-primary" : ""}`} onClick={() => setTab("receipts")}>Goods Receipts ({grns.length})</button>
        </div>

        {tab === "orders" && (
          <div className="card table-wrap">
            <table className="table">
              <thead><tr><th>Nomor PO</th><th>Pemasok</th><th>Tanggal</th><th>Total</th><th>Status</th><th>Aksi</th></tr></thead>
              <tbody>
                {pos.length === 0 ? <tr><td colSpan={6} style={{ color: "var(--text-muted)" }}>Belum ada PO. Klik + Buat PO untuk membuat pesanan ke pemasok.</td></tr> : pos.map((o) => (
                  <tr key={o.id}>
                    <td><strong>{o.number}</strong></td>
                    <td>{vendorMap[o.vendor_id] ?? o.vendor_id}</td>
                    <td>{o.order_date}</td>
                    <td>{formatMoney(o.total_amount, o.currency)}</td>
                    <td><StatusBadge status={o.status} /></td>
                    <td style={{ display: "flex", gap: 6 }}>
                      {o.status === "draft" && (
                        <button className="btn btn-sm btn-primary" onClick={async () => {
                          await apiFetch(`/api/v1/procurement/orders/${o.id}/approve`, { method: "POST" });
                          setMsg(`PO ${o.number} disetujui.`);
                          void load();
                        }}>Approve</button>
                      )}
                      {(o.status === "approved" || o.status === "issued") && (
                        <button className="btn btn-sm btn-accent" onClick={() => setGrnModal(o)}>Terima Barang (GRN)</button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === "requests" && (
          <div className="card table-wrap">
            <table className="table">
              <thead><tr><th>Nomor PR</th><th>Judul</th><th>Estimasi</th><th>Status</th><th>Aksi</th></tr></thead>
              <tbody>
                {prs.length === 0 ? <tr><td colSpan={5} style={{ color: "var(--text-muted)" }}>Belum ada Purchase Request.</td></tr> : prs.map((r) => (
                  <tr key={r.id}>
                    <td><strong>{r.number}</strong></td>
                    <td>{r.title}</td>
                    <td>{formatMoney(r.estimated_total, r.currency)}</td>
                    <td><StatusBadge status={r.status} /></td>
                    <td>{r.status === "pending" && <button className="btn btn-sm btn-primary" onClick={async () => {
                      await apiFetch(`/api/v1/procurement/requests/${r.id}/approve`, { method: "POST" });
                      setMsg(`PR ${r.number} disetujui.`);
                      void load();
                    }}>Approve</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === "receipts" && (
          <div className="card table-wrap">
            <table className="table">
              <thead><tr><th>Nomor GRN</th><th>PO</th><th>Gudang</th><th>Tanggal Terima</th><th>Jurnal GL</th></tr></thead>
              <tbody>
                {grns.length === 0 ? <tr><td colSpan={5} style={{ color: "var(--text-muted)" }}>Belum ada penerimaan barang.</td></tr> : grns.map((g) => (
                  <tr key={g.id}>
                    <td><strong>{g.number}</strong></td>
                    <td>{poMap[g.purchase_order_id] ?? g.purchase_order_id}</td>
                    <td>{whMap[g.warehouse_id] ?? g.warehouse_id}</td>
                    <td>{g.received_date}</td>
                    <td>{g.journal_entry_id ? <span className="badge badge-green">Terposting</span> : "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {prModal && (
        <div role="dialog" aria-modal="true" style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,0.55)", display: "flex", alignItems: "center", justifyContent: "center", padding: "1rem", zIndex: 100 }}>
          <form className="card grid" style={{ width: "100%", maxWidth: 440, gap: "0.9rem" }} onSubmit={async (e) => {
            e.preventDefault();
            setErr(null);
            try {
              await apiFetch("/api/v1/procurement/requests", {
                method: "POST",
                body: JSON.stringify({ ...prForm, currency: organization?.base_currency ?? "IDR" }),
              });
              setPrForm({ title: "", estimated_total: "500000", notes: "" });
              setPrModal(false);
              setMsg("Purchase Request berhasil dibuat.");
              void load();
            } catch (e2) { setErr((e2 as Error).message); }
          }}>
            <h3 style={{ margin: 0 }}>Buat Purchase Request (PR)</h3>
            <div><label className="label">Judul Pengajuan</label><input className="input" required placeholder="Pembelian monitor kantor" value={prForm.title} onChange={(e) => setPrForm({ ...prForm, title: e.target.value })} /></div>
            <div><label className="label">Estimasi Biaya</label><input className="input" type="number" min={0} step="0.01" value={prForm.estimated_total} onChange={(e) => setPrForm({ ...prForm, estimated_total: e.target.value })} /></div>
            <div><label className="label">Catatan</label><input className="input" value={prForm.notes} onChange={(e) => setPrForm({ ...prForm, notes: e.target.value })} /></div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" className="btn" onClick={() => setPrModal(false)}>Batal</button>
              <button type="submit" className="btn btn-primary">Simpan PR</button>
            </div>
          </form>
        </div>
      )}

      {poModal && (
        <div role="dialog" aria-modal="true" style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,0.55)", display: "flex", alignItems: "center", justifyContent: "center", padding: "1rem", zIndex: 100 }}>
          <form className="card grid" style={{ width: "100%", maxWidth: 520, gap: "0.9rem" }} onSubmit={async (e) => {
            e.preventDefault();
            setErr(null);
            try {
              await apiFetch("/api/v1/procurement/orders", {
                method: "POST",
                body: JSON.stringify({
                  vendor_id: poForm.vendor_id,
                  purchase_request_id: poForm.purchase_request_id || null,
                  order_date: poForm.order_date,
                  currency: organization?.base_currency ?? "IDR",
                  lines: [{
                    product_id: poForm.product_id || null,
                    description: poForm.description || "Barang pesanan",
                    quantity: poForm.quantity,
                    unit_cost: poForm.unit_cost,
                  }],
                }),
              });
              setPoModal(false);
              setMsg("Purchase Order berhasil dibuat.");
              void load();
            } catch (e2) { setErr((e2 as Error).message); }
          }}>
            <h3 style={{ margin: 0 }}>Buat Purchase Order (PO)</h3>
            <div>
              <label className="label">Produk (otomatis mengisi harga &amp; pemasok default)</label>
              <select className="select" value={poForm.product_id} onChange={(e) => handleProductPick(e.target.value)}>
                <option value="">-- Pilih Produk (opsional) --</option>
                {products.map((p) => <option key={p.id} value={p.id}>{p.sku} - {p.name}</option>)}
              </select>
            </div>
            <div className="grid grid-2">
              <div>
                <label className="label">Pemasok (Wajib)</label>
                <select className="select" required value={poForm.vendor_id} onChange={(e) => setPoForm({ ...poForm, vendor_id: e.target.value })}>
                  <option value="">-- Pilih Pemasok --</option>
                  {vendors.map((v) => <option key={v.id} value={v.id}>{v.code} - {v.name}</option>)}
                </select>
              </div>
              <div><label className="label">Tanggal Order</label><input className="input" type="date" required value={poForm.order_date} onChange={(e) => setPoForm({ ...poForm, order_date: e.target.value })} /></div>
            </div>
            <div><label className="label">Deskripsi Item</label><input className="input" required value={poForm.description} onChange={(e) => setPoForm({ ...poForm, description: e.target.value })} /></div>
            <div className="grid grid-2">
              <div><label className="label">Jumlah (Qty)</label><input className="input" type="number" min="0.01" step="any" required value={poForm.quantity} onChange={(e) => setPoForm({ ...poForm, quantity: e.target.value })} /></div>
              <div><label className="label">Harga Satuan</label><input className="input" type="number" min="0" step="0.01" required value={poForm.unit_cost} onChange={(e) => setPoForm({ ...poForm, unit_cost: e.target.value })} /></div>
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" className="btn" onClick={() => setPoModal(false)}>Batal</button>
              <button type="submit" className="btn btn-primary">Simpan PO</button>
            </div>
          </form>
        </div>
      )}

      {grnModal && (
        <div role="dialog" aria-modal="true" style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,0.55)", display: "flex", alignItems: "center", justifyContent: "center", padding: "1rem", zIndex: 100 }}>
          <form className="card grid" style={{ width: "100%", maxWidth: 420, gap: "0.9rem" }} onSubmit={async (e) => {
            e.preventDefault();
            setErr(null);
            try {
              await apiFetch("/api/v1/procurement/receipts", {
                method: "POST",
                body: JSON.stringify({
                  purchase_order_id: grnModal.id,
                  warehouse_id: grnWhId,
                  received_date: grnDate,
                }),
              });
              setGrnModal(null);
              setMsg(`Barang untuk ${grnModal.number} diterima! Stok gudang & jurnal GL otomatis diperbarui.`);
              void load();
            } catch (e2) { setErr((e2 as Error).message); }
          }}>
            <h3 style={{ margin: 0 }}>Terima Barang (GRN): {grnModal.number}</h3>
            <div>
              <label className="label">Gudang Tujuan</label>
              <select className="select" required value={grnWhId} onChange={(e) => setGrnWhId(e.target.value)}>
                <option value="">-- Pilih Gudang --</option>
                {warehouses.map((w) => <option key={w.id} value={w.id}>{w.code} - {w.name}</option>)}
              </select>
            </div>
            <div><label className="label">Tanggal Terima</label><input className="input" type="date" required value={grnDate} onChange={(e) => setGrnDate(e.target.value)} /></div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" className="btn" onClick={() => setGrnModal(null)}>Batal</button>
              <button type="submit" className="btn btn-accent">Konfirmasi Terima Barang</button>
            </div>
          </form>
        </div>
      )}
    </AppShell>
  );
}
