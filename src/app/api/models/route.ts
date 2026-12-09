import { NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { fetchFreeModels } from "@/lib/openrouter";

export async function GET() {
  const { user } = await getAuthenticatedContext();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const models = await fetchFreeModels();
  return NextResponse.json({ models });
}
