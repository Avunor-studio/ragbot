import { getAuthenticatedContext } from "@/lib/auth-guard";
import ChatWorkspace from "@/components/ChatWorkspace";

export const dynamic = "force-dynamic";

export default async function EmbedChatPage() {
  const { user } = await getAuthenticatedContext();
  const collegeName = process.env.COLLEGE_NAME || "Jain University of Engineering";

  return (
    <ChatWorkspace
      user={user}
      initialSessions={[]}
      collegeName={collegeName}
      embedMode
    />
  );
}
