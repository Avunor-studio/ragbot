import { NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/auth-guard";

export async function GET() {
  const { user } = await getAuthenticatedContext();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json({ user });
}
