import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase-server";
import { isConfiguredOwnerEmail } from "@/lib/auth-guard";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { email?: string; password?: string };
    const email = body.email?.trim().toLowerCase() ?? "";
    const password = body.password ?? "";

    if (!email || !password) {
      return NextResponse.json({ error: "Email and password are required." }, { status: 400 });
    }

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });

    if (error || !data.user) {
      return NextResponse.json(
        { error: error?.message || "Invalid email or password." },
        { status: 401 }
      );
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
  } catch {
    return NextResponse.json({ error: "Failed to process login request." }, { status: 500 });
  }
}
