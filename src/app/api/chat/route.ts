import { NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import {
  DEFAULT_PRIMARY_MODEL,
  OpenRouterConfigError,
  requestOpenRouterStream,
} from "@/lib/openrouter";
import { buildCollegeSystemPrompt, retrieveCollegeDocs, type RetrievedDoc } from "@/lib/rag";

export async function POST(request: Request) {
  const { supabase, user } = await getAuthenticatedContext();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: {
    message?: string;
    sessionId?: string | null;
    model?: string;
    category?: string;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const message = body.message?.trim() ?? "";
  const requestedModel =
    body.model?.trim() || process.env.OPENROUTER_DEFAULT_MODEL?.trim() || DEFAULT_PRIMARY_MODEL;
  const category = body.category?.trim() || undefined;

  if (!message) {
    return NextResponse.json({ error: "Message cannot be empty." }, { status: 400 });
  }

  const collegeName = process.env.COLLEGE_NAME || "Jain University of Engineering, Kanakapura";
  const rawSessionId = body.sessionId?.trim() || "";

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

    retrievedDocs = docs;

    if (sessionRes.data) {
      sessionId = sessionRes.data.id;
      recentHistory = (historyRes.data ?? []).reverse().map((m) => ({
        role: m.role as "user" | "assistant",
        content: m.content,
      }));
    }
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
      return NextResponse.json(
        { error: createdRes.error?.message || "Failed to create chat session." },
        { status: 500 }
      );
    }

    sessionId = createdRes.data.id;
    retrievedDocs = docs;
  }

  if (!sessionId) {
    const title = message.length > 56 ? `${message.slice(0, 56)}...` : message;
    const { data: created, error: createErr } = await supabase
      .from("chat_sessions")
      .insert({
        user_id: user.id,
        title,
        model: requestedModel,
      })
      .select("id")
      .single();

    if (createErr || !created) {
      return NextResponse.json(
        { error: createErr?.message || "Failed to create chat session." },
        { status: 500 }
      );
    }
    sessionId = created.id;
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
    }).then(
      (value) => ({ ok: true as const, value }),
      (error: unknown) => ({ ok: false as const, error })
    ),
  ]);

  if (userMsgResult.error) {
    if (llmSettled.ok) {
      void llmSettled.value.response.body?.cancel().catch(() => {});
    }
    return NextResponse.json({ error: userMsgResult.error.message }, { status: 500 });
  }

  if (!llmSettled.ok) {
    const err = llmSettled.error;
    if (err instanceof OpenRouterConfigError) {
      return NextResponse.json({ error: err.message }, { status: 503 });
    }
    return NextResponse.json(
      { error: "Unable to connect to OpenRouter right now." },
      { status: 502 }
    );
  }

  const upstreamRes = llmSettled.value.response;
  const usedModel = llmSettled.value.usedModel;

  if (!upstreamRes.ok || !upstreamRes.body) {
    const errText = await upstreamRes.text().catch(() => "");
    const status = upstreamRes.status === 429 ? 429 : 502;
    return NextResponse.json(
      {
        error:
          status === 429
            ? "OpenRouter free tier rate limit reached. Please wait a moment or switch to another free model."
            : `OpenRouter error (${upstreamRes.status}): ${errText.slice(0, 200) || "Request failed"}`,
      },
      { status }
    );
  }

  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const upstreamBody = upstreamRes.body;

  const stream = new ReadableStream({
    async start(controller) {
      const sendEvent = (payload: Record<string, unknown>) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
      };

      sendEvent({ type: "meta", sessionId, usedModel, sources });

      let assistantContent = "";
      let buffer = "";
      const reader = upstreamBody.getReader();

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";

          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line || !line.startsWith("data:")) continue;
            const dataStr = line.slice(5).trim();
            if (dataStr === "[DONE]") continue;

            try {
              const parsed = JSON.parse(dataStr) as {
                choices?: Array<{ delta?: { content?: string } }>;
                error?: { message?: string };
              };
              if (parsed.error?.message) {
                sendEvent({ type: "error", message: parsed.error.message });
                continue;
              }
              const delta = parsed.choices?.[0]?.delta?.content;
              if (delta) {
                assistantContent += delta;
                sendEvent({ type: "delta", content: delta });
              }
            } catch {
              // Ignore non-JSON keepalive comments or partial lines
            }
          }
        }

        const finalText =
          assistantContent.trim() ||
          "I couldn't generate a response right now. Please try again or pick another free model.";

        await Promise.all([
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

        sendEvent({ type: "done", sessionId, usedModel });
      } catch {
        sendEvent({
          type: "error",
          message: "Stream interrupted while receiving response from OpenRouter.",
        });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
