import { NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import {
  ACADEMIC_YEARS,
  COMMUTE_MODES,
  STUDENT_DEPARTMENTS,
  SUPPORTED_LANGUAGES,
} from "@/lib/constants";
import { parseJsonObject } from "@/lib/security";

const VALID_DEPARTMENTS = new Set<string>(["", ...STUDENT_DEPARTMENTS]);
const VALID_YEARS = new Set<string>(["", ...ACADEMIC_YEARS]);
const VALID_COMMUTE = new Set<string>(["", ...COMMUTE_MODES.map((c) => c.value)]);
const VALID_LANGUAGES = new Set<string>(SUPPORTED_LANGUAGES.map((l) => l.value));

export async function GET() {
  const { user } = await getAuthenticatedContext();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return NextResponse.json({
    profile: {
      fullName: user.fullName,
      studentId: user.studentId,
      department: user.department,
      academicYear: user.academicYear,
      commuteMode: user.commuteMode,
      preferredLanguage: user.preferredLanguage,
    },
  });
}

export async function PATCH(request: Request) {
  const { supabase, user } = await getAuthenticatedContext();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await parseJsonObject(request);
  if (!body) {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const updates: Record<string, string> = {};

  if (typeof body.department === "string") {
    const val = body.department.trim();
    if (!VALID_DEPARTMENTS.has(val)) {
      return NextResponse.json({ error: "Invalid department selection." }, { status: 400 });
    }
    updates.department = val;
  }

  if (typeof body.academicYear === "string") {
    const val = body.academicYear.trim();
    if (!VALID_YEARS.has(val)) {
      return NextResponse.json({ error: "Invalid academic year selection." }, { status: 400 });
    }
    updates.academic_year = val;
  }

  if (typeof body.commuteMode === "string") {
    const val = body.commuteMode.trim();
    if (!VALID_COMMUTE.has(val)) {
      return NextResponse.json({ error: "Invalid commute mode selection." }, { status: 400 });
    }
    updates.commute_mode = val;
  }

  if (typeof body.preferredLanguage === "string") {
    const val = body.preferredLanguage.trim();
    if (!VALID_LANGUAGES.has(val)) {
      return NextResponse.json({ error: "Invalid language selection." }, { status: 400 });
    }
    updates.preferred_language = val;
  }

  if (Object.keys(updates).length === 0) {
    return NextResponse.json({ error: "No valid profile fields provided." }, { status: 400 });
  }

  const { data, error } = await supabase
    .from("profiles")
    .update(updates)
    .eq("id", user.id)
    .select("department, academic_year, commute_mode, preferred_language")
    .single();

  if (error) {
    console.error("[api/profile] update error:", error.message);
    return NextResponse.json({ error: "Failed to save profile preferences." }, { status: 500 });
  }

  return NextResponse.json({
    profile: {
      department: data.department ?? "",
      academicYear: data.academic_year ?? "",
      commuteMode: data.commute_mode ?? "",
      preferredLanguage: data.preferred_language ?? "en",
    },
  });
}
