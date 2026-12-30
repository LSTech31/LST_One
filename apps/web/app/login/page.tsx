"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BrandLogoMark } from "@/components/LandingPage";
import { useAuth } from "@/lib/auth";
import { ApiError, clearTokens, setTokens } from "@/lib/api";
import { isValidEmail } from "@/lib/validation";

export default function LoginPage() {
  const router = useRouter();
  const { login, refreshSession } = useAuth();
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
    <main className="auth-page">
      <div className="auth-card">
        <Link href="/" className="auth-brand" aria-label="LST Business Suite, Beranda">
          <BrandLogoMark size={36} logoUrl="/images/lst-one-logo.png" alt="LST Business Suite" />
          <span className="auth-brand-name">LST Business Suite</span>
        </Link>

        <div className="auth-heading">
          <h1>Sign in</h1>
          <p>Masuk dengan email atau API key divisi</p>
        </div>

        <div className="auth-tabs" role="group" aria-label="Metode masuk">
          <button
            type="button"
            className={`btn btn-sm auth-tab ${mode === "email" ? "btn-primary" : ""}`}
            aria-pressed={mode === "email"}
            onClick={() => { setMode("email"); setError(null); setFieldErrors({}); }}
          >
            Email &amp; Password
          </button>
          <button
            type="button"
            className={`btn btn-sm auth-tab ${mode === "api-key" ? "btn-primary" : ""}`}
            aria-pressed={mode === "api-key"}
            onClick={() => { setMode("api-key"); setError(null); setFieldErrors({}); }}
          >
            API Key Divisi
          </button>
        </div>

        {error && <div className="alert alert-error">{error}</div>}

        <form onSubmit={handleSubmit} noValidate className="grid auth-form">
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

          <button className="btn btn-primary btn-lg auth-submit" type="submit" disabled={submitting}>
            {submitting && <span className="spinner" />}
            {submitting ? "Signing in..." : "Sign in"}
          </button>
        </form>

        <p className="auth-footer">
          New organization?{" "}
          <Link href="/register" className="auth-link">
            Create workspace
          </Link>
        </p>
      </div>
    </main>
  );
}
