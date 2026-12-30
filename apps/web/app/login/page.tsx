"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BrandLogoMark, DashboardPreviewSvg } from "@/components/LandingPage";
import { useAuth } from "@/lib/auth";
import { ApiError } from "@/lib/api";
import { isValidEmail } from "@/lib/validation";

export default function LoginPage() {
  const router = useRouter();
  const { login, branding } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const validate = () => {
    const errs: Record<string, string> = {};
    if (!isValidEmail(email)) {
      errs.email = "Enter a valid work email address (e.g. name@company.com).";
    }
    if (!password) {
      errs.password = "Password is required.";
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
      await login(email.trim().toLowerCase(), password);
      router.push("/");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to sign in.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-hero">
        <Link href="/" style={{ display: "flex", alignItems: "center", gap: "0.7rem" }}>
          <BrandLogoMark size={34} dark />
          <span style={{ fontSize: "0.75rem", color: "#67e8f9", fontWeight: 600 }}>Business Suite</span>
        </Link>
        <div style={{ maxWidth: 460 }}>
          <h2 style={{ fontSize: "2rem", lineHeight: 1.2, margin: "0 0 0.75rem", letterSpacing: "-0.02em" }}>
            Welcome back to your command center.
          </h2>
          <p style={{ color: "#cbd5e1", lineHeight: 1.6, margin: "0 0 1.75rem" }}>
            {branding.login_headline}
          </p>
          <DashboardPreviewSvg />
        </div>
        <div style={{ fontSize: "0.76rem", color: "#94a3b8" }}>{branding.footer_text}</div>
      </div>

      <div className="auth-form-pane">
        <div className="auth-card">
          <div style={{ display: "flex", alignItems: "center", gap: "0.6rem", marginBottom: "1.1rem" }}>
            <BrandLogoMark size={32} />
            <div>
              <h1 style={{ margin: 0, fontSize: "1.35rem" }}>Sign in</h1>
              <p style={{ margin: 0, color: "var(--muted)", fontSize: "0.82rem" }}>
                Access your {branding.app_name} workspace
              </p>
            </div>
          </div>

          {error && <div className="alert alert-error">{error}</div>}

          <form onSubmit={handleSubmit} noValidate className="grid">
            <div>
              <label className="label" htmlFor="login-email">Work email</label>
              <input
                id="login-email"
                className={`input ${fieldErrors.email ? "input-error" : ""}`}
                type="email"
                autoComplete="email"
                placeholder="name@company.com"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (fieldErrors.email) setFieldErrors({ ...fieldErrors, email: "" });
                }}
              />
              {fieldErrors.email && <div className="field-error">{fieldErrors.email}</div>}
            </div>

            <div>
              <label className="label" htmlFor="login-password">Password</label>
              <input
                id="login-password"
                className={`input ${fieldErrors.password ? "input-error" : ""}`}
                type="password"
                autoComplete="current-password"
                placeholder="••••••••"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (fieldErrors.password) setFieldErrors({ ...fieldErrors, password: "" });
                }}
              />
              {fieldErrors.password && <div className="field-error">{fieldErrors.password}</div>}
            </div>

            <button className="btn btn-primary btn-lg" type="submit" disabled={submitting}>
              {submitting && <span className="spinner" />}
              {submitting ? "Signing in..." : "Sign in"}
            </button>
          </form>

          <p style={{ marginTop: "1.25rem", fontSize: "0.84rem", color: "var(--muted)", textAlign: "center" }}>
            New organization?{" "}
            <Link href="/register" style={{ color: "var(--brand-primary)", fontWeight: 600 }}>
              Create workspace
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
