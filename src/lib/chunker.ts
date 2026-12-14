export interface TextChunk {
  index: number;
  content: string;
}

const DEFAULT_CHUNK_SIZE = 850;
const DEFAULT_CHUNK_OVERLAP = 130;
const MAX_CHUNKS_PER_DOC = 25;

/**
 * Splits a college document into overlapping, paragraph-aware chunks suitable
 * for both PostgreSQL FTS and 384-dim pgvector semantic search.
 */
export function chunkDocumentText(
  rawText: string,
  options?: { chunkSize?: number; overlap?: number; maxChunks?: number }
): TextChunk[] {
  const chunkSize = Math.max(250, options?.chunkSize ?? DEFAULT_CHUNK_SIZE);
  const overlap = Math.min(Math.floor(chunkSize / 3), Math.max(0, options?.overlap ?? DEFAULT_CHUNK_OVERLAP));
  const maxChunks = Math.max(1, options?.maxChunks ?? MAX_CHUNKS_PER_DOC);

  const normalized = rawText
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  if (!normalized) {
    return [];
  }

  if (normalized.length <= chunkSize) {
    return [{ index: 0, content: normalized }];
  }

  const paragraphs = normalized
    .split(/\n\n+/)
    .map((p) => p.trim())
    .filter(Boolean);

  const pieces: string[] = [];
  let buffer = "";

  const flushBuffer = () => {
    const trimmed = buffer.trim();
    if (trimmed) {
      pieces.push(trimmed);
    }
    buffer = "";
  };

  for (const para of paragraphs) {
    if (para.length > chunkSize) {
      flushBuffer();
      // Split oversized paragraph by sentence boundaries or sliding window
      const sentences = para.split(/(?<=[.!?])\s+/);
      let sentenceBuf = "";
      for (const sentence of sentences) {
        if (sentence.length > chunkSize) {
          if (sentenceBuf.trim()) {
            pieces.push(sentenceBuf.trim());
            sentenceBuf = "";
          }
          for (let start = 0; start < sentence.length; start += chunkSize - overlap) {
            const slice = sentence.slice(start, start + chunkSize).trim();
            if (slice) pieces.push(slice);
            if (start + chunkSize >= sentence.length) break;
          }
        } else if ((sentenceBuf ? `${sentenceBuf} ${sentence}` : sentence).length > chunkSize) {
          if (sentenceBuf.trim()) pieces.push(sentenceBuf.trim());
          sentenceBuf = sentence;
        } else {
          sentenceBuf = sentenceBuf ? `${sentenceBuf} ${sentence}` : sentence;
        }
      }
      if (sentenceBuf.trim()) pieces.push(sentenceBuf.trim());
      continue;
    }

    const candidate = buffer ? `${buffer}\n\n${para}` : para;
    if (candidate.length > chunkSize) {
      flushBuffer();
      buffer = para;
    } else {
      buffer = candidate;
    }
  }
  flushBuffer();

  // Add light trailing overlap from previous chunk for continuity across boundaries
  const chunks: TextChunk[] = [];
  for (let i = 0; i < pieces.length && chunks.length < maxChunks; i++) {
    let content = pieces[i];
    if (i > 0 && overlap > 0) {
      const prev = pieces[i - 1];
      const tail = prev.slice(Math.max(0, prev.length - overlap)).trim();
      if (tail && !content.startsWith(tail)) {
        const prefixStart = tail.indexOf(" ");
        const cleanTail = prefixStart > 0 && prefixStart < 30 ? tail.slice(prefixStart + 1) : tail;
        if (cleanTail.length >= 25 && content.length + cleanTail.length + 2 <= chunkSize + overlap + 80) {
          content = `${cleanTail}\n${content}`;
        }
      }
    }
    chunks.push({ index: chunks.length, content });
  }

  return chunks;
}
