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

  const [statsRes, studentsRes, sessionsRes, docsRes, gapsRes] = await Promise.all([
    supabase.rpc("get_admin_stats"),
    supabase
      .from("profiles")
      .select("id, email, full_name, student_id, role, department, academic_year, created_at")
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("chat_sessions")
      .select("id, user_id, title, model, created_at, updated_at")
      .order("updated_at", { ascending: false })
      .limit(20),
    supabase.from("knowledge_documents").select("category, is_published"),
    supabase
      .from("knowledge_gaps")
      .select(
        "id, query_text, rewritten_query, category_guess, best_score, source_reason, hit_count, status, resolved_doc_id, created_at, updated_at"
      )
      .order("hit_count", { ascending: false })
      .order("updated_at", { ascending: false })
      .limit(50),
  ]);

  if (statsRes.error || studentsRes.error || sessionsRes.error || docsRes.error) {
    console.error("[api/admin/overview] query errors:", {
      stats: statsRes.error?.message,
      students: studentsRes.error?.message,
      sessions: sessionsRes.error?.message,
      docs: docsRes.error?.message,
    });
    return NextResponse.json({ error: "Failed to load admin overview." }, { status: 500 });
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
    gaps: gapsRes.data ?? [],
  });
}
