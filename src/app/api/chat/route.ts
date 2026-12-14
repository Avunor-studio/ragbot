import { createHash } from "crypto";
import { NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import {
  KNOWLEDGE_CATEGORIES,
  type PreferredLanguage,
  SUPPORTED_LANGUAGES,
} from "@/lib/constants";
import {
  isAllowedFreeModel,
  OpenRouterConfigError,
  requestOpenRouterStream,
  resolveDefaultFreeModel,
} from "@/lib/openrouter";
import {
  buildCollegeSystemPrompt,
  extractFollowUps,
  getFallbackFollowUps,
  logKnowledgeGap,
  retrieveCollegeDocs,
  type RetrievalOutcome,
  type StudentContextProfile,
} from "@/lib/rag";
import { checkPersistentRateLimit } from "@/lib/rate-limit";
import { getClientIp, isValidUuid, parseJsonObject } from "@/lib/security";

const VALID_CATEGORIES = new Set<string>(KNOWLEDGE_CATEGORIES.map((c) => c.value));
const VALID_LANGUAGES = new Set<string>(SUPPORTED_LANGUAGES.map((l) => l.value));

const MAX_MESSAGE_CHARS = 2000;
const AUTH_RATE_LIMIT = 20;
const AUTH_RATE_WINDOW_MS = 60_000;
const GUEST_RATE_LIMIT = 12;
const GUEST_RATE_WINDOW_MS = 10 * 60_000;

interface ChatHistoryTurn {
  role: "user" | "assistant";
  content: string;
}

function hashGuestIp(ip: string): string {
  return createHash("sha256").update(`ragbot-guest:${ip}`).digest("hex").slice(0, 24);
}

function sanitizeGuestHistory(raw: unknown): ChatHistoryTurn[] {
  if (!Array.isArray(raw)) return [];
  const turns: ChatHistoryTurn[] = [];
  for (const item of raw.slice(-6)) {
    if (!item || typeof item !== "object") continue;
    const role = (item as Record<string, unknown>).role;
    const content = (item as Record<string, unknown>).content;
    if ((role === "user" || role === "assistant") && typeof content === "string") {
      const trimmed = content.trim().slice(0, 1200);
      if (trimmed) {
        turns.push({ role, content: trimmed });
      }
    }
  }
  return turns;
}

export async function POST(request: Request) {
  const { supabase, user } = await getAuthenticatedContext();
  const isGuest = !user;

  const rateKey = user
    ? `chat:user:${user.id}`
    : `chat:guest:${hashGuestIp(getClientIp(request))}`;
  const rate = await checkPersistentRateLimit(
    supabase,
    rateKey,
    user ? AUTH_RATE_LIMIT : GUEST_RATE_LIMIT,
    user ? AUTH_RATE_WINDOW_MS : GUEST_RATE_WINDOW_MS
  );

  if (!rate.allowed) {
    return NextResponse.json(
      {
        error: isGuest
          ? "Guest message limit reached. Sign in for higher limits and saved chat history, or wait a few minutes."
          : "Too many messages sent. Please wait a moment before asking again.",
      },
      {
        status: 429,
        headers: { "Retry-After": String(rate.retryAfterSeconds) },
      }
    );
  }

  const body = await parseJsonObject(request);
  if (!body) {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (!message) {
    return NextResponse.json({ error: "Message cannot be empty." }, { status: 400 });
  }
  if (message.length > MAX_MESSAGE_CHARS) {
    return NextResponse.json(
      { error: `Message is too long (maximum ${MAX_MESSAGE_CHARS} characters).` },
      { status: 400 }
    );
  }

  const rawModel = typeof body.model === "string" ? body.model.trim() : "";
  if (rawModel && !isAllowedFreeModel(rawModel)) {
    return NextResponse.json({ error: "Requested model is not permitted." }, { status: 400 });
  }
  const requestedModel = rawModel || resolveDefaultFreeModel();

  const rawCategory = typeof body.category === "string" ? body.category.trim() : "";
  if (rawCategory && !VALID_CATEGORIES.has(rawCategory)) {
    return NextResponse.json({ error: "Invalid college topic category." }, { status: 400 });
  }
  const category = rawCategory || undefined;

  const rawLanguage = typeof body.language === "string" ? body.language.trim() : "";
  const preferredLanguage: PreferredLanguage = VALID_LANGUAGES.has(rawLanguage)
    ? (rawLanguage as PreferredLanguage)
    : user?.preferredLanguage ?? "en";

  const rawSessionId = typeof body.sessionId === "string" ? body.sessionId.trim() : "";
  if (!isGuest && rawSessionId && !isValidUuid(rawSessionId)) {
    return NextResponse.json({ error: "Invalid chat session ID." }, { status: 400 });
  }

  const profileContext: StudentContextProfile = {
    department: user?.department || undefined,
    academicYear: user?.academicYear || undefined,
    commuteMode: user?.commuteMode || undefined,
    preferredLanguage,
  };

  const collegeName = process.env.COLLEGE_NAME || "Jain University of Engineering";

  let sessionId = "";
  let recentHistory: ChatHistoryTurn[] = [];
  let retrieval: RetrievalOutcome;

  if (isGuest) {
    recentHistory = sanitizeGuestHistory(body.guestHistory);
    retrieval = await retrieveCollegeDocs(supabase, message, {
      category,
      recentHistory,
      profile: profileContext,
    });
  } else if (rawSessionId) {
    const [sessionRes, historyRes] = await Promise.all([
      supabase
        .from("chat_sessions")
        .select("id")
        .eq("id", rawSessionId)
        .eq("user_id", user.id)
        .maybeSingle(),
      supabase
        .from("chat_messages")
        .select("role, content")
        .eq("session_id", rawSessionId)
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(8),
    ]);

    if (sessionRes.error) {
      console.error("[api/chat] session lookup error:", sessionRes.error.message);
      return NextResponse.json({ error: "Failed to load chat session." }, { status: 500 });
    }
    if (!sessionRes.data) {
      return NextResponse.json({ error: "Chat session not found." }, { status: 404 });
    }

    sessionId = sessionRes.data.id;
    recentHistory = (historyRes.data ?? []).reverse().map((m) => ({
      role: m.role as "user" | "assistant",
      content: m.content,
    }));

    retrieval = await retrieveCollegeDocs(supabase, message, {
      category,
      recentHistory,
      profile: profileContext,
    });
  } else {
    const title = message.length > 56 ? `${message.slice(0, 56)}...` : message;
    const [createdRes, outcome] = await Promise.all([
      supabase
        .from("chat_sessions")
        .insert({
          user_id: user.id,
          title,
          model: requestedModel,
        })
        .select("id")
        .single(),
      retrieveCollegeDocs(supabase, message, {
        category,
        recentHistory: [],
        profile: profileContext,
      }),
    ]);

    if (createdRes.error || !createdRes.data) {
      console.error("[api/chat] create session error:", createdRes.error?.message);
      return NextResponse.json({ error: "Failed to create chat session." }, { status: 500 });
    }

    sessionId = createdRes.data.id;
    retrieval = outcome;
  }

  // Log low-confidence queries to knowledge_gaps asynchronously (non-blocking)
  if (!retrieval.isGreeting && retrieval.confidence === "low") {
    void logKnowledgeGap(supabase, {
      queryText: message,
      rewrittenQuery: retrieval.rewrittenQuery,
      categoryGuess: category || retrieval.detectedCategoryHint,
      bestScore: retrieval.topScore,
      sourceReason: "low_confidence",
    });
  }

  const sources = retrieval.docs.map((d) => ({
    id: d.id,
    document_id: d.document_id,
    title: d.title,
    category: d.category,
    source_label: d.source_label,
    source_url: d.source_url,
    updated_at: d.updated_at,
    excerpt: d.content.slice(0, 700),
    score: Number(d.score.toFixed(3)),
  }));

  const systemPrompt = buildCollegeSystemPrompt(collegeName, retrieval, profileContext);

  const openRouterPromise = requestOpenRouterStream({
    model: requestedModel,
    messages: [
      { role: "system", content: systemPrompt },
      ...recentHistory,
      { role: "user", content: message },
    ],
    signal: request.signal,
  }).then(
    (value) => ({ ok: true as const, value }),
    (error: unknown) => ({ ok: false as const, error })
  );

  let llmSettled:
    | { ok: true; value: { response: Response; usedModel: string } }
    | { ok: false; error: unknown };

  if (user) {
    const [userMsgResult, settled] = await Promise.all([
      supabase.from("chat_messages").insert({
        session_id: sessionId,
        user_id: user.id,
        role: "user",
        content: message,
        sources: [],
        model: requestedModel,
      }),
      openRouterPromise,
    ]);
    llmSettled = settled;

    if (userMsgResult.error) {
      console.error("[api/chat] save user message error:", userMsgResult.error.message);
      if (llmSettled.ok) {
        void llmSettled.value.response.body?.cancel().catch(() => {});
      }
      return NextResponse.json({ error: "Failed to save your message." }, { status: 500 });
    }
  } else {
    llmSettled = await openRouterPromise;
  }

  if (!llmSettled.ok) {
    const err = llmSettled.error;
    if (err instanceof OpenRouterConfigError) {
      return NextResponse.json(
        { error: "AI service is not configured on the server." },
        { status: 503 }
      );
    }
    console.error("[api/chat] OpenRouter connection error:", err);
    return NextResponse.json(
      { error: "Unable to connect to the AI service right now. Please try again shortly." },
      { status: 502 }
    );
  }

  const upstreamRes = llmSettled.value.response;
  const usedModel = llmSettled.value.usedModel;

  if (!upstreamRes.ok || !upstreamRes.body) {
    const errText = await upstreamRes.text().catch(() => "");
    console.error(`[api/chat] OpenRouter error (${upstreamRes.status}):`, errText.slice(0, 300));
    const status = upstreamRes.status === 429 ? 429 : 502;
    return NextResponse.json(
      {
        error:
          status === 429
            ? "AI service is currently busy due to rate limits. Please wait a moment and try again."
            : "The AI service returned an error. Please try again shortly.",
      },
      { status }
    );
  }

  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const upstreamReader = upstreamRes.body.getReader();

  const stream = new ReadableStream({
    async start(controller) {
      const sendEvent = (payload: Record<string, unknown>) => {
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
        } catch {
          // Stream already closed by client
        }
      };

      sendEvent({
        type: "meta",
        sessionId: sessionId || null,
        isGuest,
        usedModel,
        sources,
        confidence: retrieval.confidence,
        suggestedCard: retrieval.suggestedCard,
        remainingRequests: rate.remaining,
      });

      let assistantContent = "";
      let emittedLength = 0;
      let buffer = "";
      let hadStreamError = false;

      // Hold back the tail if it looks like the start of <<<FOLLOWUPS>>>
      const flushVisibleDelta = () => {
        const markerIdx = assistantContent.indexOf("<<<FOLLOWUPS");
        let safeEnd: number;
        if (markerIdx >= 0) {
          safeEnd = markerIdx;
        } else {
          // Keep up to 14 trailing chars buffered in case "<<<FOLLOWUPS" spans chunks
          safeEnd = Math.max(emittedLength, assistantContent.length - 14);
        }

        if (safeEnd > emittedLength) {
          const piece = assistantContent.slice(emittedLength, safeEnd);
          emittedLength = safeEnd;
          sendEvent({ type: "delta", content: piece });
        }
      };

      const processLine = (rawLine: string) => {
        const line = rawLine.trim();
        if (!line || !line.startsWith("data:")) return;
        const dataStr = line.slice(5).trim();
        if (!dataStr || dataStr === "[DONE]") return;

        try {
          const parsed = JSON.parse(dataStr) as {
            choices?: Array<{ delta?: { content?: string } }>;
            error?: { message?: string };
          };
          if (parsed.error?.message) {
            hadStreamError = true;
            console.error("[api/chat] OpenRouter stream error:", parsed.error.message);
            sendEvent({
              type: "error",
              message: "The AI service encountered an error while generating a response.",
            });
            return;
          }
          const delta = parsed.choices?.[0]?.delta?.content;
          if (delta) {
            assistantContent += delta;
            flushVisibleDelta();
          }
        } catch {
          // Ignore keepalive comments
        }
      };

      try {
        while (true) {
          const { done, value } = await upstreamReader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";

          for (const rawLine of lines) {
            processLine(rawLine);
          }
        }

        buffer += decoder.decode();
        if (buffer.trim()) {
          processLine(buffer);
        }

        const { cleanContent, followUps } = extractFollowUps(assistantContent);
        if (hadStreamError && !cleanContent) {
          return;
        }

        const finalText =
          cleanContent ||
          "I couldn't generate a response right now. Please try again in a moment.";

        // Emit any remaining buffered visible characters before <<<FOLLOWUPS>>>
        if (finalText.length > emittedLength) {
          sendEvent({ type: "delta", content: finalText.slice(emittedLength) });
          emittedLength = finalText.length;
        }

        const finalFollowUps =
          followUps.length > 0
            ? followUps
            : getFallbackFollowUps(category || retrieval.detectedCategoryHint);

        let savedMessageId: string | null = null;

        if (user && sessionId) {
          const [insertRes, updateRes] = await Promise.all([
            supabase
              .from("chat_messages")
              .insert({
                session_id: sessionId,
                user_id: user.id,
                role: "assistant",
                content: finalText,
                sources,
                model: usedModel,
              })
              .select("id")
              .single(),
            supabase
              .from("chat_sessions")
              .update({ model: usedModel, updated_at: new Date().toISOString() })
              .eq("id", sessionId)
              .eq("user_id", user.id),
          ]);

          if (insertRes.error) {
            console.error("[api/chat] save assistant message error:", insertRes.error.message);
          } else {
            savedMessageId = insertRes.data?.id ?? null;
          }
          if (updateRes.error) {
            console.error("[api/chat] update session error:", updateRes.error.message);
          }
        }

        sendEvent({
          type: "done",
          sessionId: sessionId || null,
          messageId: savedMessageId,
          usedModel,
          confidence: retrieval.confidence,
          followUps: finalFollowUps,
          suggestedCard: retrieval.suggestedCard,
          cleanContent: finalText,
        });
      } catch (err) {
        if (!request.signal.aborted) {
          console.error("[api/chat] stream read error:", err);
          sendEvent({
            type: "error",
            message: "Stream interrupted while receiving response. Please try again.",
          });
        }
      } finally {
        try {
          controller.close();
        } catch {
          // Already closed
        }
      }
    },
    cancel() {
      return upstreamReader.cancel().catch(() => {});
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
