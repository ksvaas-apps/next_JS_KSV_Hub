/**
 * Shared GraphQL client helper — calls the internal /api/graphql proxy.
 * Use this in all client-side pages and hooks.
 * Server-side route handlers that need direct Hasura access should use GQL_URL directly.
 */
export async function gql(
  query: string,
  variables?: Record<string, unknown>
): Promise<any> {
  const res = await fetch("/api/graphql", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (json.errors) throw new Error(json.errors[0]?.message || "GraphQL error");
  return json.data;
}
