export interface Employee {
  id: number;
  username: string;
  capabilities: string[];
}

export interface Session {
  employee: Employee | null;
  csrf_token: string;
  telegram_available?: boolean;
  telegram_sdk?: boolean;
}

export interface Page<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    public fields?: Record<string, unknown>,
  ) {
    super(code);
  }
}

type RequestOptions = {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  data?: object;
  etag?: string;
  idempotent?: boolean;
  signal?: AbortSignal;
};

export class SellerApi {
  private csrf = "";
  private pending = new Map<string, string>();
  onExpired?: () => void;

  constructor(
    private fetcher: typeof fetch = (input, options) => fetch(input, options),
    private operationKey = () => crypto.randomUUID(),
  ) {}

  async session() {
    const session = (await this.request<Session>("session/")).data;
    this.csrf = session.csrf_token;
    return session;
  }

  async authenticate(path: "login/" | "telegram/login/", data: object) {
    const session = (
      await this.request<Session>(path, { method: "POST", data })
    ).data;
    this.csrf = session.csrf_token;
    this.pending.clear();
    return session;
  }

  async signOut(all = false) {
    await this.request(all ? "sessions/revoke/" : "logout/", {
      method: "POST",
    });
    this.csrf = "";
    this.pending.clear();
  }

  async request<T>(
    path: string,
    options: RequestOptions = {},
  ): Promise<{ data: T; etag: string | null }> {
    if (!/^[a-z0-9][a-z0-9/-]*\/(?:\?.*)?$/.test(path) || path.includes("//"))
      throw new ApiError(0, "invalid_path");
    const method = options.method ?? "GET";
    const headers = new Headers({ Accept: "application/json" });
    const data = options.data;
    const encoded =
      data instanceof FormData || !data ? undefined : JSON.stringify(data);
    const signature =
      options.idempotent && encoded ? path + "\n" + encoded : undefined;
    if (method !== "GET") headers.set("X-CSRFToken", this.csrf);
    if (encoded) headers.set("Content-Type", "application/json");
    if (options.etag) headers.set("If-Match", options.etag);
    if (signature) {
      const key = this.pending.get(signature) ?? this.operationKey();
      this.pending.set(signature, key);
      headers.set("Idempotency-Key", key);
    }
    let response: Response;
    try {
      response = await this.fetcher("/api/seller/v1/" + path, {
        method,
        headers,
        body: data instanceof FormData ? data : encoded,
        credentials: "same-origin",
        redirect: "error",
        signal: options.signal,
      });
    } catch (error) {
      if (options.signal?.aborted) throw error;
      throw new ApiError(0, "network_uncertain");
    }
    if (
      response.status === 401 &&
      path !== "login/" &&
      path !== "telegram/login/"
    ) {
      this.csrf = "";
      this.pending.clear();
      this.onExpired?.();
    }
    if (response.status === 204) {
      if (signature) this.pending.delete(signature);
      return { data: undefined as T, etag: null };
    }
    let payload;
    try {
      payload = await response.json();
    } catch {
      throw new ApiError(response.status, "invalid_response");
    }
    if (!response.ok) {
      if (
        signature &&
        response.status < 500 &&
        response.status !== 429 &&
        response.status !== 403
      )
        this.pending.delete(signature);
      throw new ApiError(
        response.status,
        payload.code ?? "request_failed",
        payload.fields,
      );
    }
    if (signature) this.pending.delete(signature);
    return { data: payload as T, etag: response.headers.get("ETag") };
  }
}

export const api = new SellerApi();

export function query(
  path: string,
  params: Record<string, string | number | undefined>,
) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params))
    if (value !== undefined && value !== "") search.set(key, String(value));
  return path + (search.size ? "?" + search : "");
}
