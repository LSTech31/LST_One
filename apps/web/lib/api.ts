export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000";

const DEFAULT_TIMEOUT_MS = 15000;

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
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
  options: RequestInit = {},
  timeoutMs = DEFAULT_TIMEOUT_MS
): Promise<T> {
  const token = getAccessToken();
  const headers = new Headers(options.headers);
  if (!headers.has("Content-Type") && options.body) {
    headers.set("Content-Type", "application/json");
  }
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let resp: Response;
  try {
    resp = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers,
      signal: options.signal ?? controller.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new ApiError(
        408,
        "TIMEOUT",
        "Request timed out. Please check that the API server is reachable and try again."
      );
    }
    throw new ApiError(
      0,
      "NETWORK_ERROR",
      "Unable to reach the server. Please check your connection and try again."
    );
  } finally {
    clearTimeout(timer);
  }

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
        ? (data as { error: { code?: string; message?: string; details?: unknown } }).error
        : null;
    let message = errObj?.message ?? `Request failed with status ${resp.status}`;
    if (errObj?.code === "VALIDATION_ERROR" && Array.isArray(errObj.details) && errObj.details.length > 0) {
      const first = errObj.details[0] as { msg?: string; loc?: (string | number)[] };
      const field = first.loc ? first.loc[first.loc.length - 1] : "";
      if (first.msg) {
        const cleanMsg = first.msg.replace(/^Value error,\s*/i, "");
        message = field ? `${String(field)}: ${cleanMsg}` : cleanMsg;
      }
    }
    throw new ApiError(
      resp.status,
      errObj?.code ?? "REQUEST_FAILED",
      message,
      errObj?.details
    );
  }

  return data as T;
}

export function formatMoney(amount: string | number, currency = "USD"): string {
  const num = typeof amount === "string" ? Number.parseFloat(amount) : amount;
  if (Number.isNaN(num)) return `${currency} 0.00`;
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(num);
  } catch {
    return `${currency} ${num.toFixed(2)}`;
  }
}
