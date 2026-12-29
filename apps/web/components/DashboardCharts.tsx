"use client";

import React from "react";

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
