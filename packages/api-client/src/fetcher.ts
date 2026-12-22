// Every generated request goes through this function (Orval "mutator").
// - Sends cookies: staff log in with a server session in an httpOnly cookie.
// - Sends the CSRF token: on a POST, PATCH, PUT or DELETE, the XSRF-TOKEN cookie the API set goes
//   back in the X-XSRF-TOKEN header (the API refuses a staff change without it).
// - Throws ApiError on 4xx/5xx, carrying the server's RFC 9457 ProblemDetail body.
// URLs are relative (/api/v1/...): each app proxies /api to the Spring Boot API.

export class ApiError extends Error {
  readonly status: number;
  /** Parsed application/problem+json body (has a stable `code`), or raw text. */
  readonly problem: unknown;

  constructor(status: number, problem: unknown) {
    super(`API request failed with status ${status}`);
    this.name = "ApiError";
    this.status = status;
    this.problem = problem;
  }
}

// On the server (TanStack Start SSR), there is no browser dev proxy for /api, so resolve
// relative paths against API_URL (defaulting to http://localhost:8080).
const readServerApiBase = (): string => {
  const g = globalThis as { process?: { env?: Record<string, string | undefined> } };
  return g.process?.env?.API_URL ?? "http://localhost:8080";
};

export const resolveApiUrl = (url: string, serverBaseUrl?: string): string => {
  if (!url.startsWith("/")) return url;
  if (serverBaseUrl !== undefined) {
    return `${serverBaseUrl.replace(/\/$/, "")}${url}`;
  }
  if (typeof window !== "undefined") return url;
  const base = readServerApiBase();
  return base ? `${base.replace(/\/$/, "")}${url}` : url;
};

export const customFetch = async <T>(url: string, options: RequestInit = {}): Promise<T> => {
  const response = await fetch(resolveApiUrl(url), {
    ...options,
    headers: withCsrf(options),
    credentials: "include",
  });
  const text = response.status === 204 ? "" : await response.text();
  const body: unknown = text ? parseJson(text) : undefined;

  if (!response.ok) {
    throw new ApiError(response.status, body);
  }
  return body as T;
};

const safeMethods = new Set(["GET", "HEAD", "OPTIONS"]);

/** The request's headers, plus X-XSRF-TOKEN when it changes something and the cookie is there. */
export const withCsrf = (options: RequestInit, cookies = readCookies()): HeadersInit | undefined => {
  const method = (options.method ?? "GET").toUpperCase();
  const token = safeMethods.has(method) ? undefined : cookieValue(cookies, "XSRF-TOKEN");
  if (token === undefined) return options.headers;
  const headers = new Headers(options.headers);
  headers.set("X-XSRF-TOKEN", token);
  return headers;
};

// The storefront also renders on the server, where there is no document (and no staff session).
const readCookies = (): string => (typeof document === "undefined" ? "" : document.cookie);

const cookieValue = (cookies: string, name: string): string | undefined => {
  for (const part of cookies.split(";")) {
    const [key, ...value] = part.trim().split("=");
    if (key === name) return decodeURIComponent(value.join("="));
  }
  return undefined;
};

const parseJson = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
};

// Picked up by the generated React Query hooks for their error and body types.
export type ErrorType<_Error> = ApiError;
export type BodyType<Body> = Body;
