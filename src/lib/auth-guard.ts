import { createSupabaseServerClient } from "@/lib/supabase-server";
import { isConfiguredOwnerEmail } from "@/lib/security";
import type { CommuteMode, PreferredLanguage } from "@/lib/constants";

export { isConfiguredOwnerEmail };

export type UserRole = "student" | "owner";

export interface AuthenticatedUser {
  id: string;
  email: string;
  fullName: string;
  studentId: string;
  role: UserRole;
  department: string;
  academicYear: string;
  commuteMode: CommuteMode;
  preferredLanguage: PreferredLanguage;
}

const VALID_LANGUAGES = new Set<PreferredLanguage>(["en", "kn", "hi", "hinglish"]);
const VALID_COMMUTE = new Set<CommuteMode>([
  "",
  "hosteller",
  "day_scholar_bus",
  "day_scholar_own",
  "prospective",
]);

export async function getAuthenticatedContext(): Promise<{
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>;
  user: AuthenticatedUser | null;
}> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user: authUser },
    error,
  } = await supabase.auth.getUser();

  if (error || !authUser || !authUser.email) {
    return { supabase, user: null };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select(
      "full_name, student_id, role, department, academic_year, commute_mode, preferred_language"
    )
    .eq("id", authUser.id)
    .maybeSingle();

  // profiles.role is tamper-proof via PostgreSQL trg_prevent_role_escalation trigger
  const role: UserRole = profile?.role === "owner" ? "owner" : "student";

  const rawLang = (profile?.preferred_language ?? "en") as PreferredLanguage;
  const rawCommute = (profile?.commute_mode ?? "") as CommuteMode;

  return {
    supabase,
    user: {
      id: authUser.id,
      email: authUser.email,
      fullName:
        profile?.full_name || authUser.user_metadata?.full_name || authUser.email.split("@")[0],
      studentId: profile?.student_id || authUser.user_metadata?.student_id || "",
      role,
      department: typeof profile?.department === "string" ? profile.department : "",
      academicYear: typeof profile?.academic_year === "string" ? profile.academic_year : "",
      commuteMode: VALID_COMMUTE.has(rawCommute) ? rawCommute : "",
      preferredLanguage: VALID_LANGUAGES.has(rawLang) ? rawLang : "en",
    },
  };
}

export async function requireOwnerContext() {
  const ctx = await getAuthenticatedContext();
  if (!ctx.user) {
    return { ...ctx, authorized: false as const, status: 401 as const };
  }
  if (ctx.user.role !== "owner") {
    return { ...ctx, authorized: false as const, status: 403 as const };
  }
  return { ...ctx, user: ctx.user, authorized: true as const, status: 200 as const };
}
