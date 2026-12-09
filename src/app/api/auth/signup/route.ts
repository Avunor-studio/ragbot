import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase-server";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      email?: string;
      password?: string;
      fullName?: string;
      studentId?: string;
    };

    const email = body.email?.trim().toLowerCase() ?? "";
    const password = body.password ?? "";
    const fullName = body.fullName?.trim() ?? "";
    const studentId = body.studentId?.trim() ?? "";

    if (!email || !password || !fullName) {
      return NextResponse.json(
        { error: "Full name, email, and password are required." },
        { status: 400 }
      );
    }

    if (password.length < 6) {
      return NextResponse.json(
        { error: "Password must be at least 6 characters long." },
        { status: 400 }
      );
    }

    const supabase = await createSupabaseServerClient();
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
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    const requiresEmailConfirmation = Boolean(data.user && !data.session);

    return NextResponse.json({
      requiresEmailConfirmation,
      message: requiresEmailConfirmation
        ? "Account created! Please check your email inbox to confirm your address before signing in."
        : "Account created and signed in.",
    });
  } catch {
    return NextResponse.json({ error: "Failed to process signup request." }, { status: 500 });
  }
}
