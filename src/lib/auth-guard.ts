import { createSupabaseServerClient } from "@/lib/supabase-server";

export type UserRole = "student" | "owner";

export interface AuthenticatedUser {
  id: string;
  email: string;
  fullName: string;
  studentId: string;
  role: UserRole;
}

export function isConfiguredOwnerEmail(email: string | undefined | null): boolean {
  const ownerEmail = (process.env.OWNER_EMAIL ?? "").trim().toLowerCase();
  if (!ownerEmail || !email) return false;
  return email.trim().toLowerCase() === ownerEmail;
}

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
    .select("full_name, student_id, role")
    .eq("id", authUser.id)
    .maybeSingle();

  const role: UserRole =
    profile?.role === "owner" && isConfiguredOwnerEmail(authUser.email) ? "owner" : "student";

  return {
    supabase,
    user: {
      id: authUser.id,
      email: authUser.email,
      fullName: profile?.full_name || authUser.user_metadata?.full_name || authUser.email.split("@")[0],
      studentId: profile?.student_id || authUser.user_metadata?.student_id || "",
      role,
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
