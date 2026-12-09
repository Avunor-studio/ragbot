import { NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { isValidUuid } from "@/lib/security";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { supabase, user } = await getAuthenticatedContext();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Invalid session ID." }, { status: 400 });
  }

  const { data: session, error: sessionErr } = await supabase
    .from("chat_sessions")
    .select("id, title, model, created_at, updated_at")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (sessionErr) {
    console.error("[api/sessions/[id]] get session error:", sessionErr.message);
    return NextResponse.json({ error: "Failed to load session." }, { status: 500 });
  }
  if (!session) {
    return NextResponse.json({ error: "Session not found" }, { status: 404 });
  }

  const { data: messages, error: msgErr } = await supabase
    .from("chat_messages")
    .select("id, role, content, sources, model, created_at")
    .eq("session_id", id)
    .eq("user_id", user.id)
    .order("created_at", { ascending: true });

  if (msgErr) {
    console.error("[api/sessions/[id]] get messages error:", msgErr.message);
    return NextResponse.json({ error: "Failed to load messages." }, { status: 500 });
  }

  return NextResponse.json({ session, messages: messages ?? [] });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { supabase, user } = await getAuthenticatedContext();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Invalid session ID." }, { status: 400 });
  }

  const { data, error } = await supabase
    .from("chat_sessions")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id)
    .select("id");

  if (error) {
    console.error("[api/sessions/[id]] delete error:", error.message);
    return NextResponse.json({ error: "Failed to delete session." }, { status: 500 });
  }

  if (!data || data.length === 0) {
    return NextResponse.json({ error: "Session not found" }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
