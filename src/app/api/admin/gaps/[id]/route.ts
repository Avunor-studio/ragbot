import { NextResponse } from "next/server";
import { requireOwnerContext } from "@/lib/auth-guard";
import { isValidUuid, parseJsonObject } from "@/lib/security";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await requireOwnerContext();
  if (!ctx.authorized) {
    return NextResponse.json(
      { error: ctx.status === 401 ? "Unauthorized" : "Forbidden: Owner access required" },
      { status: ctx.status }
    );
  }

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Invalid gap ID." }, { status: 400 });
  }

  const body = await parseJsonObject(request);
  if (!body) {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const status = typeof body.status === "string" ? body.status.trim() : "";
  if (status !== "open" && status !== "resolved" && status !== "dismissed") {
    return NextResponse.json({ error: "Invalid status." }, { status: 400 });
  }

  const { data, error } = await ctx.supabase
    .from("knowledge_gaps")
    .update({ status })
    .eq("id", id)
    .select("id, status")
    .maybeSingle();

  if (error) {
    console.error("[api/admin/gaps/[id]] update error:", error.message);
    return NextResponse.json({ error: "Failed to update knowledge gap." }, { status: 500 });
  }

  if (!data) {
    return NextResponse.json({ error: "Knowledge gap not found." }, { status: 404 });
  }

  return NextResponse.json({ gap: data });
}
