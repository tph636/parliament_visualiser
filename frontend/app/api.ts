// The selected government lives in the URL as ?hallitus=<slug>.
// Without the parameter the current government is shown.

import { redirect } from "react-router";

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

// Member pages only show the governments the member sat in parliament
// during. When the requested government (or the default current one) does
// not include the member, send the visitor to the member's latest
// government instead of an empty page. Returns a redirect Response, or null
// when the current selection is fine.
export function memberGovernmentRedirect(
  request: Request,
  pathname: string,
  member: { in_government?: boolean; government_slugs?: string[] }
): Response | null {
  if (member.in_government !== false || !member.government_slugs?.length) {
    return null;
  }
  const slug = member.government_slugs[member.government_slugs.length - 1];
  return redirect(`${pathname}?hallitus=${encodeURIComponent(slug)}`);
}
