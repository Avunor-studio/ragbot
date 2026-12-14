import { NextResponse } from "next/server";
import { extractText } from "unpdf";
import { requireOwnerContext } from "@/lib/auth-guard";
import { chunkDocumentText } from "@/lib/chunker";
import { KNOWLEDGE_CATEGORIES } from "@/lib/constants";
import { syncKnowledgeChunks } from "@/lib/knowledge-sync";

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_EXTRACTED_CHARS = 40_000;
const VALID_CATEGORIES = new Set<string>(KNOWLEDGE_CATEGORIES.map((c) => c.value));

function isPdfMagicBytes(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 5 &&
    bytes[0] === 0x25 && // %
    bytes[1] === 0x50 && // P
    bytes[2] === 0x44 && // D
    bytes[3] === 0x46 && // F
    bytes[4] === 0x2d // -
  );
}

function cleanFileNameToTitle(fileName: string): string {
  return fileName
    .replace(/\.[^.]+$/, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 180);
}

export async function POST(request: Request) {
  const ctx = await requireOwnerContext();
  if (!ctx.authorized) {
    return NextResponse.json(
      { error: ctx.status === 401 ? "Unauthorized" : "Forbidden: Owner access required" },
      { status: ctx.status }
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: "Invalid multipart form upload." }, { status: 400 });
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Please attach a PDF, TXT, or Markdown file." }, { status: 400 });
  }

  if (file.size === 0 || file.size > MAX_UPLOAD_BYTES) {
    return NextResponse.json(
      { error: "File must be non-empty and at most 5 MB." },
      { status: 400 }
    );
  }

  const lowerName = file.name.toLowerCase();
  const isPdf = lowerName.endsWith(".pdf") || file.type === "application/pdf";
  const isText =
    lowerName.endsWith(".txt") ||
    lowerName.endsWith(".md") ||
    file.type === "text/plain" ||
    file.type === "text/markdown";

  if (!isPdf && !isText) {
    return NextResponse.json(
      { error: "Only .pdf, .txt, and .md circulars/handbooks are supported." },
      { status: 415 }
    );
  }

  const arrayBuffer = await file.arrayBuffer();
  const bytes = new Uint8Array(arrayBuffer);

  let extractedText = "";
  let pageCount = 1;

  try {
    if (isPdf) {
      if (!isPdfMagicBytes(bytes)) {
        return NextResponse.json(
          { error: "Uploaded file is not a valid PDF document." },
          { status: 400 }
        );
      }
      const result = await extractText(bytes, { mergePages: true });
      pageCount = result.totalPages ?? 1;
      extractedText = (Array.isArray(result.text) ? result.text.join("\n\n") : result.text)
        .replace(/\u0000/g, "")
        .trim();
    } else {
      extractedText = new TextDecoder("utf-8", { fatal: false })
        .decode(bytes)
        .replace(/\u0000/g, "")
        .trim();
    }
  } catch (err) {
    console.error("[api/admin/knowledge/upload] parse error:", err);
    return NextResponse.json(
      { error: "Unable to extract readable text from this file. Ensure it is not a scanned image-only PDF." },
      { status: 422 }
    );
  }

  if (extractedText.length < 20) {
    return NextResponse.json(
      { error: "Very little readable text was found in this file. Scanned image PDFs require OCR first." },
      { status: 422 }
    );
  }

  const boundedText = extractedText.slice(0, MAX_EXTRACTED_CHARS);
  const chunks = chunkDocumentText(boundedText);
  const suggestedTitle = cleanFileNameToTitle(file.name) || "Uploaded College Circular";
  const mode = String(formData.get("mode") || "preview").trim();

  if (mode === "preview") {
    return NextResponse.json({
      fileName: file.name,
      pageCount,
      suggestedTitle,
      extractedText: boundedText,
      truncated: extractedText.length > MAX_EXTRACTED_CHARS,
      estimatedChunks: chunks.length,
    });
  }

  // Direct publish mode
  const title = String(formData.get("title") || suggestedTitle).trim().slice(0, 200);
  const category = String(formData.get("category") || "notices").trim();
  const sourceLabel =
    String(formData.get("sourceLabel") || file.name).trim().slice(0, 150) || file.name;
  const sourceUrl = String(formData.get("sourceUrl") || "").trim().slice(0, 300);

  if (!VALID_CATEGORIES.has(category)) {
    return NextResponse.json({ error: "Invalid category." }, { status: 400 });
  }

  if (sourceUrl) {
    try {
      const parsed = new URL(sourceUrl);
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
        return NextResponse.json({ error: "Invalid source URL." }, { status: 400 });
      }
    } catch {
      return NextResponse.json({ error: "Invalid source URL." }, { status: 400 });
    }
  }

  const { data, error } = await ctx.supabase
    .from("knowledge_documents")
    .insert({
      title,
      category,
      content: boundedText,
      source_label: sourceLabel,
      source_url: sourceUrl,
      is_published: true,
      created_by: ctx.user.id,
    })
    .select(
      "id, title, category, content, source_label, source_url, is_published, created_at, updated_at"
    )
    .single();

  if (error || !data) {
    console.error("[api/admin/knowledge/upload] insert error:", error?.message);
    return NextResponse.json({ error: "Failed to publish uploaded document." }, { status: 500 });
  }

  const syncMeta = await syncKnowledgeChunks(ctx.supabase, {
    id: data.id,
    title: data.title,
    content: data.content,
  });

  return NextResponse.json({ document: data, pageCount, ...syncMeta }, { status: 201 });
}
