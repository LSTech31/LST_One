"use client";

import React, { useEffect, useRef, useState } from "react";
import { formatMoney } from "@/lib/api";

export interface DonutSegment {
  label: string;
  value: number;
  color: string;
  formattedValue: string;
}

export interface BarDatum {
  label: string;
  value: number;
}

export interface LineDatum {
  label: string;
  value: number;
  formattedValue: string;
}

export type ChartPeriod = "week" | "month" | "year";

export interface RevenueExpensePoint {
  key: string;
  label: string;
  tooltipLabel: string;
  revenue: number;
  expense: number;
}

function formatCompactMoney(value: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
      notation: "compact",
      maximumFractionDigits: 1,
    }).format(value);
  } catch {
    return `${currency} ${value.toFixed(0)}`;
  }
}

function buildLinePath(points: { x: number; y: number }[]): string {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let path = `M ${points[0].x} ${points[0].y}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const cx = (p0.x + p1.x) / 2;
    path += ` C ${cx} ${p0.y}, ${cx} ${p1.y}, ${p1.x} ${p1.y}`;
  }
  return path;
}

function ChartEmpty({ message, height = 220 }: { message: string; height?: number }) {
  return (
    <div
      style={{
        height,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        textAlign: "center",
        color: "var(--text-muted)",
        fontSize: "0.875rem",
        padding: "0 12px",
      }}
    >
      {message}
    </div>
  );
}

/** Corporate Blue donut chart (#1E3A8A, #335C9E, #94B4E8). */
export function DonutChartCard({
  title,
  centerLabel,
  centerValue,
  segments,
  emptyMessage,
  className = "",
}: {
  title: string;
  centerLabel: string;
  centerValue: string;
  segments: DonutSegment[];
  emptyMessage: string;
  className?: string;
}) {
  const total = segments.reduce((acc, s) => acc + Math.max(0, s.value), 0);
  const radius = 62;
  const circumference = 2 * Math.PI * radius;
  let cumulative = 0;

  return (
    <section
      className={`card-lg ${className}`.trim()}
      style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 16 }}
    >
      <h2 style={{ margin: 0, fontSize: "1rem", fontWeight: 600, color: "var(--text-primary)" }}>
        {title}
      </h2>

      {total <= 0 ? (
        <ChartEmpty message={emptyMessage} height={220} />
      ) : (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: 210 }}>
          <svg
            width="168"
            height="168"
            viewBox="0 0 168 168"
            role="img"
            aria-label={`${title}: ${centerLabel} ${centerValue}`}
          >
            <circle
              cx="84"
              cy="84"
              r={radius}
              fill="none"
              stroke="var(--border-grid)"
              strokeWidth="18"
            />
            {segments.map((seg) => {
              const val = Math.max(0, seg.value);
              const dashLength = (val / total) * circumference;
              const dashOffset = -cumulative;
              cumulative += dashLength;
              if (val <= 0) return null;
              return (
                <circle
                  key={seg.label}
                  cx="84"
                  cy="84"
                  r={radius}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth="18"
                  strokeDasharray={`${dashLength} ${circumference}`}
                  strokeDashoffset={dashOffset}
                  transform="rotate(-90 84 84)"
                >
                  <title>{`${seg.label}: ${seg.formattedValue}`}</title>
                </circle>
              );
            })}
            <text
              x="84"
              y="78"
              textAnchor="middle"
              fill="var(--text-muted)"
              fontSize="11"
              fontWeight="500"
            >
              {centerLabel}
            </text>
            <text
              x="84"
              y="98"
              textAnchor="middle"
              fill="var(--text-primary)"
              fontSize="13.5"
              fontWeight="700"
              className="tabular-nums"
            >
              {centerValue}
            </text>
          </svg>
        </div>
      )}

      <div style={{ display: "flex", flexWrap: "wrap", gap: "10px 16px", justifyContent: "center" }}>
        {segments.slice(0, 3).map((seg) => (
          <div
            key={seg.label}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              fontSize: "0.78rem",
              color: "var(--text-secondary)",
            }}
          >
            <span
              aria-hidden="true"
              style={{
                width: 8,
                height: 8,
                borderRadius: "9999px",
                background: seg.color,
                flexShrink: 0,
              }}
            />
            <span>{seg.label}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

/** Wide Corporate Blue trend chart (260-300px) with Minggu | Bulan | Tahun toggle. */
export function LineChartCard({
  title,
  data,
  legendLabel,
  emptyMessage,
  period,
  onPeriodChange,
  className = "",
}: {
  title: string;
  data: LineDatum[];
  legendLabel: string;
  emptyMessage: string;
  period: ChartPeriod;
  onPeriodChange: (p: ChartPeriod) => void;
  className?: string;
}) {
  const maxVal = Math.max(...data.map((d) => d.value), 0);
  const w = 620;
  const h = 236;
  const padX = 28;
  const padTop = 16;
  const padBottom = 30;
  const plotW = w - padX * 2;
  const plotH = h - padTop - padBottom;

  const points = data.map((d, i) => {
    const x = data.length === 1 ? w / 2 : padX + (i / (data.length - 1)) * plotW;
    const y = maxVal > 0 ? padTop + plotH - (d.value / maxVal) * plotH : padTop + plotH;
    return { x, y, ...d };
  });

  const buildSmoothPath = (pts: typeof points) => {
    if (pts.length === 0) return "";
    if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;
    let path = `M ${pts[0].x} ${pts[0].y}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i];
      const p1 = pts[i + 1];
      const cx = (p0.x + p1.x) / 2;
      path += ` C ${cx} ${p0.y}, ${cx} ${p1.y}, ${p1.x} ${p1.y}`;
    }
    return path;
  };

  const linePath = buildSmoothPath(points);
  const areaPath =
    points.length > 1
      ? `${linePath} L ${points[points.length - 1].x} ${padTop + plotH} L ${points[0].x} ${padTop + plotH} Z`
      : "";

  const periods: { id: ChartPeriod; label: string }[] = [
    { id: "week", label: "Minggu" },
    { id: "month", label: "Bulan" },
    { id: "year", label: "Tahun" },
  ];

  return (
    <section
      className={`card-lg ${className}`.trim()}
      style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 16 }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          flexWrap: "wrap",
        }}
      >
        <h2 style={{ margin: 0, fontSize: "1rem", fontWeight: 600, color: "var(--text-primary)" }}>
          {title}
        </h2>

        <div className="period-toggle" role="group" aria-label="Rentang waktu grafik">
          {periods.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`period-toggle-btn ${period === item.id ? "is-active" : ""}`}
              aria-pressed={period === item.id}
              onClick={() => onPeriodChange(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {data.length === 0 || maxVal <= 0 ? (
        <ChartEmpty message={emptyMessage} height={240} />
      ) : (
        <div style={{ width: "100%", height: 240 }}>
          <svg
            viewBox={`0 0 ${w} ${h}`}
            width="100%"
            height="100%"
            role="img"
            aria-label={title}
            preserveAspectRatio="none"
          >
            <defs>
              <linearGradient id="erpCorporateAreaGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--color-chart-tint)" stopOpacity="0.34" />
                <stop offset="100%" stopColor="var(--color-chart-tint)" stopOpacity="0.02" />
              </linearGradient>
            </defs>

            {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
              const y = padTop + plotH * ratio;
              return (
                <line
                  key={ratio}
                  x1={padX}
                  y1={y}
                  x2={w - padX}
                  y2={y}
                  stroke="var(--border-grid)"
                  strokeWidth="1"
                />
              );
            })}

            {areaPath && <path d={areaPath} fill="url(#erpCorporateAreaGrad)" />}
            <path
              d={linePath}
              fill="none"
              stroke="var(--color-primary)"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            {points.map((pt) => (
              <g key={pt.label}>
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r="4.5"
                  fill="var(--bg-surface)"
                  stroke="var(--color-primary)"
                  strokeWidth="2"
                >
                  <title>{`${pt.label}: ${pt.formattedValue}`}</title>
                </circle>
                <text
                  x={pt.x}
                  y={h - 6}
                  textAnchor="middle"
                  fill="var(--text-muted)"
                  fontSize="11.5"
                >
                  {pt.label}
                </text>
              </g>
            ))}
          </svg>
        </div>
      )}

      <div style={{ display: "flex", justifyContent: "center" }}>
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            fontSize: "0.78rem",
            color: "var(--text-secondary)",
          }}
        >
          <span
            aria-hidden="true"
            style={{
              width: 8,
              height: 8,
              borderRadius: "9999px",
              background: "var(--color-primary)",
            }}
          />
          <span>{legendLabel}</span>
        </div>
      </div>
    </section>
  );
}

export function RevenueExpenseChartCard({
  title,
  data,
  period,
  onPeriodChange,
  currency,
  loading,
  error,
  onRetry,
  emptyMessage,
  className = "",
}: {
  title: string;
  data: RevenueExpensePoint[];
  period: ChartPeriod;
  onPeriodChange: (p: ChartPeriod) => void;
  currency: string;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  emptyMessage: string;
  className?: string;
}) {
  const chartRef = useRef<HTMLDivElement | null>(null);
  const [chartWidth, setChartWidth] = useState(0);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  useEffect(() => {
    const el = chartRef.current;
    if (!el) return;
    const measure = () => setChartWidth(Math.max(240, Math.round(el.clientWidth)));
    measure();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", measure);
      return () => window.removeEventListener("resize", measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    setHoverIndex(null);
  }, [period]);

  const periods: { id: ChartPeriod; label: string }[] = [
    { id: "week", label: "Minggu" },
    { id: "month", label: "Bulan" },
    { id: "year", label: "Tahun" },
  ];

  const chartHeight = 300;
  const padLeft = 64;
  const padRight = 24;
  const padTop = 16;
  const padBottom = 30;
  const plotW = Math.max(80, chartWidth - padLeft - padRight);
  const plotH = chartHeight - padTop - padBottom;

  const maxValue = data.reduce((acc, item) => Math.max(acc, item.revenue, item.expense), 0);
  const hasData = !loading && !error && data.length > 0 && maxValue > 0;

  const yFor = (value: number) =>
    padTop + plotH - (maxValue > 0 ? (value / maxValue) * plotH : 0);

  const points = data.map((item, index) => {
    const x =
      data.length === 1
        ? padLeft + plotW / 2
        : padLeft + (index / (data.length - 1)) * plotW;
    return {
      ...item,
      x,
      revenueY: yFor(item.revenue),
      expenseY: yFor(item.expense),
    };
  });

  const revenueLine = buildLinePath(points.map((p) => ({ x: p.x, y: p.revenueY })));
  const expenseLine = buildLinePath(points.map((p) => ({ x: p.x, y: p.expenseY })));
  const revenueArea =
    points.length > 1
      ? `${revenueLine} L ${points[points.length - 1].x} ${padTop + plotH} L ${points[0].x} ${padTop + plotH} Z`
      : "";

  const labelEvery = plotW / Math.max(data.length, 1) < 48 ? 2 : 1;
  const hoverPoint = hoverIndex !== null ? points[hoverIndex] ?? null : null;
  const tooltipLeft = hoverPoint
    ? Math.min(Math.max(hoverPoint.x, 96), Math.max(96, chartWidth - 96))
    : 0;

  const updateHover = (clientX: number) => {
    if (!chartRef.current || data.length === 0) return;
    const rect = chartRef.current.getBoundingClientRect();
    const ratio = (clientX - rect.left - padLeft) / plotW;
    const clamped = Math.min(1, Math.max(0, ratio));
    const index = data.length === 1 ? 0 : Math.round(clamped * (data.length - 1));
    setHoverIndex(index);
  };

  return (
    <section
      className={`card-lg ${className}`.trim()}
      style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 16 }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          flexWrap: "wrap",
        }}
      >
        <h2 style={{ margin: 0, fontSize: "1rem", fontWeight: 600, color: "var(--text-primary)" }}>
          {title}
        </h2>

        <div className="period-toggle" role="group" aria-label="Rentang waktu grafik">
          {periods.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`period-toggle-btn ${period === item.id ? "is-active" : ""}`}
              aria-pressed={period === item.id}
              style={{ minHeight: 44 }}
              onClick={() => onPeriodChange(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <div
        ref={chartRef}
        style={{ position: "relative", width: "100%", height: chartHeight }}
      >
        {loading ? (
          <div
            aria-busy="true"
            aria-label="Memuat grafik tren pendapatan dan pengeluaran"
            style={{ height: "100%", display: "flex", alignItems: "flex-end" }}
          >
            <div className="skeleton" style={{ height: 210, width: "100%" }} />
          </div>
        ) : error ? (
          <div
            role="alert"
            style={{
              height: "100%",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
              textAlign: "center",
              padding: "0 16px",
            }}
          >
            <p style={{ margin: 0, color: "var(--status-danger-text)", fontSize: "0.875rem", fontWeight: 600 }}>
              Grafik tren gagal dimuat.
            </p>
            <p style={{ margin: 0, color: "var(--text-muted)", fontSize: "0.78rem", maxWidth: 480 }}>
              {error}
            </p>
            <button type="button" className="btn btn-sm" style={{ minHeight: 44 }} onClick={onRetry}>
              Muat Ulang
            </button>
          </div>
        ) : !hasData ? (
          <ChartEmpty message={emptyMessage} height={chartHeight} />
        ) : chartWidth <= 0 ? null : (
          <>
            <svg
              width={chartWidth}
              height={chartHeight}
              role="img"
              aria-label={`${title}: perbandingan pendapatan dan pengeluaran per periode`}
              style={{ display: "block", maxWidth: "100%", touchAction: "pan-y" }}
              onPointerMove={(e) => updateHover(e.clientX)}
              onPointerDown={(e) => updateHover(e.clientX)}
              onPointerLeave={() => setHoverIndex(null)}
            >
              <defs>
                <linearGradient id="erpAnalyticsRevenueGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--color-chart-tint)" stopOpacity="0.22" />
                  <stop offset="100%" stopColor="var(--color-chart-tint)" stopOpacity="0.02" />
                </linearGradient>
              </defs>

              {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                const y = padTop + plotH * ratio;
                const tickValue = maxValue * (1 - ratio);
                return (
                  <g key={ratio}>
                    <line
                      x1={padLeft}
                      y1={y}
                      x2={padLeft + plotW}
                      y2={y}
                      stroke="var(--border-grid)"
                      strokeWidth="1"
                    />
                    <text
                      x={padLeft - 10}
                      y={y + 3.5}
                      textAnchor="end"
                      fill="var(--text-muted)"
                      fontSize="10.5"
                      className="tabular-nums"
                    >
                      {formatCompactMoney(tickValue, currency)}
                    </text>
                  </g>
                );
              })}

              {hoverPoint && (
                <line
                  x1={hoverPoint.x}
                  y1={padTop}
                  x2={hoverPoint.x}
                  y2={padTop + plotH}
                  stroke="var(--border-subtle)"
                  strokeWidth="1"
                  strokeDasharray="4 4"
                />
              )}

              {revenueArea && <path d={revenueArea} fill="url(#erpAnalyticsRevenueGrad)" />}

              <path
                d={expenseLine}
                fill="none"
                stroke="var(--text-muted)"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d={revenueLine}
                fill="none"
                stroke="var(--color-primary)"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />

              {points.map((pt, index) => (
                <g key={pt.key}>
                  {hoverIndex === index && (
                    <circle
                      cx={pt.x}
                      cy={pt.expenseY}
                      r="5.5"
                      fill="none"
                      stroke="var(--text-muted)"
                      strokeWidth="1.5"
                    />
                  )}
                  <circle
                    cx={pt.x}
                    cy={pt.expenseY}
                    r="3"
                    fill="var(--bg-surface)"
                    stroke="var(--text-muted)"
                    strokeWidth="1.5"
                  />
                  {hoverIndex === index && (
                    <circle
                      cx={pt.x}
                      cy={pt.revenueY}
                      r="7"
                      fill="none"
                      stroke="var(--color-primary)"
                      strokeWidth="2"
                    />
                  )}
                  <circle
                    cx={pt.x}
                    cy={pt.revenueY}
                    r="4"
                    fill="var(--bg-surface)"
                    stroke="var(--color-primary)"
                    strokeWidth="2"
                  />
                  {(labelEvery === 1 || index % labelEvery === 0) && (
                    <text
                      x={pt.x}
                      y={chartHeight - 8}
                      textAnchor="middle"
                      fill="var(--text-muted)"
                      fontSize="10.5"
                    >
                      {pt.label}
                    </text>
                  )}
                </g>
              ))}
            </svg>

            {hoverPoint && (
              <div
                role="tooltip"
                style={{
                  position: "absolute",
                  top: 4,
                  left: tooltipLeft,
                  transform: "translateX(-50%)",
                  pointerEvents: "none",
                  zIndex: 2,
                  minWidth: 176,
                  maxWidth: 230,
                  background: "var(--bg-surface)",
                  border: "1px solid var(--border-subtle)",
                  borderRadius: "var(--radius-control)",
                  boxShadow: "var(--shadow-card)",
                  padding: "8px 10px",
                  fontSize: "0.76rem",
                  lineHeight: 1.45,
                }}
              >
                <div style={{ fontWeight: 600, color: "var(--text-primary)", marginBottom: 4 }}>
                  {hoverPoint.tooltipLabel}
                </div>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 12,
                    color: "var(--text-secondary)",
                  }}
                >
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                    <span
                      aria-hidden="true"
                      style={{ width: 10, height: 2, background: "var(--color-primary)", borderRadius: 2 }}
                    />
                    Pendapatan
                  </span>
                  <strong className="tabular-nums" style={{ color: "var(--text-primary)" }}>
                    {formatMoney(hoverPoint.revenue, currency)}
                  </strong>
                </div>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 12,
                    color: "var(--text-secondary)",
                  }}
                >
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                    <span
                      aria-hidden="true"
                      style={{ width: 10, height: 1.5, background: "var(--text-muted)", borderRadius: 2 }}
                    />
                    Pengeluaran
                  </span>
                  <strong className="tabular-nums" style={{ color: "var(--text-primary)" }}>
                    {formatMoney(hoverPoint.expense, currency)}
                  </strong>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {hasData && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: "10px 18px", justifyContent: "center" }}>
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
              fontSize: "0.78rem",
              color: "var(--text-secondary)",
            }}
          >
            <span
              aria-hidden="true"
              style={{ width: 18, height: 0, borderTop: "2.5px solid var(--color-primary)" }}
            />
            <span>Pendapatan</span>
          </div>
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
              fontSize: "0.78rem",
              color: "var(--text-secondary)",
            }}
          >
            <span
              aria-hidden="true"
              style={{ width: 18, height: 0, borderTop: "1.5px solid var(--text-muted)" }}
            />
            <span>Pengeluaran</span>
          </div>
        </div>
      )}
    </section>
  );
}
