import { NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { KNOWLEDGE_CATEGORIES } from "@/lib/constants";
import {
  isAllowedFreeModel,
  OpenRouterConfigError,
  requestOpenRouterStream,
  resolveDefaultFreeModel,
} from "@/lib/openrouter";
import { buildCollegeSystemPrompt, retrieveCollegeDocs, type RetrievedDoc } from "@/lib/rag";
import { checkRateLimit } from "@/lib/rate-limit";
import { isValidUuid, parseJsonObject } from "@/lib/security";

const VALID_CATEGORIES = new Set<string>(KNOWLEDGE_CATEGORIES.map((c) => c.value));
const MAX_MESSAGE_CHARS = 2000;
const CHAT_RATE_LIMIT = 20;
const CHAT_RATE_WINDOW_MS = 60_000;

export async function POST(request: Request) {
  const { supabase, user } = await getAuthenticatedContext();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rate = checkRateLimit(`chat:${user.id}`, CHAT_RATE_LIMIT, CHAT_RATE_WINDOW_MS);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many messages sent. Please wait a moment before asking again." },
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
    return NextResponse.json(
      { error: "Requested model is not permitted." },
      { status: 400 }
    );
  }
  const requestedModel = rawModel || resolveDefaultFreeModel();

  const rawCategory = typeof body.category === "string" ? body.category.trim() : "";
  if (rawCategory && !VALID_CATEGORIES.has(rawCategory)) {
    return NextResponse.json({ error: "Invalid college topic category." }, { status: 400 });
  }
  const category = rawCategory || undefined;

  const rawSessionId = typeof body.sessionId === "string" ? body.sessionId.trim() : "";
  if (rawSessionId && !isValidUuid(rawSessionId)) {
    return NextResponse.json({ error: "Invalid chat session ID." }, { status: 400 });
  }

  const collegeName = process.env.COLLEGE_NAME || "Jain University of Engineering";

  let sessionId = "";
  let recentHistory: Array<{ role: "user" | "assistant"; content: string }> = [];
  let retrievedDocs: RetrievedDoc[] = [];

  if (rawSessionId) {
    // Verify session ownership, fetch prior history, and run RAG retrieval in one parallel roundtrip
    const [sessionRes, historyRes, docs] = await Promise.all([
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
      retrieveCollegeDocs(supabase, message, category),
    ]);

    if (sessionRes.error) {
      console.error("[api/chat] session lookup error:", sessionRes.error.message);
      return NextResponse.json({ error: "Failed to load chat session." }, { status: 500 });
    }
    if (!sessionRes.data) {
      return NextResponse.json({ error: "Chat session not found." }, { status: 404 });
    }

    sessionId = sessionRes.data.id;
    retrievedDocs = docs;
    recentHistory = (historyRes.data ?? []).reverse().map((m) => ({
      role: m.role as "user" | "assistant",
      content: m.content,
    }));
  } else {
    // Brand-new chat: skip history query completely and parallelize session creation + RAG retrieval
    const title = message.length > 56 ? `${message.slice(0, 56)}...` : message;
    const [createdRes, docs] = await Promise.all([
      supabase
        .from("chat_sessions")
        .insert({
          user_id: user.id,
          title,
          model: requestedModel,
        })
        .select("id")
        .single(),
      retrieveCollegeDocs(supabase, message, category),
    ]);

    if (createdRes.error || !createdRes.data) {
      console.error("[api/chat] create session error:", createdRes.error?.message);
      return NextResponse.json({ error: "Failed to create chat session." }, { status: 500 });
    }

    sessionId = createdRes.data.id;
    retrievedDocs = docs;
  }

  const sources = retrievedDocs.map((d) => ({
    id: d.id,
    title: d.title,
    category: d.category,
    source_label: d.source_label,
  }));

  const systemPrompt = buildCollegeSystemPrompt(collegeName, retrievedDocs);

  // Persist user message in parallel with opening the OpenRouter stream
  const [userMsgResult, llmSettled] = await Promise.all([
    supabase.from("chat_messages").insert({
      session_id: sessionId,
      user_id: user.id,
      role: "user",
      content: message,
      sources: [],
      model: requestedModel,
    }),
    requestOpenRouterStream({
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
    ),
  ]);

  if (userMsgResult.error) {
    console.error("[api/chat] save user message error:", userMsgResult.error.message);
    if (llmSettled.ok) {
      void llmSettled.value.response.body?.cancel().catch(() => {});
    }
    return NextResponse.json({ error: "Failed to save your message." }, { status: 500 });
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
          // Stream already closed/cancelled by client
        }
      };

      sendEvent({ type: "meta", sessionId, usedModel, sources });

      let assistantContent = "";
      let buffer = "";
      let hadStreamError = false;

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
            sendEvent({ type: "delta", content: delta });
          }
        } catch {
          // Ignore non-JSON keepalive comments or partial lines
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

        // Flush any remaining decoded bytes / trailing line without newline
        buffer += decoder.decode();
        if (buffer.trim()) {
          processLine(buffer);
        }

        const trimmedContent = assistantContent.trim();
        if (hadStreamError && !trimmedContent) {
          return;
        }

        const finalText =
          trimmedContent ||
          "I couldn't generate a response right now. Please try again in a moment.";

        const [insertRes, updateRes] = await Promise.all([
          supabase.from("chat_messages").insert({
            session_id: sessionId,
            user_id: user.id,
            role: "assistant",
            content: finalText,
            sources,
            model: usedModel,
          }),
          supabase
            .from("chat_sessions")
            .update({ model: usedModel, updated_at: new Date().toISOString() })
            .eq("id", sessionId)
            .eq("user_id", user.id),
        ]);

        if (insertRes.error) {
          console.error("[api/chat] save assistant message error:", insertRes.error.message);
        }
        if (updateRes.error) {
          console.error("[api/chat] update session error:", updateRes.error.message);
        }

        sendEvent({ type: "done", sessionId, usedModel });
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
