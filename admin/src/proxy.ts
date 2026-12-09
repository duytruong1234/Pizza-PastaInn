// Next.js Proxy — kiểm tra cookie JWT admin_token, redirect về login nếu chưa đăng nhập
import { NextRequest, NextResponse } from "next/server";

const AUTH_PATHS = ["/auth/sign-in"];

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  // Redirect sign-up → sign-in (admin không cần đăng ký)
  if (pathname.startsWith("/auth/sign-up")) {
    return NextResponse.redirect(new URL("/auth/sign-in", request.url));
  }

  const isAuthPath = AUTH_PATHS.some((p) => pathname.startsWith(p));
  const tokenCookie = request.cookies.get("admin_token")?.value;

  if (!isAuthPath && !tokenCookie) {
    const signInUrl = new URL("/auth/sign-in", request.url);
    const nextPath = `${pathname}${search}`;
    if (nextPath && nextPath !== "/" && nextPath.startsWith("/") && !nextPath.startsWith("//")) {
      signInUrl.searchParams.set("callbackUrl", nextPath);
    }
    return NextResponse.redirect(signInUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|images|.*\\..*).*)"],
};
