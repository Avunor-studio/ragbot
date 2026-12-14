import { NextResponse } from "next/server";
import { checkPersistentRateLimit } from "@/lib/rate-limit";
import { getClientIp, isValidEmail, parseJsonObject } from "@/lib/security";
import { createSupabaseServerClient } from "@/lib/supabase-server";

const SIGNUP_RATE_LIMIT = 10;
const SIGNUP_RATE_WINDOW_MS = 60_000;
const MAX_FULL_NAME_CHARS = 100;
const MAX_STUDENT_ID_CHARS = 40;
const MIN_PASSWORD_CHARS = 6;
const MAX_PASSWORD_CHARS = 128;

export async function POST(request: Request) {
  try {
    const supabase = await createSupabaseServerClient();
    const ip = getClientIp(request);
    const rate = await checkPersistentRateLimit(
      supabase,
      `signup:${ip}`,
      SIGNUP_RATE_LIMIT,
      SIGNUP_RATE_WINDOW_MS
    );
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many registration attempts. Please wait a minute and try again." },
        { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
      );
    }

    const body = await parseJsonObject(request);
    if (!body) {
      return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
    }

    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";
    const fullName = typeof body.fullName === "string" ? body.fullName.trim() : "";
    const studentId = typeof body.studentId === "string" ? body.studentId.trim() : "";

    if (!email || !password || !fullName) {
      return NextResponse.json(
        { error: "Full name, email, and password are required." },
        { status: 400 }
      );
    }

    if (!isValidEmail(email)) {
      return NextResponse.json({ error: "Please enter a valid email address." }, { status: 400 });
    }

    if (fullName.length > MAX_FULL_NAME_CHARS) {
      return NextResponse.json(
        { error: `Full name must be at most ${MAX_FULL_NAME_CHARS} characters.` },
        { status: 400 }
      );
    }

    if (studentId.length > MAX_STUDENT_ID_CHARS) {
      return NextResponse.json(
        { error: `Student ID must be at most ${MAX_STUDENT_ID_CHARS} characters.` },
        { status: 400 }
      );
    }

    if (password.length < MIN_PASSWORD_CHARS || password.length > MAX_PASSWORD_CHARS) {
      return NextResponse.json(
        {
          error: `Password must be between ${MIN_PASSWORD_CHARS} and ${MAX_PASSWORD_CHARS} characters long.`,
        },
        { status: 400 }
      );
    }

    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: fullName,
          student_id: studentId,
        },
      },
    });

    if (error) {
      console.error("[api/auth/signup] Supabase error:", error.message);
      const lower = error.message.toLowerCase();
      const safeMessage = lower.includes("already registered")
        ? "Unable to complete registration. If you already have an account, please sign in."
        : lower.includes("password")
          ? "Password does not meet security requirements."
          : "Unable to create account right now. Please check your details and try again.";
      return NextResponse.json({ error: safeMessage }, { status: 400 });
    }

    const requiresEmailConfirmation = Boolean(data.user && !data.session);

    return NextResponse.json({
      requiresEmailConfirmation,
      message: requiresEmailConfirmation
        ? "Account created! Please check your email inbox to confirm your address before signing in."
        : "Account created and signed in.",
    });
  } catch (err) {
    console.error("[api/auth/signup] error:", err);
    return NextResponse.json({ error: "Failed to process signup request." }, { status: 500 });
  }
}
