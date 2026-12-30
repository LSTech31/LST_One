"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BrandLogoMark, DashboardPreviewSvg } from "@/components/LandingPage";
import { useAuth } from "@/lib/auth";
import { ApiError, clearTokens, setTokens } from "@/lib/api";
import { isValidEmail } from "@/lib/validation";

export default function LoginPage() {
  const router = useRouter();
  const { login, refreshSession, branding } = useAuth();
  const [mode, setMode] = useState<"email" | "api-key">("email");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const validate = () => {
    const errs: Record<string, string> = {};
    if (mode === "api-key") {
      if (!apiKey.trim().startsWith("lst_")) {
        errs.apiKey = "API key harus diawali dengan 'lst_'.";
      }
    } else {
      if (!isValidEmail(email)) {
        errs.email = "Enter a valid work email address (e.g. name@company.com).";
      }
      if (!password) {
        errs.password = "Password is required.";
      }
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
      if (mode === "api-key") {
        setTokens(apiKey.trim(), "");
        await refreshSession();
        const check = window.localStorage.getItem("lst_access_token");
        if (!check) {
          clearTokens();
          throw new ApiError(401, "INVALID_API_KEY", "API key tidak valid, kedaluwarsa, atau sudah dicabut.");
        }
        router.push("/");
      } else {
        await login(email.trim().toLowerCase(), password);
        router.push("/");
      }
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
          <BrandLogoMark size={34} dark logoUrl={branding.logo_url} alt={branding.app_name || "LST One"} />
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
          <div style={{ display: "flex", alignItems: "center", gap: "0.6rem", marginBottom: "1rem" }}>
            <BrandLogoMark size={32} logoUrl={branding.logo_url} alt={branding.app_name || "LST One"} />
            <div>
              <h1 style={{ margin: 0, fontSize: "1.35rem" }}>Sign in</h1>
              <p style={{ margin: 0, color: "var(--muted)", fontSize: "0.82rem" }}>
                Masuk dengan Email atau API Key divisi
              </p>
            </div>
          </div>

          <div style={{ display: "flex", gap: "0.4rem", marginBottom: "1rem" }}>
            <button type="button" className={`btn btn-sm ${mode === "email" ? "btn-primary" : ""}`} style={{ flex: 1 }} onClick={() => { setMode("email"); setError(null); setFieldErrors({}); }}>
              Email &amp; Password
            </button>
            <button type="button" className={`btn btn-sm ${mode === "api-key" ? "btn-primary" : ""}`} style={{ flex: 1 }} onClick={() => { setMode("api-key"); setError(null); setFieldErrors({}); }}>
              API Key Divisi
            </button>
          </div>

          {error && <div className="alert alert-error">{error}</div>}

          <form onSubmit={handleSubmit} noValidate className="grid">
            {mode === "email" ? (
              <>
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
              </>
            ) : (
              <div>
                <label className="label" htmlFor="login-api-key">API Key (per Divisi / Custom)</label>
                <input
                  id="login-api-key"
                  className={`input ${fieldErrors.apiKey ? "input-error" : ""}`}
                  placeholder="lst_xxxxxxxxxxxxxxxxxxxx"
                  value={apiKey}
                  onChange={(e) => {
                    setApiKey(e.target.value);
                    if (fieldErrors.apiKey) setFieldErrors({ ...fieldErrors, apiKey: "" });
                  }}
                />
                {fieldErrors.apiKey ? (
                  <div className="field-error">{fieldErrors.apiKey}</div>
                ) : (
                  <div className="field-hint">Menu yang tampil akan otomatis mengikuti izin divisi &amp; masa aktif API key.</div>
                )}
              </div>
            )}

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
