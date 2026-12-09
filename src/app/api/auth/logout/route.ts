import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase-server";

export async function POST() {
  try {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.signOut();
    if (error) {
      console.error("[api/auth/logout] signOut error:", error.message);
      return NextResponse.json({ error: "Failed to sign out." }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[api/auth/logout] error:", err);
    return NextResponse.json({ error: "Failed to sign out." }, { status: 500 });
  }
}
