import { NextResponse } from "next/server";
import { requireOwnerContext } from "@/lib/auth-guard";
import { KNOWLEDGE_CATEGORIES } from "@/lib/constants";
import { syncKnowledgeChunks } from "@/lib/knowledge-sync";
import { isValidUuid, parseJsonObject, sanitizePostgrestSearch } from "@/lib/security";

const VALID_CATEGORIES = new Set<string>(KNOWLEDGE_CATEGORIES.map((c) => c.value));
const MAX_TITLE_CHARS = 200;
const MAX_SOURCE_LABEL_CHARS = 150;
const MAX_SOURCE_URL_CHARS = 300;
const MAX_CONTENT_CHARS = 40_000;

function sanitizeOptionalSourceUrl(raw: unknown): { ok: true; value: string } | { ok: false } {
  if (raw === undefined || raw === null || raw === "") return { ok: true, value: "" };
  if (typeof raw !== "string") return { ok: false };
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, value: "" };
  if (trimmed.length > MAX_SOURCE_URL_CHARS) return { ok: false };
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return { ok: false };
    }
    return { ok: true, value: parsed.toString() };
  } catch {
    return { ok: false };
  }
}

export async function GET(request: Request) {
  const ctx = await requireOwnerContext();
  if (!ctx.authorized) {
    return NextResponse.json(
      { error: ctx.status === 401 ? "Unauthorized" : "Forbidden: Owner access required" },
      { status: ctx.status }
    );
  }

  const { searchParams } = new URL(request.url);
  const category = searchParams.get("category")?.trim() || "";
  const rawQuery = searchParams.get("q") || "";
  const safeQuery = sanitizePostgrestSearch(rawQuery);

  let dbQuery = ctx.supabase
    .from("knowledge_documents")
    .select(
      "id, title, category, content, source_label, source_url, is_published, created_at, updated_at"
    )
    .order("updated_at", { ascending: false });

  if (category && VALID_CATEGORIES.has(category)) {
    dbQuery = dbQuery.eq("category", category);
  }

  if (safeQuery) {
    dbQuery = dbQuery.or(`title.ilike.%${safeQuery}%,content.ilike.%${safeQuery}%`);
  }

  const { data, error } = await dbQuery;
  if (error) {
    console.error("[api/admin/knowledge] list error:", error.message);
    return NextResponse.json({ error: "Failed to load knowledge documents." }, { status: 500 });
  }

  return NextResponse.json({ documents: data ?? [] });
}

export async function POST(request: Request) {
  const ctx = await requireOwnerContext();
  if (!ctx.authorized) {
    return NextResponse.json(
      { error: ctx.status === 401 ? "Unauthorized" : "Forbidden: Owner access required" },
      { status: ctx.status }
    );
  }

  const body = await parseJsonObject(request);
  if (!body) {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const title = typeof body.title === "string" ? body.title.trim() : "";
  const category = typeof body.category === "string" ? body.category.trim() : "";
  const content = typeof body.content === "string" ? body.content.trim() : "";
  const sourceLabel =
    (typeof body.sourceLabel === "string" ? body.sourceLabel.trim() : "") ||
    "Jain University FET Handbook";
  const isPublished = typeof body.isPublished === "boolean" ? body.isPublished : true;
  const resolveGapId = typeof body.resolveGapId === "string" ? body.resolveGapId.trim() : "";

  const urlCheck = sanitizeOptionalSourceUrl(body.sourceUrl);
  if (!urlCheck.ok) {
    return NextResponse.json(
      { error: "Source URL must be a valid http(s) URL (max 300 characters)." },
      { status: 400 }
    );
  }

  if (!title || !content || !VALID_CATEGORIES.has(category)) {
    return NextResponse.json(
      { error: "Valid title, category, and content are required." },
      { status: 400 }
    );
  }

  if (
    title.length > MAX_TITLE_CHARS ||
    sourceLabel.length > MAX_SOURCE_LABEL_CHARS ||
    content.length > MAX_CONTENT_CHARS
  ) {
    return NextResponse.json(
      { error: "One or more fields exceed the maximum allowed length." },
      { status: 400 }
    );
  }

  const { data, error } = await ctx.supabase
    .from("knowledge_documents")
    .insert({
      title,
      category,
      content,
      source_label: sourceLabel,
      source_url: urlCheck.value,
      is_published: isPublished,
      created_by: ctx.user.id,
    })
    .select(
      "id, title, category, content, source_label, source_url, is_published, created_at, updated_at"
    )
    .single();

  if (error || !data) {
    console.error("[api/admin/knowledge] insert error:", error?.message);
    return NextResponse.json({ error: "Failed to create knowledge document." }, { status: 500 });
  }

  const chunkMeta = await syncKnowledgeChunks(ctx.supabase, {
    id: data.id,
    title: data.title,
    content: data.content,
  });

  if (resolveGapId && isValidUuid(resolveGapId)) {
    await ctx.supabase
      .from("knowledge_gaps")
      .update({ status: "resolved", resolved_doc_id: data.id })
      .eq("id", resolveGapId);
  }

  return NextResponse.json({ document: data, ...chunkMeta }, { status: 201 });
}
