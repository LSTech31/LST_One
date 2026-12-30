"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BrandLogoMark, DashboardPreviewSvg } from "@/components/LandingPage";
import { useAuth } from "@/lib/auth";
import { ApiError } from "@/lib/api";
import { CURRENCY_OPTIONS, TIMEZONE_OPTIONS, isValidCurrency, isValidEmail } from "@/lib/validation";

export default function RegisterPage() {
  const router = useRouter();
  const { register, branding } = useAuth();
  const [form, setForm] = useState({
    organization_name: "",
    full_name: "",
    email: "",
    password: "",
    base_currency: "IDR",
    timezone: "Asia/Jakarta",
  });
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const setField = (key: keyof typeof form, value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (fieldErrors[key]) {
      setFieldErrors((prev) => ({ ...prev, [key]: "" }));
    }
  };

  const validate = () => {
    const errs: Record<string, string> = {};
    if (form.organization_name.trim().length < 2) {
      errs.organization_name = "Organization name must be at least 2 characters.";
    }
    if (form.full_name.trim().length < 2) {
      errs.full_name = "Full name must be at least 2 characters.";
    }
    if (!isValidEmail(form.email)) {
      errs.email = "Enter a valid work email address (e.g. name@company.com).";
    }
    if (form.password.length < 8) {
      errs.password = "Password must be at least 8 characters.";
    }
    if (!isValidCurrency(form.base_currency)) {
      errs.base_currency = "Select a valid ISO 4217 currency.";
    }
    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!validate()) return;
    setSubmitting(true);
    try {
      await register({
        ...form,
        organization_name: form.organization_name.trim(),
        full_name: form.full_name.trim(),
        email: form.email.trim().toLowerCase(),
        base_currency: form.base_currency.toUpperCase(),
      });
      router.push("/");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Registration failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-hero">
        <Link href="/" style={{ display: "flex", alignItems: "center", gap: "0.7rem" }}>
          <BrandLogoMark size={34} dark logoUrl={branding.logo_url} alt={branding.app_name || "LST One"} />
          <span style={{ fontSize: "0.75rem", color: "#67e8f9", fontWeight: 600 }}>Business Suite</span>
        </Link>
        <div style={{ maxWidth: 460 }}>
          <h2 style={{ fontSize: "2rem", lineHeight: 1.2, margin: "0 0 0.75rem", letterSpacing: "-0.02em" }}>
            Launch your workspace in seconds.
          </h2>
          <p style={{ color: "#cbd5e1", lineHeight: 1.6, margin: "0 0 1.75rem" }}>
            Pre-configured with RBAC roles, double-entry accounting, CRM, projects, inventory, HR, and white-label controls.
          </p>
          <DashboardPreviewSvg />
        </div>
        <div style={{ fontSize: "0.76rem", color: "#94a3b8" }}>{branding.footer_text}</div>
      </div>

      <div className="auth-form-pane">
        <div className="auth-card">
          <div style={{ display: "flex", alignItems: "center", gap: "0.6rem", marginBottom: "1.1rem" }}>
            <BrandLogoMark size={32} logoUrl={branding.logo_url} alt={branding.app_name || "LST One"} />
            <div>
              <h1 style={{ margin: 0, fontSize: "1.35rem" }}>Create workspace</h1>
              <p style={{ margin: 0, color: "var(--muted)", fontSize: "0.82rem" }}>
                Initialize your {branding.app_name} organization
              </p>
            </div>
          </div>

          {error && <div className="alert alert-error">{error}</div>}

          <form onSubmit={handleSubmit} noValidate className="grid">
            <div>
              <label className="label" htmlFor="reg-org">Organization name</label>
              <input
                id="reg-org"
                className={`input ${fieldErrors.organization_name ? "input-error" : ""}`}
                placeholder="PT Maju Jaya"
                value={form.organization_name}
                onChange={(e) => setField("organization_name", e.target.value)}
              />
              {fieldErrors.organization_name && <div className="field-error">{fieldErrors.organization_name}</div>}
            </div>

            <div>
              <label className="label" htmlFor="reg-name">Your full name</label>
              <input
                id="reg-name"
                className={`input ${fieldErrors.full_name ? "input-error" : ""}`}
                placeholder="Budi Santoso"
                value={form.full_name}
                onChange={(e) => setField("full_name", e.target.value)}
              />
              {fieldErrors.full_name && <div className="field-error">{fieldErrors.full_name}</div>}
            </div>

            <div>
              <label className="label" htmlFor="reg-email">Work email</label>
              <input
                id="reg-email"
                className={`input ${fieldErrors.email ? "input-error" : ""}`}
                type="email"
                autoComplete="email"
                placeholder="owner@company.com"
                value={form.email}
                onChange={(e) => setField("email", e.target.value)}
              />
              {fieldErrors.email && <div className="field-error">{fieldErrors.email}</div>}
            </div>

            <div>
              <label className="label" htmlFor="reg-password">Password</label>
              <input
                id="reg-password"
                className={`input ${fieldErrors.password ? "input-error" : ""}`}
                type="password"
                autoComplete="new-password"
                placeholder="Min. 8 characters"
                value={form.password}
                onChange={(e) => setField("password", e.target.value)}
              />
              {fieldErrors.password ? (
                <div className="field-error">{fieldErrors.password}</div>
              ) : (
                <div className="field-hint">Use at least 8 characters for strong account security.</div>
              )}
            </div>

            <div className="grid grid-2">
              <div>
                <label className="label" htmlFor="reg-currency">Base Currency (ISO 4217)</label>
                <select
                  id="reg-currency"
                  className={`select ${fieldErrors.base_currency ? "input-error" : ""}`}
                  value={form.base_currency}
                  onChange={(e) => setField("base_currency", e.target.value)}
                >
                  {CURRENCY_OPTIONS.map((c) => (
                    <option key={c.code} value={c.code}>{c.label}</option>
                  ))}
                </select>
                {fieldErrors.base_currency && <div className="field-error">{fieldErrors.base_currency}</div>}
              </div>

              <div>
                <label className="label" htmlFor="reg-tz">Timezone</label>
                <select
                  id="reg-tz"
                  className="select"
                  value={form.timezone}
                  onChange={(e) => setField("timezone", e.target.value)}
                >
                  {TIMEZONE_OPTIONS.map((tz) => (
                    <option key={tz.value} value={tz.value}>{tz.label}</option>
                  ))}
                </select>
              </div>
            </div>

            <button className="btn btn-primary btn-lg" type="submit" disabled={submitting}>
              {submitting && <span className="spinner" />}
              {submitting ? "Creating workspace..." : "Create workspace"}
            </button>
          </form>

          <p style={{ marginTop: "1.25rem", fontSize: "0.84rem", color: "var(--muted)", textAlign: "center" }}>
            Already have an account?{" "}
            <Link href="/login" style={{ color: "var(--brand-primary)", fontWeight: 600 }}>
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
