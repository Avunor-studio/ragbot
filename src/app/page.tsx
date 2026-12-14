import { getAuthenticatedContext } from "@/lib/auth-guard";
import ChatWorkspace from "@/components/ChatWorkspace";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const { supabase, user } = await getAuthenticatedContext();

  let initialSessions: Array<{ id: string; title: string; updated_at: string }> = [];

  if (user) {
    const sessionsRes = await supabase
      .from("chat_sessions")
      .select("id, title, updated_at")
      .eq("user_id", user.id)
      .order("updated_at", { ascending: false })
      .limit(40);
    initialSessions = sessionsRes.data ?? [];
  }

  const collegeName = process.env.COLLEGE_NAME || "Jain University of Engineering";

  return (
    <ChatWorkspace
      user={user}
      initialSessions={initialSessions}
      collegeName={collegeName}
    />
  );
}
