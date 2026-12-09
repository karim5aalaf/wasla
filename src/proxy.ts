import { NextResponse, type NextRequest } from "next/server";

// Optimistic check only: the real session check happens on the server in every page and action.
export function proxy(request: NextRequest) {
  const hasSession = request.cookies.has("wasla_session");
  if (!hasSession) {
    const url = new URL("/login", request.url);
    url.searchParams.set("next", request.nextUrl.pathname);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/dashboard/:path*"],
};
