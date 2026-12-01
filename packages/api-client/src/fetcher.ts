// Every generated request goes through this function (Orval "mutator").
// - Sends cookies: staff log in with a server session in an httpOnly cookie.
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

export const customFetch = async <T>(url: string, options: RequestInit = {}): Promise<T> => {
  const response = await fetch(url, { ...options, credentials: "include" });
  const text = response.status === 204 ? "" : await response.text();
  const body: unknown = text ? parseJson(text) : undefined;

  if (!response.ok) {
    throw new ApiError(response.status, body);
  }
  return body as T;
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
