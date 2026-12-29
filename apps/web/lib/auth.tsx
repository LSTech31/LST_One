"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { apiFetch, clearTokens, getAccessToken, getRefreshToken, setTokens } from "./api";

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  status: string;
  roles: string[];
}

export interface OrganizationProfile {
  id: string;
  name: string;
  slug: string;
  base_currency: string;
  timezone: string;
  status: string;
}

export interface BrandingProfile {
  app_name: string;
  company_name: string;
  primary_color: string;
  accent_color: string;
  login_headline: string;
  footer_text: string;
  logo_url?: string | null;
  custom_domain?: string | null;
}

interface AuthContextValue {
  user: UserProfile | null;
  organization: OrganizationProfile | null;
  branding: BrandingProfile;
  permissions: string[];
  loading: boolean;
  hasPermission: (key: string) => boolean;
  refreshSession: () => Promise<void>;
  refreshBranding: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  register: (payload: {
    organization_name: string;
    full_name: string;
    email: string;
    password: string;
    base_currency: string;
    timezone: string;
  }) => Promise<void>;
  logout: () => Promise<void>;
}

const DEFAULT_BRANDING: BrandingProfile = {
  app_name: "LST One",
  company_name: "ERP Kantor",
  primary_color: "#1E3A8A",
  accent_color: "#335C9E",
  login_headline: "Operasional kantor, keuangan, stok, dan SDM dalam satu tempat.",
  footer_text: "LST One - ERP Kantor",
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [organization, setOrganization] = useState<OrganizationProfile | null>(null);
  const [branding, setBranding] = useState<BrandingProfile>(DEFAULT_BRANDING);
  const [permissions, setPermissions] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  const applyBrandingVars = (b: BrandingProfile) => {
    if (typeof document === "undefined") return;
    const primary = b.primary_color || "#1E3A8A";
    const accent = b.accent_color || "#335C9E";
    document.documentElement.style.setProperty("--color-primary", primary);
    document.documentElement.style.setProperty("--brand-primary", primary);
    document.documentElement.style.setProperty("--brand-accent", accent);
  };

  const refreshBranding = useCallback(async () => {
    try {
      const b = await apiFetch<BrandingProfile>("/api/v1/branding/public");
      setBranding(b);
      applyBrandingVars(b);
    } catch {
      applyBrandingVars(DEFAULT_BRANDING);
    }
  }, []);

  const refreshSession = useCallback(async () => {
    const token = getAccessToken();
    if (!token) {
      setUser(null);
      setOrganization(null);
      setPermissions([]);
      setLoading(false);
      return;
    }
    try {
      const me = await apiFetch<{
        user: UserProfile;
        organization: OrganizationProfile;
        permissions: string[];
      }>("/api/v1/auth/me");
      setUser(me.user);
      setOrganization(me.organization);
      setPermissions(me.permissions);
    } catch {
      clearTokens();
      setUser(null);
      setOrganization(null);
      setPermissions([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshBranding();
    void refreshSession();
  }, [refreshBranding, refreshSession]);

  const login = async (email: string, password: string) => {
    const res = await apiFetch<{
      access_token: string;
      refresh_token: string;
      user: UserProfile;
      organization: OrganizationProfile;
      permissions: string[];
    }>("/api/v1/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    setTokens(res.access_token, res.refresh_token);
    setUser(res.user);
    setOrganization(res.organization);
    setPermissions(res.permissions);
    await refreshBranding();
  };

  const register = async (payload: {
    organization_name: string;
    full_name: string;
    email: string;
    password: string;
    base_currency: string;
    timezone: string;
  }) => {
    const res = await apiFetch<{
      access_token: string;
      refresh_token: string;
      user: UserProfile;
      organization: OrganizationProfile;
      permissions: string[];
    }>("/api/v1/auth/register", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    setTokens(res.access_token, res.refresh_token);
    setUser(res.user);
    setOrganization(res.organization);
    setPermissions(res.permissions);
    await refreshBranding();
  };

  const logout = async () => {
    const refresh = getRefreshToken();
    try {
      await apiFetch("/api/v1/auth/logout", {
        method: "POST",
        body: JSON.stringify({ refresh_token: refresh }),
      });
    } catch {
      // Clear local session regardless of network state
    }
    clearTokens();
    setUser(null);
    setOrganization(null);
    setPermissions([]);
  };

  const hasPermission = (key: string) => permissions.includes(key);

  return (
    <AuthContext.Provider
      value={{
        user,
        organization,
        branding,
        permissions,
        loading,
        hasPermission,
        refreshSession,
        refreshBranding,
        login,
        register,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
