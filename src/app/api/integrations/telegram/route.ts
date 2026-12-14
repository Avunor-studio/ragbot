import { timingSafeEqual } from "crypto";
import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { requestOpenRouterStream, resolveDefaultFreeModel } from "@/lib/openrouter";
import {
  buildCollegeSystemPrompt,
  extractFollowUps,
  logKnowledgeGap,
  retrieveCollegeDocs,
} from "@/lib/rag";
import { checkPersistentRateLimit } from "@/lib/rate-limit";
import { getSupabaseConfig } from "@/lib/supabase-server";

interface TelegramUpdate {
  message?: {
    chat?: { id?: number };
    text?: string;
  };
}

function safeSecretMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

async function sendTelegramReply(botToken: string, chatId: number, text: string) {
  await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      text: text.slice(0, 4000),
      disable_web_page_preview: true,
    }),
  });
}

async function readStreamToText(response: Response): Promise<string> {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let output = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line.startsWith("data:")) continue;
      const dataStr = line.slice(5).trim();
      if (!dataStr || dataStr === "[DONE]") continue;
      try {
        const parsed = JSON.parse(dataStr) as {
          choices?: Array<{ delta?: { content?: string } }>;
        };
        const delta = parsed.choices?.[0]?.delta?.content;
        if (delta) output += delta;
      } catch {
        // Ignore partial chunk
      }
    }
  }
  return output;
}

export async function POST(request: Request) {
  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim() || "";
  const webhookSecret = process.env.TELEGRAM_WEBHOOK_SECRET?.trim() || "";

  if (!botToken || !webhookSecret) {
    return NextResponse.json(
      { error: "Telegram integration is not configured on this deployment." },
      { status: 503 }
    );
  }

  const providedSecret = request.headers.get("x-telegram-bot-api-secret-token")?.trim() || "";
  if (!providedSecret || !safeSecretMatch(providedSecret, webhookSecret)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let update: TelegramUpdate;
  try {
    update = (await request.json()) as TelegramUpdate;
  } catch {
    return NextResponse.json({ ok: true });
  }

  const chatId = update.message?.chat?.id;
  const text = update.message?.text?.trim() || "";
  if (!chatId || !text) {
    return NextResponse.json({ ok: true });
  }

  if (text === "/start") {
    await sendTelegramReply(
      botToken,
      chatId,
      "Welcome to the JAIN University FET Campus AI Bot!\nAsk me anything about B.Tech/M.Tech admissions, JET, fees, scholarships, hostels, Kanakapura bus routes, placements, or exam rules."
    );
    return NextResponse.json({ ok: true });
  }

  const { url, anonKey } = getSupabaseConfig();
  const supabase = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const rate = await checkPersistentRateLimit(
    supabase,
    `telegram:${chatId}`,
    15,
    10 * 60_000
  );
  if (!rate.allowed) {
    await sendTelegramReply(
      botToken,
      chatId,
      `You have reached the message limit for now. Please try again in ~${Math.ceil(
        rate.retryAfterSeconds / 60
      )} minute(s).`
    );
    return NextResponse.json({ ok: true });
  }

  const collegeName = process.env.COLLEGE_NAME || "Jain University of Engineering";
  const retrieval = await retrieveCollegeDocs(supabase, text);

  if (!retrieval.isGreeting && retrieval.confidence === "low") {
    void logKnowledgeGap(supabase, {
      queryText: text,
      rewrittenQuery: retrieval.rewrittenQuery,
      categoryGuess: retrieval.detectedCategoryHint,
      bestScore: retrieval.topScore,
      sourceReason: "low_confidence",
    });
  }

  const systemPrompt = buildCollegeSystemPrompt(collegeName, retrieval);

  try {
    const { response } = await requestOpenRouterStream({
      model: resolveDefaultFreeModel(),
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: text.slice(0, 1500) },
      ],
    });

    const raw = await readStreamToText(response);
    const { cleanContent } = extractFollowUps(raw);
    let reply =
      cleanContent ||
      "I couldn't generate an answer right now. Please try again shortly or visit https://ragbot-wheat.vercel.app.";

    if (retrieval.docs.length > 0) {
      const citationList = retrieval.docs
        .map((d, i) => `[${i + 1}] ${d.title} (${d.source_label})`)
        .join("\n");
      reply += `\n\nSources:\n${citationList}`;
    }

    await sendTelegramReply(botToken, chatId, reply);
  } catch (err) {
    console.error("[api/integrations/telegram] error:", err);
    await sendTelegramReply(
      botToken,
      chatId,
      "Sorry, Campus AI is temporarily busy. Please try again in a moment."
    );
  }

  return NextResponse.json({ ok: true });
}
