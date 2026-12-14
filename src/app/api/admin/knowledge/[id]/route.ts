import { NextResponse } from "next/server";
import { requireOwnerContext } from "@/lib/auth-guard";
import { KNOWLEDGE_CATEGORIES } from "@/lib/constants";
import { syncKnowledgeChunks } from "@/lib/knowledge-sync";
import { isValidUuid, parseJsonObject } from "@/lib/security";

const VALID_CATEGORIES = new Set<string>(KNOWLEDGE_CATEGORIES.map((c) => c.value));
const MAX_TITLE_CHARS = 200;
const MAX_SOURCE_LABEL_CHARS = 150;
const MAX_SOURCE_URL_CHARS = 300;
const MAX_CONTENT_CHARS = 40_000;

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
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Invalid document ID." }, { status: 400 });
  }

  const body = await parseJsonObject(request);
  if (!body) {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const updates: Record<string, unknown> = {};
  let needsChunkSync = false;

  if (typeof body.title === "string") {
    const trimmed = body.title.trim();
    if (!trimmed || trimmed.length > MAX_TITLE_CHARS) {
      return NextResponse.json(
        { error: `Title must be between 1 and ${MAX_TITLE_CHARS} characters.` },
        { status: 400 }
      );
    }
    updates.title = trimmed;
    needsChunkSync = true;
  }
  if (typeof body.content === "string") {
    const trimmed = body.content.trim();
    if (!trimmed || trimmed.length > MAX_CONTENT_CHARS) {
      return NextResponse.json(
        { error: `Content must be between 1 and ${MAX_CONTENT_CHARS} characters.` },
        { status: 400 }
      );
    }
    updates.content = trimmed;
    needsChunkSync = true;
  }
  if (typeof body.sourceLabel === "string") {
    const trimmed = body.sourceLabel.trim() || "Jain University FET Handbook";
    if (trimmed.length > MAX_SOURCE_LABEL_CHARS) {
      return NextResponse.json(
        { error: `Source label must be at most ${MAX_SOURCE_LABEL_CHARS} characters.` },
        { status: 400 }
      );
    }
    updates.source_label = trimmed;
  }
  if (typeof body.sourceUrl === "string") {
    const trimmed = body.sourceUrl.trim();
    if (!trimmed) {
      updates.source_url = "";
    } else {
      if (trimmed.length > MAX_SOURCE_URL_CHARS) {
        return NextResponse.json(
          { error: `Source URL must be at most ${MAX_SOURCE_URL_CHARS} characters.` },
          { status: 400 }
        );
      }
      try {
        const parsed = new URL(trimmed);
        if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
          return NextResponse.json({ error: "Source URL must use http or https." }, { status: 400 });
        }
        updates.source_url = parsed.toString();
      } catch {
        return NextResponse.json({ error: "Invalid Source URL." }, { status: 400 });
      }
    }
  }
  if (typeof body.isPublished === "boolean") {
    updates.is_published = body.isPublished;
  }
  if (typeof body.category === "string") {
    const trimmed = body.category.trim();
    if (!VALID_CATEGORIES.has(trimmed)) {
      return NextResponse.json({ error: "Invalid category." }, { status: 400 });
    }
    updates.category = trimmed;
  }

  if (Object.keys(updates).length === 0) {
    return NextResponse.json({ error: "No valid fields to update." }, { status: 400 });
  }

  const { data, error } = await ctx.supabase
    .from("knowledge_documents")
    .update(updates)
    .eq("id", id)
    .select(
      "id, title, category, content, source_label, source_url, is_published, created_at, updated_at"
    )
    .maybeSingle();

  if (error) {
    console.error("[api/admin/knowledge/[id]] update error:", error.message);
    return NextResponse.json({ error: "Failed to update knowledge document." }, { status: 500 });
  }

  if (!data) {
    return NextResponse.json({ error: "Knowledge document not found." }, { status: 404 });
  }

  let chunkMeta: { chunkCount?: number; embeddedCount?: number } = {};
  if (needsChunkSync) {
    chunkMeta = await syncKnowledgeChunks(ctx.supabase, {
      id: data.id,
      title: data.title,
      content: data.content,
    });
  }

  return NextResponse.json({ document: data, ...chunkMeta });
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
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Invalid document ID." }, { status: 400 });
  }

  const { data, error } = await ctx.supabase
    .from("knowledge_documents")
    .delete()
    .eq("id", id)
    .select("id");

  if (error) {
    console.error("[api/admin/knowledge/[id]] delete error:", error.message);
    return NextResponse.json({ error: "Failed to delete knowledge document." }, { status: 500 });
  }

  if (!data || data.length === 0) {
    return NextResponse.json({ error: "Knowledge document not found." }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
