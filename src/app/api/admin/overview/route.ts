import { NextResponse } from "next/server";
import { requireOwnerContext } from "@/lib/auth-guard";

export async function GET() {
  const ctx = await requireOwnerContext();
  if (!ctx.authorized) {
    return NextResponse.json(
      { error: ctx.status === 401 ? "Unauthorized" : "Forbidden: Owner access required" },
      { status: ctx.status }
    );
  }

  const { supabase } = ctx;

  const [statsRes, studentsRes, sessionsRes, docsRes] = await Promise.all([
    supabase.rpc("get_admin_stats"),
    supabase
      .from("profiles")
      .select("id, email, full_name, student_id, role, created_at")
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("chat_sessions")
      .select("id, user_id, title, model, created_at, updated_at")
      .order("updated_at", { ascending: false })
      .limit(20),
    supabase
      .from("knowledge_documents")
      .select("category, is_published"),
  ]);

  if (statsRes.error) {
    return NextResponse.json({ error: statsRes.error.message }, { status: 500 });
  }

  const categoryBreakdown: Record<string, number> = {};
  for (const row of docsRes.data ?? []) {
    categoryBreakdown[row.category] = (categoryBreakdown[row.category] ?? 0) + 1;
  }

  return NextResponse.json({
    stats: statsRes.data,
    categoryBreakdown,
    students: studentsRes.data ?? [],
    recentSessions: sessionsRes.data ?? [],
  });
}
