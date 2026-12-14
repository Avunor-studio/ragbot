import type { SupabaseClient } from "@supabase/supabase-js";
import { chunkDocumentText } from "@/lib/chunker";
import { formatPgVector, generateBatchEmbeddings } from "@/lib/embeddings";

/**
 * Splits a knowledge document into overlapping chunks, generates free 384-dim
 * Supabase gte-small embeddings (when configured), and syncs public.knowledge_chunks.
 */
export async function syncKnowledgeChunks(
  supabase: SupabaseClient,
  doc: { id: string; title: string; content: string }
): Promise<{ chunkCount: number; embeddedCount: number }> {
  const chunks = chunkDocumentText(doc.content);
  if (chunks.length === 0) {
    await supabase.from("knowledge_chunks").delete().eq("document_id", doc.id);
    return { chunkCount: 0, embeddedCount: 0 };
  }

  const textsToEmbed = chunks.map((c) => `${doc.title}\n${c.content}`.slice(0, 1400));
  const embeddings = await generateBatchEmbeddings(textsToEmbed);

  // Replace chunks for this document
  const { error: deleteErr } = await supabase
    .from("knowledge_chunks")
    .delete()
    .eq("document_id", doc.id);

  if (deleteErr) {
    console.error("[knowledge-sync] failed clearing old chunks:", deleteErr.message);
  }

  let embeddedCount = 0;
  const rows = chunks.map((chunk, i) => {
    const vec = formatPgVector(embeddings[i] ?? null);
    if (vec) embeddedCount++;
    return {
      document_id: doc.id,
      chunk_index: chunk.index,
      content: chunk.content,
      ...(vec ? { embedding: vec } : {}),
    };
  });

  const { error: insertErr } = await supabase.from("knowledge_chunks").insert(rows);
  if (insertErr) {
    console.error("[knowledge-sync] failed inserting chunks:", insertErr.message);
    return { chunkCount: 0, embeddedCount: 0 };
  }

  return { chunkCount: rows.length, embeddedCount };
}
