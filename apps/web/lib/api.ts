export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000";

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function getAccessToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem("lst_access_token");
}

export function getRefreshToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem("lst_refresh_token");
}

export function setTokens(accessToken: string, refreshToken: string): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem("lst_access_token", accessToken);
  window.localStorage.setItem("lst_refresh_token", refreshToken);
}

export function clearTokens(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem("lst_access_token");
  window.localStorage.removeItem("lst_refresh_token");
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = getAccessToken();
  const headers = new Headers(options.headers);
  if (!headers.has("Content-Type") && options.body) {
    headers.set("Content-Type", "application/json");
  }
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const resp = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
  });

  if (resp.status === 204) {
    return undefined as T;
  }

  let data: unknown = null;
  try {
    data = await resp.json();
  } catch {
    data = null;
  }

  if (!resp.ok) {
    const errObj =
      data && typeof data === "object" && "error" in data
        ? (data as { error: { code?: string; message?: string } }).error
        : null;
    throw new ApiError(
      resp.status,
      errObj?.code ?? "REQUEST_FAILED",
      errObj?.message ?? `Request failed with status ${resp.status}`
    );
  }

  return data as T;
}

export function formatMoney(amount: string | number, currency = "USD"): string {
  const num = typeof amount === "string" ? Number.parseFloat(amount) : amount;
  if (Number.isNaN(num)) return `${currency} 0.00`;
  const locale = currency.toUpperCase() === "IDR" ? "id-ID" : "en-US";
  const fractionDigits = currency.toUpperCase() === "IDR" ? 0 : 2;
  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
      minimumFractionDigits: fractionDigits,
      maximumFractionDigits: fractionDigits,
    }).format(num);
  } catch {
    return `${currency} ${num.toFixed(fractionDigits)}`;
  }
}
