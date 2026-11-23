import { NextResponse, type NextRequest } from "next/server";

/**
 * Optimistische Prüfung: ohne Session-Cookie → /login.
 * Die eigentliche Prüfung (Signatur, aktive Person, Rechte) passiert in Seiten und API-Routen.
 */
export function proxy(request: NextRequest) {
  if (request.cookies.has("napram-session")) return NextResponse.next();
  const url = new URL("/login", request.url);
  const next = request.nextUrl.pathname + request.nextUrl.search;
  if (next !== "/") url.searchParams.set("next", next);
  return NextResponse.redirect(url);
}

export const config = {
  // Alles außer Login, API (antwortet selbst mit 401), Next-Interna und statischen Dateien
  matcher: ["/((?!login|api|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|ico|webmanifest)$).*)"],
};
