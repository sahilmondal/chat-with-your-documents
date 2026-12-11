/** Request shape passed by the Orval-generated hooks. */
export interface MutatorConfig {
  url: string;
  method: string;
  params?: Record<string, unknown>;
  headers?: Record<string, string>;
  data?: unknown;
  signal?: AbortSignal;
  responseType?: string;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

function defaultBaseUrl(): string {
  const fromEnv =
    typeof process !== "undefined" ? (process.env.NEXT_PUBLIC_API_URL as string | undefined) : undefined;
  return (fromEnv ?? "").replace(/\/$/, "");
}

let baseUrl = defaultBaseUrl();
let authToken: string | null = null;
let tokenListener: ((token: string) => void) | null = null;

/** Override the API base URL (defaults to `NEXT_PUBLIC_API_URL`, else same-origin). */
export function setApiBaseUrl(url: string): void {
  baseUrl = url.replace(/\/$/, "");
}

export function getApiBaseUrl(): string {
  return baseUrl;
}

/** Bearer token attached as `Authorization`; also captured automatically (see below). */
export function setAuthToken(token: string | null): void {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

/**
 * Registers a callback fired whenever a `set-auth-token` response header is
 * captured (Better Auth bearer plugin). The token is stored automatically too.
 */
export function onAuthTokenCaptured(listener: ((token: string) => void) | null): void {
  tokenListener = listener;
}

export function captureAuthTokenFrom(res: Response): void {
  const token = res.headers.get("set-auth-token");
  if (token) {
    authToken = token;
    tokenListener?.(token);
  }
}

function buildUrl(path: string, params?: Record<string, unknown>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params ?? {})) {
    if (value === undefined || value === null) continue;
    if (Array.isArray(value)) {
      for (const v of value) query.append(key, String(v));
    } else {
      query.append(key, String(value));
    }
  }
  const qs = query.toString();
  return `${baseUrl}${path}${qs ? `?${qs}` : ""}`;
}

export function buildHeaders(extra?: Record<string, string>): Record<string, string> {
  return {
    ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
    ...extra,
  };
}

/** Custom fetch instance used by all generated hooks. */
export async function apiMutator<T>(config: MutatorConfig): Promise<T> {
  const isForm = typeof FormData !== "undefined" && config.data instanceof FormData;
  const headers = buildHeaders(config.headers);
  if (isForm) {
    // Let fetch compute the multipart boundary; Orval passes a bare Content-Type.
    delete headers["Content-Type"];
    delete headers["content-type"];
  } else if (config.data !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  const res = await fetch(buildUrl(config.url, config.params), {
    method: config.method,
    headers,
    body: config.data === undefined ? undefined : isForm ? (config.data as FormData) : JSON.stringify(config.data),
    credentials: "include",
    signal: config.signal,
  });
  captureAuthTokenFrom(res);
  if (res.status === 204) return undefined as T;
  if (config.responseType === "blob" || config.responseType === "arraybuffer") {
    if (!res.ok) throw new ApiError(res.status, "REQUEST_FAILED", `Request failed (${res.status})`);
    return (config.responseType === "blob" ? await res.blob() : await res.arrayBuffer()) as T;
  }
  const text = await res.text();
  const isJson = (res.headers.get("content-type") ?? "").includes("application/json");
  const payload: unknown = isJson && text ? JSON.parse(text) : text;
  if (!res.ok) {
    const obj = payload as { error?: { code?: string; message?: string }; code?: string; message?: string } | null;
    const err = obj?.error ?? obj;
    throw new ApiError(res.status, err?.code ?? "REQUEST_FAILED", err?.message ?? `Request failed (${res.status})`);
  }
  return payload as T;
}
