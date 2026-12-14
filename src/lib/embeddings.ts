const EMBED_TIMEOUT_MS = 1800;
const EMBED_DIMENSION = 384;

function getEmbedEndpointConfig(): { url: string; apiKey: string } | null {
  const customUrl = process.env.SUPABASE_EMBED_FUNCTION_URL?.trim();
  const supabaseUrl = process.env.SUPABASE_URL?.trim();
  const apiKey =
    process.env.SUPABASE_EMBED_SECRET?.trim() ||
    process.env.SUPABASE_ANON_KEY?.trim() ||
    "";

  const url =
    customUrl ||
    (supabaseUrl ? `${supabaseUrl.replace(/\/+$/, "")}/functions/v1/embed` : "");

  if (!url || !apiKey) {
    return null;
  }

  return { url, apiKey };
}

function isValidVector(vec: unknown): vec is number[] {
  return (
    Array.isArray(vec) &&
    vec.length === EMBED_DIMENSION &&
    typeof vec[0] === "number" &&
    Number.isFinite(vec[0])
  );
}

/**
 * Formats a 384-dim number array into a pgvector literal string "[0.1,0.2,...]".
 */
export function formatPgVector(embedding: number[] | null): string | null {
  if (!embedding || !isValidVector(embedding)) return null;
  return `[${embedding.map((n) => Number(n.toFixed(6))).join(",")}]`;
}

/**
 * Generates a single 384-dim gte-small embedding using the free Supabase Edge Function.
 * Returns null cleanly if unavailable or timed out so RAG falls back to lexical FTS + trigram.
 */
export async function generateQueryEmbedding(text: string): Promise<number[] | null> {
  const config = getEmbedEndpointConfig();
  const trimmed = text.trim().slice(0, 1400);
  if (!config || !trimmed) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), EMBED_TIMEOUT_MS);

  try {
    const res = await fetch(config.url, {
      method: "POST",
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        apikey: config.apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ input: trimmed }),
    });

    if (!res.ok) return null;
    const data = (await res.json()) as { embedding?: unknown };
    return isValidVector(data.embedding) ? data.embedding : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Batch-generates embeddings for admin document chunks (max 20 per call).
 */
export async function generateBatchEmbeddings(
  texts: string[]
): Promise<Array<number[] | null>> {
  const config = getEmbedEndpointConfig();
  if (!config || texts.length === 0) {
    return texts.map(() => null);
  }

  const results: Array<number[] | null> = [];
  const batchSize = 15;

  for (let i = 0; i < texts.length; i += batchSize) {
    const slice = texts.slice(i, i + batchSize).map((t) => t.trim().slice(0, 1400));
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);

    try {
      const res = await fetch(config.url, {
        method: "POST",
        signal: controller.signal,
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
          apikey: config.apiKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ inputs: slice }),
      });

      if (!res.ok) {
        results.push(...slice.map(() => null));
        continue;
      }

      const data = (await res.json()) as { embeddings?: unknown[] };
      if (Array.isArray(data.embeddings) && data.embeddings.length === slice.length) {
        results.push(
          ...data.embeddings.map((vec) => (isValidVector(vec) ? vec : null))
        );
      } else {
        results.push(...slice.map(() => null));
      }
    } catch {
      results.push(...slice.map(() => null));
    } finally {
      clearTimeout(timer);
    }
  }

  return results;
}
