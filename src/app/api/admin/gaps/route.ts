import { NextResponse } from "next/server";
import { requireOwnerContext } from "@/lib/auth-guard";

export async function GET(request: Request) {
  const ctx = await requireOwnerContext();
  if (!ctx.authorized) {
    return NextResponse.json(
      { error: ctx.status === 401 ? "Unauthorized" : "Forbidden: Owner access required" },
      { status: ctx.status }
    );
  }

  const { searchParams } = new URL(request.url);
  const status = searchParams.get("status")?.trim() || "open";

  let query = ctx.supabase
    .from("knowledge_gaps")
    .select(
      "id, query_text, rewritten_query, category_guess, best_score, source_reason, hit_count, status, resolved_doc_id, created_at, updated_at"
    )
    .order("hit_count", { ascending: false })
    .order("updated_at", { ascending: false })
    .limit(50);

  if (status === "open" || status === "resolved" || status === "dismissed") {
    query = query.eq("status", status);
  }

  const { data, error } = await query;
  if (error) {
    console.error("[api/admin/gaps] list error:", error.message);
    return NextResponse.json({ error: "Failed to load knowledge gaps." }, { status: 500 });
  }

  return NextResponse.json({ gaps: data ?? [] });
}
