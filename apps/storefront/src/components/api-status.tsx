import { usePing } from "@solid-tech/api-client";

// Proves the whole chain: contract -> generated client -> /api proxy -> Spring Boot API.
// Runs in the browser after the page loads (no server-side prefetch yet).
export function ApiStatus() {
  const ping = usePing();

  if (ping.isPending) return <p>API: checking…</p>;
  if (ping.isError) return <p>API: not reachable (is the Spring Boot app running?)</p>;
  return <p>API: {ping.data.status}</p>;
}
