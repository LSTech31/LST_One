"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BrandLogoMark } from "@/components/LandingPage";
import { useAuth } from "@/lib/auth";
import { ApiError } from "@/lib/api";
import { CURRENCY_OPTIONS, TIMEZONE_OPTIONS, isValidCurrency, isValidEmail } from "@/lib/validation";

export default function RegisterPage() {
  const router = useRouter();
  const { register } = useAuth();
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
    <main className="auth-page">
      <div className="auth-card">
        <Link href="/" className="auth-brand" aria-label="LST Business Suite, Beranda">
          <BrandLogoMark size={36} logoUrl="/images/lst-one-logo.png" alt="LST Business Suite" />
          <span className="auth-brand-name">LST Business Suite</span>
        </Link>

        <div className="auth-heading">
          <h1>Create workspace</h1>
          <p>Buat ruang kerja organisasi baru Anda</p>
        </div>

        {error && <div className="alert alert-error">{error}</div>}

        <form onSubmit={handleSubmit} noValidate className="grid auth-form">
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

          <div className="auth-field-row">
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

          <button className="btn btn-primary btn-lg auth-submit" type="submit" disabled={submitting}>
            {submitting && <span className="spinner" />}
            {submitting ? "Creating workspace..." : "Create workspace"}
          </button>
        </form>

        <p className="auth-footer">
          Already have an account?{" "}
          <Link href="/login" className="auth-link">
            Sign in
          </Link>
        </p>
      </div>
    </main>
  );
}
