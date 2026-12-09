import { NextResponse } from "next/server";
import { requireOwnerContext } from "@/lib/auth-guard";
import { KNOWLEDGE_CATEGORIES } from "@/lib/constants";

const VALID_CATEGORIES = new Set<string>(KNOWLEDGE_CATEGORIES.map((c) => c.value));

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await requireOwnerContext();
  if (!ctx.authorized) {
    return NextResponse.json(
      { error: ctx.status === 401 ? "Unauthorized" : "Forbidden: Owner access required" },
      { status: ctx.status }
    );
  }

  const { id } = await context.params;
  let body: {
    title?: string;
    category?: string;
    content?: string;
    sourceLabel?: string;
    isPublished?: boolean;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const updates: Record<string, unknown> = {};
  if (typeof body.title === "string" && body.title.trim()) updates.title = body.title.trim();
  if (typeof body.content === "string" && body.content.trim()) updates.content = body.content.trim();
  if (typeof body.sourceLabel === "string") updates.source_label = body.sourceLabel.trim() || "Jain University FET Handbook";
  if (typeof body.isPublished === "boolean") updates.is_published = body.isPublished;
  if (typeof body.category === "string") {
    if (!VALID_CATEGORIES.has(body.category.trim())) {
      return NextResponse.json({ error: "Invalid category." }, { status: 400 });
    }
    updates.category = body.category.trim();
  }

  if (Object.keys(updates).length === 0) {
    return NextResponse.json({ error: "No valid fields to update." }, { status: 400 });
  }

  const { data, error } = await ctx.supabase
    .from("knowledge_documents")
    .update(updates)
    .eq("id", id)
    .select("id, title, category, content, source_label, is_published, created_at, updated_at")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ document: data });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await requireOwnerContext();
  if (!ctx.authorized) {
    return NextResponse.json(
      { error: ctx.status === 401 ? "Unauthorized" : "Forbidden: Owner access required" },
      { status: ctx.status }
    );
  }

  const { id } = await context.params;
  const { error } = await ctx.supabase.from("knowledge_documents").delete().eq("id", id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
