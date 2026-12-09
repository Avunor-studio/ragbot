import { NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { fetchFreeModels } from "@/lib/openrouter";
import { checkRateLimit } from "@/lib/rate-limit";

export async function GET() {
  const { user } = await getAuthenticatedContext();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rate = checkRateLimit(`models:${user.id}`, 30, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many requests." },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
    );
  }

  const models = await fetchFreeModels();
  return NextResponse.json({ models });
}
