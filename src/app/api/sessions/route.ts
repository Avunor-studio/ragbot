import { NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/auth-guard";

export async function GET() {
  const { supabase, user } = await getAuthenticatedContext();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data, error } = await supabase
    .from("chat_sessions")
    .select("id, title, model, created_at, updated_at")
    .eq("user_id", user.id)
    .order("updated_at", { ascending: false })
    .limit(40);

  if (error) {
    console.error("[api/sessions] list error:", error.message);
    return NextResponse.json({ error: "Failed to fetch chat sessions." }, { status: 500 });
  }

  return NextResponse.json({ sessions: data ?? [] });
}
