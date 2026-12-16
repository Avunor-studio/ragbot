import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isConfiguredOwnerEmail, verifySameOrigin } from "@/lib/security";

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isAuthPage = pathname === "/login" || pathname === "/signup";
  const isApiRoute = pathname.startsWith("/api/");
  const isWebhookRoute = pathname.startsWith("/api/integrations/");
  const isAdminPage = pathname === "/admin" || pathname.startsWith("/admin/");
  const isAdminApi = pathname.startsWith("/api/admin");

  // Defense-in-depth CSRF protection on browser state-changing API requests
  // (Server-to-server webhooks verify cryptographic secret headers inside their own handlers)
  if (
    isApiRoute &&
    !isWebhookRoute &&
    MUTATING_METHODS.has(request.method) &&
    !verifySameOrigin(request)
  ) {
    return NextResponse.json(
      { error: "Forbidden: cross-origin request blocked." },
      { status: 403 }
    );
  }

  let response = NextResponse.next({
    request,
  });

  const url = process.env.SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    if (isApiRoute && !isWebhookRoute) {
      return NextResponse.json(
        { error: "Server authentication is not configured." },
        { status: 503 }
      );
    }
    return response;
  }

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet: Array<{ name: string; value: string; options?: CookieOptions }>) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, {
            ...options,
            httpOnly: true,
            sameSite: "lax",
            secure: process.env.NODE_ENV === "production",
          })
        );
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Redirect already authenticated users away from /login and /signup
  if (user && isAuthPage) {
    const homeUrl = request.nextUrl.clone();
    homeUrl.pathname = "/";
    return NextResponse.redirect(homeUrl);
  }

  // Strictly protect Owner-only Admin routes across edge, server component, API, and RLS
  if (isAdminApi || isAdminPage) {
    if (!user) {
      if (isAdminApi) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
      const loginUrl = request.nextUrl.clone();
      loginUrl.pathname = "/login";
      return NextResponse.redirect(loginUrl);
    }

    let isOwner = isConfiguredOwnerEmail(user.email);
    if (!isOwner) {
      const { data: dbIsOwner } = await supabase.rpc("is_owner");
      isOwner = dbIsOwner === true;
    }

    if (!isOwner) {
      if (isAdminApi) {
        return NextResponse.json(
          { error: "Forbidden: Owner access required" },
          { status: 403 }
        );
      }
      const homeUrl = request.nextUrl.clone();
      homeUrl.pathname = "/";
      return NextResponse.redirect(homeUrl);
    }
  }

  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|widget\\.js).*)"],
};
