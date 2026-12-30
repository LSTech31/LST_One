import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const webRoot = path.resolve(import.meta.dirname, "..");

test("globals.css defines Modern Enterprise Corporate Navy design tokens", () => {
  const css = fs.readFileSync(path.join(webRoot, "app/globals.css"), "utf8");
  const requiredTokens = [
    "--color-primary: #1E3A8A",
    "--color-primary-hover: #172554",
    "--color-primary-soft: #EFF4FB",
    "--color-chart-alt: #335C9E",
    "--color-chart-tint: #94B4E8",
    "--header-bg: #FFFFFF",
    "--bg-canvas: #F8FAFC",
    "--bg-surface: #FFFFFF",
    "--bg-sidebar: #FFFFFF",
    "--border-subtle: #E2E8F0",
    "--border-row: #F1F5F9",
    "--border-grid: #E2E8F0",
    "--text-primary: #0F172A",
    "--text-secondary: #475569",
    "--text-muted: #64748B",
    "--radius-card: 8px",
    "--radius-control: 6px",
    "--header-height: 58px",
    "--sidebar-width: 216px",
    "--grid-columns: 12",
  ];
  for (const token of requiredTokens) {
    assert.ok(css.includes(token), `Missing token in globals.css: ${token}`);
  }
});

test("UI components contain no em-dash characters", () => {
  const files = [
    "app/layout.tsx",
    "app/page.tsx",
    "components/AppShell.tsx",
    "components/DashboardCharts.tsx",
  ];
  for (const rel of files) {
    const content = fs.readFileSync(path.join(webRoot, rel), "utf8");
    assert.equal(content.includes("\u2014"), false, `Found em-dash in ${rel}`);
  }
});
