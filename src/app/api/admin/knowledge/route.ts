import { NextResponse } from "next/server";
import { requireOwnerContext } from "@/lib/auth-guard";
import { KNOWLEDGE_CATEGORIES } from "@/lib/constants";

const VALID_CATEGORIES = new Set<string>(KNOWLEDGE_CATEGORIES.map((c) => c.value));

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
  const query = searchParams.get("q")?.trim() || "";

  let dbQuery = ctx.supabase
    .from("knowledge_documents")
    .select("id, title, category, content, source_label, is_published, created_at, updated_at")
    .order("updated_at", { ascending: false });

  if (category && VALID_CATEGORIES.has(category)) {
    dbQuery = dbQuery.eq("category", category);
  }

  if (query) {
    dbQuery = dbQuery.or(`title.ilike.%${query}%,content.ilike.%${query}%`);
  }

  const { data, error } = await dbQuery;
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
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

  const title = body.title?.trim() ?? "";
  const category = body.category?.trim() ?? "";
  const content = body.content?.trim() ?? "";
  const sourceLabel = body.sourceLabel?.trim() || "Jain University FET Handbook";
  const isPublished = body.isPublished ?? true;

  if (!title || !content || !VALID_CATEGORIES.has(category)) {
    return NextResponse.json(
      { error: "Valid title, category, and content are required." },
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
      is_published: isPublished,
      created_by: ctx.user.id,
    })
    .select("id, title, category, content, source_label, is_published, created_at, updated_at")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ document: data }, { status: 201 });
}
