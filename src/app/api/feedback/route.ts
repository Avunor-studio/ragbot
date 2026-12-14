import { NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { logKnowledgeGap } from "@/lib/rag";
import { checkPersistentRateLimit } from "@/lib/rate-limit";
import { getClientIp, isValidUuid, parseJsonObject } from "@/lib/security";

export async function POST(request: Request) {
  const { supabase, user } = await getAuthenticatedContext();

  const rateKey = user ? `feedback:user:${user.id}` : `feedback:ip:${getClientIp(request)}`;
  const rate = await checkPersistentRateLimit(supabase, rateKey, 30, 10 * 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many feedback requests. Please try again later." },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
    );
  }

  const body = await parseJsonObject(request);
  if (!body) {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const action = typeof body.action === "string" ? body.action.trim() : "vote";
  const queryText = typeof body.queryText === "string" ? body.queryText.trim().slice(0, 400) : "";
  const comment = typeof body.comment === "string" ? body.comment.trim().slice(0, 500) : "";

  if (action === "escalate") {
    if (!queryText) {
      return NextResponse.json({ error: "Query text is required." }, { status: 400 });
    }
    await logKnowledgeGap(supabase, {
      queryText,
      rewrittenQuery: comment,
      sourceReason: "helpdesk_escalation",
      bestScore: 0,
    });
    return NextResponse.json({ ok: true });
  }

  const rating = body.rating === 1 ? 1 : body.rating === -1 ? -1 : 0;
  if (rating === 0) {
    return NextResponse.json({ error: "Rating must be 1 or -1." }, { status: 400 });
  }

  const messageId = typeof body.messageId === "string" ? body.messageId.trim() : "";
  const sessionId = typeof body.sessionId === "string" ? body.sessionId.trim() : "";

  if (user && messageId && isValidUuid(messageId)) {
    const payload = {
      message_id: messageId,
      session_id: sessionId && isValidUuid(sessionId) ? sessionId : null,
      user_id: user.id,
      rating,
      comment,
      query_text: queryText,
    };

    const { error } = await supabase
      .from("message_feedback")
      .upsert(payload, { onConflict: "message_id,user_id" });

    if (error) {
      console.error("[api/feedback] upsert error:", error.message);
      return NextResponse.json({ error: "Failed to save feedback." }, { status: 500 });
    }
  }

  // Automatically log thumbs-down queries into admin Knowledge Gaps queue
  if (rating === -1 && queryText) {
    await logKnowledgeGap(supabase, {
      queryText,
      rewrittenQuery: comment,
      sourceReason: "thumbs_down",
      bestScore: 0,
    });
  }

  return NextResponse.json({ ok: true });
}
