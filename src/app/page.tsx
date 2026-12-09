import { redirect } from "next/navigation";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import ChatWorkspace from "@/components/ChatWorkspace";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const { supabase, user } = await getAuthenticatedContext();
  if (!user) {
    redirect("/login");
  }

  const sessionsRes = await supabase
    .from("chat_sessions")
    .select("id, title, updated_at")
    .eq("user_id", user.id)
    .order("updated_at", { ascending: false })
    .limit(40);

  const collegeName = process.env.COLLEGE_NAME || "Jain University of Engineering, Kanakapura";

  return (
    <ChatWorkspace
      user={user}
      initialSessions={sessionsRes.data ?? []}
      collegeName={collegeName}
    />
  );
}
