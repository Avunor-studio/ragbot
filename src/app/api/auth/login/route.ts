import { NextResponse } from "next/server";
import { isConfiguredOwnerEmail } from "@/lib/auth-guard";
import { checkPersistentRateLimit } from "@/lib/rate-limit";
import { getClientIp, isValidEmail, parseJsonObject } from "@/lib/security";
import { createSupabaseServerClient } from "@/lib/supabase-server";

const LOGIN_RATE_LIMIT = 15;
const LOGIN_RATE_WINDOW_MS = 60_000;

export async function POST(request: Request) {
  try {
    const supabase = await createSupabaseServerClient();
    const ip = getClientIp(request);
    const rate = await checkPersistentRateLimit(
      supabase,
      `login:${ip}`,
      LOGIN_RATE_LIMIT,
      LOGIN_RATE_WINDOW_MS
    );
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many sign-in attempts. Please wait a minute and try again." },
        { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
      );
    }

    const body = await parseJsonObject(request);
    if (!body) {
      return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
    }

    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";

    if (!email || !password) {
      return NextResponse.json({ error: "Email and password are required." }, { status: 400 });
    }
    if (!isValidEmail(email) || password.length > 128) {
      return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
    }

    const { data, error } = await supabase.auth.signInWithPassword({ email, password });

    if (error || !data.user) {
      const msg = error?.message?.toLowerCase() ?? "";
      const safeError = msg.includes("email not confirmed")
        ? "Please confirm your email address before signing in."
        : "Invalid email or password.";
      return NextResponse.json({ error: safeError }, { status: 401 });
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("full_name, student_id, role")
      .eq("id", data.user.id)
      .maybeSingle();

    const role =
      profile?.role === "owner" && isConfiguredOwnerEmail(data.user.email) ? "owner" : "student";

    return NextResponse.json({
      user: {
        id: data.user.id,
        email: data.user.email,
        fullName: profile?.full_name || data.user.user_metadata?.full_name || "",
        studentId: profile?.student_id || data.user.user_metadata?.student_id || "",
        role,
      },
    });
  } catch (err) {
    console.error("[api/auth/login] error:", err);
    return NextResponse.json({ error: "Failed to process login request." }, { status: 500 });
  }
}
