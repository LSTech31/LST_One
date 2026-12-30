"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AppShell, StatusBadge } from "@/components/AppShell";
import { apiFetch, formatMoney } from "@/lib/api";
import { useAuth } from "@/lib/auth";

type InventoryTab = "overview" | "items" | "low-stock" | "locations" | "warehouses";

interface InventoryItem {
  product_id: string;
  sku: string;
  name: string;
  default_vendor_id: string | null;
  vendor_name: string | null;
  category_name: string;
  unit_of_measure: string;
  min_stock: number;
  location: string;
  on_hand: string;
  is_low_stock: boolean;
  unit_cost: string;
  sale_price: string;
  currency: string;
  total_value: string;
  status: string;
}

interface ValuationResponse {
  currency: string;
  total_items: number;
  total_stock: string;
  low_stock_count: number;
  total_categories: number;
  categories: string[];
  total_value: string;
  items: InventoryItem[];
}

interface WarehouseRow {
  id: string;
  code: string;
  name: string;
  location: string | null;
  status: string;
}

interface MovementRow {
  id: string;
  product_id: string;
  warehouse_id: string;
  movement_type: string;
  quantity: string;
  unit_cost: string;
  reference_type: string | null;
  reason: string | null;
}

interface VendorOption {
  id: string;
  code: string;
  name: string;
}

const EMPTY_FORM = {
  sku: "",
  name: "",
  default_vendor_id: "",
  category_name: "Umum",
  unit_of_measure: "pcs",
  min_stock: "5",
  initial_quantity: "0",
  unit_cost: "0",
  sale_price: "0",
  location: "",
};

function qtyNum(val: string | number): number {
  const n = typeof val === "string" ? Number.parseFloat(val) : val;
  return Number.isFinite(n) ? n : 0;
}

export default function InventoryPage() {
  const { user, organization, hasPermission } = useAuth();
  const canWrite = hasPermission("inventory.write");

  const [activeTab, setActiveTab] = useState<InventoryTab>("items");
  const [data, setData] = useState<ValuationResponse | null>(null);
  const [warehouses, setWarehouses] = useState<WarehouseRow[]>([]);
  const [movements, setMovements] = useState<MovementRow[]>([]);
  const [vendors, setVendors] = useState<VendorOption[]>([]);

  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "safe" | "low" | "out">("all");
  const [sortBy, setSortBy] = useState<"name" | "sku" | "category_name" | "on_hand" | "location">("name");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");

  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [showItemModal, setShowItemModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);

  const [stockModal, setStockModal] = useState<InventoryItem | null>(null);
  const [stockMode, setStockMode] = useState<"in" | "out">("in");
  const [stockAmount, setStockAmount] = useState("1");
  const [stockReason, setStockReason] = useState("");
  const [stockWarehouseId, setStockWarehouseId] = useState("");

  const [whForm, setWhForm] = useState({ code: "", name: "", location: "" });

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((prev) => (prev === msg ? null : prev)), 3200);
  };

  const loadAll = useCallback(async () => {
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set("search", search.trim());
      if (categoryFilter) qs.set("category", categoryFilter);
      const [valRes, whRes, movRes, vendRes] = await Promise.all([
        apiFetch<ValuationResponse>(`/api/v1/inventory/valuation?${qs.toString()}`),
        apiFetch<WarehouseRow[]>("/api/v1/inventory/warehouses"),
        apiFetch<MovementRow[]>("/api/v1/inventory/movements"),
        apiFetch<VendorOption[]>("/api/v1/vendors").catch(() => []),
      ]);
      setData(valRes);
      setWarehouses(whRes);
      setMovements(movRes);
      setVendors(vendRes);
      if (whRes.length > 0 && !stockWarehouseId) {
        setStockWarehouseId(whRes[0].id);
      }
    } catch (err) {
      setError((err as Error).message);
    }
  }, [search, categoryFilter, stockWarehouseId]);

  useEffect(() => {
    if (user) void loadAll();
  }, [user, loadAll]);

  const items = data?.items ?? [];

  const filteredItems = useMemo(() => {
    const filtered = items.filter((item) => {
      const q = qtyNum(item.on_hand);
      if (statusFilter === "out") return q === 0;
      if (statusFilter === "low") return item.is_low_stock && q > 0;
      if (statusFilter === "safe") return !item.is_low_stock;
      return true;
    });
    return [...filtered].sort((a, b) => {
      const cmp =
        sortBy === "on_hand"
          ? qtyNum(a.on_hand) - qtyNum(b.on_hand)
          : String(a[sortBy] ?? "").localeCompare(String(b[sortBy] ?? ""), "id");
      return sortDir === "asc" ? cmp : -cmp;
    });
  }, [items, statusFilter, sortBy, sortDir]);

  const lowStockItems = useMemo(() => items.filter((i) => i.is_low_stock), [items]);
  const outOfStockCount = useMemo(() => items.filter((i) => qtyNum(i.on_hand) === 0).length, [items]);

  const categorySummary = useMemo(() => {
    const map: Record<string, { name: string; count: number; stock: number; low: number }> = {};
    for (const item of items) {
      const cat = item.category_name || "Umum";
      if (!map[cat]) map[cat] = { name: cat, count: 0, stock: 0, low: 0 };
      map[cat].count += 1;
      map[cat].stock += qtyNum(item.on_hand);
      if (item.is_low_stock) map[cat].low += 1;
    }
    return Object.values(map).sort((a, b) => b.stock - a.stock);
  }, [items]);

  const locationSummary = useMemo(() => {
    const map: Record<string, { name: string; count: number; stock: number }> = {};
    for (const item of items) {
      const loc = item.location || "-";
      if (!map[loc]) map[loc] = { name: loc, count: 0, stock: 0 };
      map[loc].count += 1;
      map[loc].stock += qtyNum(item.on_hand);
    }
    return Object.values(map).sort((a, b) => b.count - a.count);
  }, [items]);

  const maxCatStock = Math.max(1, ...categorySummary.map((c) => c.stock));

  const toggleSort = (field: typeof sortBy) => {
    if (sortBy === field) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(field);
      setSortDir("asc");
    }
  };

  const openCreateModal = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setShowItemModal(true);
  };

  const openEditModal = (item: InventoryItem) => {
    setEditingId(item.product_id);
    setForm({
      sku: item.sku,
      name: item.name,
      default_vendor_id: item.default_vendor_id ?? "",
      category_name: item.category_name,
      unit_of_measure: item.unit_of_measure,
      min_stock: String(item.min_stock),
      initial_quantity: "0",
      unit_cost: item.unit_cost,
      sale_price: item.sale_price,
      location: item.location === "-" ? "" : item.location,
    });
    setShowItemModal(true);
  };

  const openStockModal = (item: InventoryItem, mode: "in" | "out" = "in") => {
    setStockModal(item);
    setStockMode(mode);
    setStockAmount("1");
    setStockReason("");
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      if (editingId) {
        await apiFetch(`/api/v1/inventory/products/${editingId}`, {
          method: "PATCH",
          body: JSON.stringify({
            sku: form.sku.trim(),
            name: form.name.trim(),
            default_vendor_id: form.default_vendor_id || null,
            category_name: form.category_name.trim() || "Umum",
            unit_of_measure: form.unit_of_measure.trim() || "pcs",
            min_stock: Math.max(0, Number(form.min_stock) || 0),
            location: form.location.trim() || "-",
            unit_cost: form.unit_cost || "0",
            sale_price: form.sale_price || "0",
          }),
        });
        notify(`Barang ${form.sku.toUpperCase()} berhasil diperbarui.`);
      } else {
        await apiFetch("/api/v1/inventory/products", {
          method: "POST",
          body: JSON.stringify({
            sku: form.sku.trim(),
            name: form.name.trim(),
            default_vendor_id: form.default_vendor_id || null,
            category_name: form.category_name.trim() || "Umum",
            unit_of_measure: form.unit_of_measure.trim() || "pcs",
            min_stock: Math.max(0, Number(form.min_stock) || 0),
            initial_quantity: form.initial_quantity || "0",
            location: form.location.trim() || "-",
            unit_cost: form.unit_cost || "0",
            sale_price: form.sale_price || "0",
            currency: organization?.base_currency ?? "IDR",
          }),
        });
        notify(`Barang baru ${form.sku.toUpperCase()} berhasil ditambahkan.`);
      }
      setShowItemModal(false);
      await loadAll();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickAdjust = async (item: InventoryItem, delta: number) => {
    setError(null);
    try {
      await apiFetch(`/api/v1/inventory/products/${item.product_id}/adjust`, {
        method: "POST",
        body: JSON.stringify({
          delta,
          warehouse_id: stockWarehouseId || undefined,
          reason: delta > 0 ? "Quick restock (+1)" : "Quick issue (-1)",
        }),
      });
      await loadAll();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleStockModalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stockModal) return;
    const amt = Math.max(0.01, Number(stockAmount) || 0);
    const delta = stockMode === "in" ? amt : -amt;
    setError(null);
    try {
      await apiFetch(`/api/v1/inventory/products/${stockModal.product_id}/adjust`, {
        method: "POST",
        body: JSON.stringify({
          delta,
          warehouse_id: stockWarehouseId || undefined,
          reason: stockReason.trim() || (stockMode === "in" ? "Stok masuk" : "Stok keluar"),
        }),
      });
      notify(`Mutasi stok ${stockModal.sku} (${delta > 0 ? "+" : ""}${delta} ${stockModal.unit_of_measure}) tercatat.`);
      setStockModal(null);
      await loadAll();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleExportCsv = () => {
    const header = ["SKU", "Nama Barang", "Kategori", "Stok", "Min Stok", "Satuan", "Lokasi", "Valuasi", "Status"];
    const rows = filteredItems.map((item) => {
      const q = qtyNum(item.on_hand);
      return [
        item.sku,
        item.name,
        item.category_name,
        item.on_hand,
        item.min_stock,
        item.unit_of_measure,
        item.location,
        item.total_value,
        q === 0 ? "Habis" : item.is_low_stock ? "Menipis" : "Aman",
      ];
    });
    const csv = [header, ...rows]
      .map((row) => row.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "inventaris-barang.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const productNameById = useMemo(() => {
    const m: Record<string, string> = {};
    items.forEach((i) => {
      m[i.product_id] = `${i.sku} - ${i.name}`;
    });
    return m;
  }, [items]);

  const whNameById = useMemo(() => {
    const m: Record<string, string> = {};
    warehouses.forEach((w) => {
      m[w.id] = `${w.code} - ${w.name}`;
    });
    return m;
  }, [warehouses]);

  const currency = data?.currency ?? organization?.base_currency ?? "IDR";

  return (
    <AppShell
      title="Inventaris & Logistik"
      subtitle="Kontrol stok barang, batas minimum restock, kategori, lokasi gudang, dan buku besar mutasi append-only"
      actions={
        <>
          <button type="button" className="btn btn-sm" onClick={handleExportCsv}>
            Export CSV
          </button>
          {canWrite && (
            <button type="button" className="btn btn-primary btn-sm" onClick={openCreateModal}>
              + Tambah Barang
            </button>
          )}
        </>
      }
    >
      <div className="grid" style={{ gap: "1.1rem" }}>
        {toast && <div className="alert alert-success">{toast}</div>}
        {error && <div className="alert alert-error">{error}</div>}

        {/* KPI Summary Cards */}
        <div className="grid grid-4">
          <div className="card">
            <div className="label">Total Item (SKU)</div>
            <div style={{ fontSize: "1.55rem", fontWeight: 700 }}>{data?.total_items ?? 0}</div>
            <div style={{ fontSize: "0.76rem", color: "var(--text-muted)" }}>{data?.total_categories ?? 0} kategori aktif</div>
          </div>
          <div className="card">
            <div className="label">Total Stok Fisik</div>
            <div style={{ fontSize: "1.55rem", fontWeight: 700 }}>{qtyNum(data?.total_stock ?? 0).toLocaleString("id-ID")}</div>
            <div style={{ fontSize: "0.76rem", color: "var(--text-muted)" }}>Unit di seluruh gudang</div>
          </div>
          <div className="card">
            <div className="label">Perlu Restock</div>
            <div style={{ fontSize: "1.55rem", fontWeight: 700, color: (data?.low_stock_count ?? 0) > 0 ? "#b45309" : "#15803d" }}>
              {data?.low_stock_count ?? 0}
            </div>
            <div style={{ fontSize: "0.76rem", color: "var(--text-muted)" }}>{outOfStockCount} barang habis</div>
          </div>
          <div className="card">
            <div className="label">Total Valuasi Stok</div>
            <div style={{ fontSize: "1.35rem", fontWeight: 700 }}>{formatMoney(data?.total_value ?? "0", currency)}</div>
            <div style={{ fontSize: "0.76rem", color: "var(--text-muted)" }}>Berdasarkan harga pokok</div>
          </div>
        </div>

        {/* Sub Navigation Tabs */}
        <div className="card" style={{ padding: "0.5rem", display: "flex", gap: "0.4rem", flexWrap: "wrap" }}>
          {[
            { id: "overview", label: "Ringkasan" },
            { id: "items", label: "Data Barang" },
            { id: "low-stock", label: `Perlu Restock (${data?.low_stock_count ?? 0})` },
            { id: "locations", label: "Kategori & Lokasi" },
            { id: "warehouses", label: "Gudang & Mutasi" },
          ].map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                className={`btn btn-sm ${active ? "btn-primary" : ""}`}
                onClick={() => setActiveTab(tab.id as InventoryTab)}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* TAB 1: Ringkasan */}
        {activeTab === "overview" && (
          <div className="grid grid-2">
            <div className="card">
              <h3 style={{ margin: "0 0 0.9rem" }}>Distribusi Stok per Kategori</h3>
              {categorySummary.length === 0 ? (
                <p style={{ color: "var(--text-muted)", fontSize: "0.86rem" }}>Belum ada data barang.</p>
              ) : (
                <div className="grid" style={{ gap: "0.75rem" }}>
                  {categorySummary.map((cat) => (
                    <div key={cat.name}>
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.84rem", marginBottom: 4 }}>
                        <strong>{cat.name}</strong>
                        <span style={{ color: "var(--text-muted)" }}>
                          {cat.stock.toLocaleString("id-ID")} unit ({cat.count} SKU{cat.low > 0 ? `, ${cat.low} menipis` : ""})
                        </span>
                      </div>
                      <div style={{ height: 10, borderRadius: 999, background: "#e2e8f0", overflow: "hidden" }}>
                        <div style={{ height: "100%", borderRadius: 999, background: "#007b91", width: `${Math.round((cat.stock / maxCatStock) * 100)}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="card">
              <h3 style={{ margin: "0 0 0.9rem" }}>Ringkasan Lokasi Rak / Area</h3>
              {locationSummary.length === 0 ? (
                <p style={{ color: "var(--text-muted)", fontSize: "0.86rem" }}>Belum ada lokasi tercatat.</p>
              ) : (
                <div className="table-wrap">
                  <table className="table">
                    <thead><tr><th>Lokasi</th><th>Jumlah SKU</th><th>Total Stok</th></tr></thead>
                    <tbody>
                      {locationSummary.map((loc) => (
                        <tr key={loc.name}>
                          <td><strong>{loc.name}</strong></td>
                          <td>{loc.count}</td>
                          <td>{loc.stock.toLocaleString("id-ID")}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: Data Barang */}
        {activeTab === "items" && (
          <div className="card grid" style={{ gap: "0.9rem" }}>
            <div style={{ display: "flex", gap: "0.65rem", flexWrap: "wrap", alignItems: "center" }}>
              <input
                className="input"
                style={{ flex: "1 1 240px" }}
                type="search"
                placeholder="Cari SKU, nama barang, kategori, atau lokasi..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <select className="select" style={{ width: "auto", minWidth: 160 }} value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
                <option value="">Semua Kategori</option>
                {(data?.categories ?? []).map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              <select className="select" style={{ width: "auto", minWidth: 150 }} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}>
                <option value="all">Semua Status</option>
                <option value="safe">Aman</option>
                <option value="low">Menipis</option>
                <option value="out">Habis</option>
              </select>
            </div>

            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th style={{ cursor: "pointer" }} onClick={() => toggleSort("sku")}>SKU</th>
                    <th style={{ cursor: "pointer" }} onClick={() => toggleSort("name")}>Nama Barang</th>
                    <th style={{ cursor: "pointer" }} onClick={() => toggleSort("category_name")}>Kategori</th>
                    <th>Pemasok</th>
                    <th style={{ cursor: "pointer" }} onClick={() => toggleSort("on_hand")}>Stok</th>
                    <th>Min</th>
                    <th style={{ cursor: "pointer" }} onClick={() => toggleSort("location")}>Lokasi</th>
                    <th>Valuasi</th>
                    <th>Status</th>
                    {canWrite && <th>Aksi</th>}
                  </tr>
                </thead>
                <tbody>
                  {filteredItems.length === 0 ? (
                    <tr><td colSpan={9} style={{ color: "var(--text-muted)", textAlign: "center", padding: "1.5rem" }}>Belum ada barang yang cocok dengan filter.</td></tr>
                  ) : filteredItems.map((item) => {
                    const q = qtyNum(item.on_hand);
                    const statusLabel = q === 0 ? "Habis" : item.is_low_stock ? "Menipis" : "Aman";
                    const statusKey = q === 0 ? "rejected" : item.is_low_stock ? "pending" : "active";
                    return (
                      <tr key={item.product_id}>
                        <td><strong>{item.sku}</strong></td>
                        <td>{item.name}</td>
                        <td><span className="badge badge-blue">{item.category_name}</span></td>
                        <td style={{ fontSize: "0.82rem", color: "var(--text-muted)" }}>{item.vendor_name || "-"}</td>
                        <td>
                          <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                            {canWrite && <button type="button" className="btn btn-sm" style={{ padding: "2px 7px" }} onClick={() => void handleQuickAdjust(item, -1)}>-</button>}
                            <strong style={{ minWidth: 32, textAlign: "center" }}>{q}</strong>
                            <span style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>{item.unit_of_measure}</span>
                            {canWrite && <button type="button" className="btn btn-sm" style={{ padding: "2px 7px" }} onClick={() => void handleQuickAdjust(item, 1)}>+</button>}
                          </div>
                        </td>
                        <td>{item.min_stock}</td>
                        <td>{item.location}</td>
                        <td>{formatMoney(item.total_value, currency)}</td>
                        <td><span className={`badge badge-${statusKey === "active" ? "green" : statusKey === "pending" ? "amber" : "red"}`}>{statusLabel}</span></td>
                        {canWrite && (
                          <td style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                            <button type="button" className="btn btn-sm btn-accent" onClick={() => openStockModal(item, "in")}>Stok</button>
                            <button type="button" className="btn btn-sm" onClick={() => openEditModal(item)}>Edit</button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 3: Perlu Restock */}
        {activeTab === "low-stock" && (
          <div className="card table-wrap">
            <h3 style={{ marginTop: 0 }}>Barang Perlu Restock ({lowStockItems.length})</h3>
            <table className="table">
              <thead><tr><th>SKU</th><th>Nama Barang</th><th>Stok Saat Ini</th><th>Min Stok</th><th>Lokasi</th><th>Status</th><th>Aksi</th></tr></thead>
              <tbody>
                {lowStockItems.length === 0 ? (
                  <tr><td colSpan={7} style={{ color: "var(--text-muted)", textAlign: "center", padding: "1.5rem" }}>Semua stok berada di atas batas minimum.</td></tr>
                ) : lowStockItems.map((item) => {
                  const q = qtyNum(item.on_hand);
                  return (
                    <tr key={item.product_id}>
                      <td><strong>{item.sku}</strong></td>
                      <td>{item.name}</td>
                      <td><strong>{q}</strong> {item.unit_of_measure}</td>
                      <td>{item.min_stock}</td>
                      <td>{item.location}</td>
                      <td><span className={`badge badge-${q === 0 ? "red" : "amber"}`}>{q === 0 ? "Habis" : "Menipis"}</span></td>
                      <td>{canWrite && <button type="button" className="btn btn-sm btn-primary" onClick={() => openStockModal(item, "in")}>Restock</button>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* TAB 4: Kategori & Lokasi */}
        {activeTab === "locations" && (
          <div className="grid grid-2">
            <div className="card">
              <h3 style={{ marginTop: 0 }}>Berdasarkan Kategori</h3>
              <div className="grid">
                {categorySummary.map((c) => (
                  <div key={c.name} style={{ border: "1px solid var(--border-subtle)", borderRadius: 10, padding: "0.85rem", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <div><strong>{c.name}</strong><div style={{ fontSize: "0.78rem", color: "var(--text-muted)" }}>{c.count} SKU</div></div>
                    <div style={{ textAlign: "right" }}><strong>{c.stock} unit</strong>{c.low > 0 && <div style={{ fontSize: "0.74rem", color: "#b45309" }}>{c.low} perlu restock</div>}</div>
                  </div>
                ))}
              </div>
            </div>
            <div className="card">
              <h3 style={{ marginTop: 0 }}>Berdasarkan Lokasi</h3>
              <div className="grid">
                {locationSummary.map((l) => (
                  <div key={l.name} style={{ border: "1px solid var(--border-subtle)", borderRadius: 10, padding: "0.85rem", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <div><strong>{l.name}</strong><div style={{ fontSize: "0.78rem", color: "var(--text-muted)" }}>{l.count} SKU</div></div>
                    <strong>{l.stock} unit</strong>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* TAB 5: Gudang & Mutasi */}
        {activeTab === "warehouses" && (
          <div className="grid" style={{ gap: "1.1rem" }}>
            <div className="card grid" style={{ gap: "0.9rem" }}>
              <h3 style={{ margin: 0 }}>Daftar Gudang ({warehouses.length})</h3>
              {canWrite && (
                <form className="grid grid-4" onSubmit={async (e) => {
                  e.preventDefault();
                  await apiFetch("/api/v1/inventory/warehouses", { method: "POST", body: JSON.stringify(whForm) });
                  setWhForm({ code: "", name: "", location: "" });
                  notify("Gudang baru berhasil ditambahkan.");
                  void loadAll();
                }}>
                  <div><label className="label">Kode</label><input className="input" required placeholder="WH-01" value={whForm.code} onChange={(e) => setWhForm({ ...whForm, code: e.target.value })} /></div>
                  <div><label className="label">Nama Gudang</label><input className="input" required placeholder="Gudang Jakarta" value={whForm.name} onChange={(e) => setWhForm({ ...whForm, name: e.target.value })} /></div>
                  <div><label className="label">Lokasi</label><input className="input" placeholder="Jakarta Selatan" value={whForm.location} onChange={(e) => setWhForm({ ...whForm, location: e.target.value })} /></div>
                  <div style={{ display: "flex", alignItems: "flex-end" }}><button type="submit" className="btn btn-primary" style={{ width: "100%" }}>Tambah Gudang</button></div>
                </form>
              )}
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Kode</th><th>Nama</th><th>Lokasi</th><th>Status</th></tr></thead>
                  <tbody>
                    {warehouses.length === 0 ? <tr><td colSpan={4} style={{ color: "var(--text-muted)" }}>Gudang otomatis dibuat saat stok awal atau mutasi pertama.</td></tr> : warehouses.map((w) => (
                      <tr key={w.id}><td><strong>{w.code}</strong></td><td>{w.name}</td><td>{w.location || "-"}</td><td><StatusBadge status={w.status} /></td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="card table-wrap">
              <h3 style={{ marginTop: 0 }}>Buku Besar Mutasi Stok (Append-Only Ledger)</h3>
              <table className="table">
                <thead><tr><th>Barang</th><th>Gudang</th><th>Tipe</th><th>Delta Qty</th><th>Referensi</th><th>Catatan</th></tr></thead>
                <tbody>
                  {movements.length === 0 ? <tr><td colSpan={6} style={{ color: "var(--text-muted)" }}>Belum ada mutasi stok tercatat.</td></tr> : movements.map((m) => (
                    <tr key={m.id}>
                      <td>{productNameById[m.product_id] ?? m.product_id}</td>
                      <td>{whNameById[m.warehouse_id] ?? m.warehouse_id}</td>
                      <td><span className={`badge badge-${m.movement_type === "in" ? "green" : "amber"}`}>{m.movement_type}</span></td>
                      <td><strong>{qtyNum(m.quantity) > 0 ? `+${qtyNum(m.quantity)}` : qtyNum(m.quantity)}</strong></td>
                      <td>{m.reference_type || "-"}</td>
                      <td>{m.reason || "-"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Modal Create / Edit Barang */}
      {showItemModal && (
        <div role="dialog" aria-modal="true" style={{ position: "fixed", inset: 0, background: "rgba(15, 23, 42, 0.55)", display: "flex", alignItems: "center", justifyContent: "center", padding: "1rem", zIndex: 100 }}>
          <form onSubmit={handleSaveItem} className="card grid" style={{ width: "100%", maxWidth: 540, gap: "0.9rem" }}>
            <h3 style={{ margin: 0 }}>{editingId ? "Edit Barang" : "Tambah Barang Baru"}</h3>
            <div className="grid grid-2">
              <div><label className="label">SKU</label><input className="input" required placeholder="BRG-001" value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} /></div>
              <div><label className="label">Kategori</label><input className="input" required placeholder="Elektronik" value={form.category_name} onChange={(e) => setForm({ ...form, category_name: e.target.value })} /></div>
            </div>
            <div><label className="label">Nama Barang</label><input className="input" required placeholder="Kabel LAN Cat6 10m" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
            <div>
              <label className="label">Pemasok Default (Opsional)</label>
              <select className="select" value={form.default_vendor_id} onChange={(e) => setForm({ ...form, default_vendor_id: e.target.value })}>
                <option value="">-- Belum dipilih --</option>
                {vendors.map((v) => <option key={v.id} value={v.id}>{v.code} - {v.name}</option>)}
              </select>
            </div>
            <div className="grid grid-3">
              <div><label className="label">Satuan</label><input className="input" required placeholder="pcs" value={form.unit_of_measure} onChange={(e) => setForm({ ...form, unit_of_measure: e.target.value })} /></div>
              <div><label className="label">Min Stok</label><input className="input" type="number" min={0} value={form.min_stock} onChange={(e) => setForm({ ...form, min_stock: e.target.value })} /></div>
              {!editingId && <div><label className="label">Stok Awal</label><input className="input" type="number" min={0} step="1" value={form.initial_quantity} onChange={(e) => setForm({ ...form, initial_quantity: e.target.value })} /></div>}
            </div>
            <div className="grid grid-3">
              <div><label className="label">Harga Pokok</label><input className="input" type="number" min={0} step="0.01" value={form.unit_cost} onChange={(e) => setForm({ ...form, unit_cost: e.target.value })} /></div>
              <div><label className="label">Harga Jual</label><input className="input" type="number" min={0} step="0.01" value={form.sale_price} onChange={(e) => setForm({ ...form, sale_price: e.target.value })} /></div>
              <div><label className="label">Lokasi Rak</label><input className="input" placeholder="Rak A1" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} /></div>
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem" }}>
              <button type="button" className="btn" onClick={() => setShowItemModal(false)}>Batal</button>
              <button type="submit" className="btn btn-primary" disabled={submitting}>{submitting ? "Menyimpan..." : "Simpan"}</button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Mutasi Stok Masuk / Keluar */}
      {stockModal && (
        <div role="dialog" aria-modal="true" style={{ position: "fixed", inset: 0, background: "rgba(15, 23, 42, 0.55)", display: "flex", alignItems: "center", justifyContent: "center", padding: "1rem", zIndex: 100 }}>
          <form onSubmit={handleStockModalSubmit} className="card grid" style={{ width: "100%", maxWidth: 420, gap: "0.9rem" }}>
            <h3 style={{ margin: 0 }}>Atur Stok: {stockModal.sku}</h3>
            <p style={{ margin: 0, fontSize: "0.84rem", color: "var(--text-muted)" }}>{stockModal.name} (Saat ini: {qtyNum(stockModal.on_hand)} {stockModal.unit_of_measure})</p>
            <div style={{ display: "flex", gap: "0.5rem" }}>
              <button type="button" className={`btn btn-sm ${stockMode === "in" ? "btn-accent" : ""}`} style={{ flex: 1 }} onClick={() => setStockMode("in")}>Stok Masuk (+)</button>
              <button type="button" className={`btn btn-sm ${stockMode === "out" ? "btn-danger" : ""}`} style={{ flex: 1 }} onClick={() => setStockMode("out")}>Stok Keluar (-)</button>
            </div>
            <div><label className="label">Jumlah</label><input className="input" type="number" min="0.01" step="any" required value={stockAmount} onChange={(e) => setStockAmount(e.target.value)} /></div>
            {warehouses.length > 0 && (
              <div><label className="label">Gudang</label><select className="select" value={stockWarehouseId} onChange={(e) => setStockWarehouseId(e.target.value)}>{warehouses.map((w) => <option key={w.id} value={w.id}>{w.code} - {w.name}</option>)}</select></div>
            )}
            <div><label className="label">Catatan / Alasan</label><input className="input" placeholder="Restock supplier / pemakaian proyek" value={stockReason} onChange={(e) => setStockReason(e.target.value)} /></div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem" }}>
              <button type="button" className="btn" onClick={() => setStockModal(null)}>Batal</button>
              <button type="submit" className="btn btn-primary">Simpan Mutasi</button>
            </div>
          </form>
        </div>
      )}
    </AppShell>
  );
}
