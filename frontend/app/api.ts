// The selected government lives in the URL as ?hallitus=<slug>.
// Without the parameter the current government is shown.

// Suffix for backend requests made from loaders (server side).
export function governmentQuery(request: Request): string {
  const slug = new URL(request.url).searchParams.get("hallitus");
  return slug ? `?government=${encodeURIComponent(slug)}` : "";
}

// Suffix for backend requests made from the browser.
export function governmentQueryFromParams(searchParams: URLSearchParams): string {
  const slug = searchParams.get("hallitus");
  return slug ? `?government=${encodeURIComponent(slug)}` : "";
}

// Keeps the government selection when linking inside the app.
export function withGovernmentSearch(
  path: string,
  searchParams: URLSearchParams
): string {
  const slug = searchParams.get("hallitus");
  if (!slug) return path;
  const separator = path.includes("?") ? "&" : "?";
  return `${path}${separator}hallitus=${encodeURIComponent(slug)}`;
}
