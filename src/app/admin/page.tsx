import { redirect } from "next/navigation";
import { requireOwnerContext } from "@/lib/auth-guard";
import AdminDashboard, {
  type AdminStats,
  type KnowledgeDoc,
  type RecentSessionRow,
  type StudentRow,
} from "@/components/AdminDashboard";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const ctx = await requireOwnerContext();

  if (ctx.status === 401) {
    redirect("/login");
  }
  if (!ctx.authorized) {
    redirect("/");
  }

  const { supabase, user } = ctx;

  const [statsRes, docsRes, studentsRes, sessionsRes] = await Promise.all([
    supabase.rpc("get_admin_stats"),
    supabase
      .from("knowledge_documents")
      .select("id, title, category, content, source_label, is_published, created_at, updated_at")
      .order("updated_at", { ascending: false }),
    supabase
      .from("profiles")
      .select("id, email, full_name, student_id, role, created_at")
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("chat_sessions")
      .select("id, user_id, title, model, updated_at")
      .order("updated_at", { ascending: false })
      .limit(20),
  ]);

  const initialStats: AdminStats = (statsRes.data as AdminStats | null) ?? {
    total_students: 0,
    total_sessions: 0,
    total_messages: 0,
    total_docs: 0,
    published_docs: 0,
  };

  const collegeName = process.env.COLLEGE_NAME || "Jain University of Engineering, Kanakapura";

  return (
    <AdminDashboard
      owner={user}
      collegeName={collegeName}
      initialStats={initialStats}
      initialDocs={(docsRes.data as KnowledgeDoc[] | null) ?? []}
      initialStudents={(studentsRes.data as StudentRow[] | null) ?? []}
      initialRecentSessions={(sessionsRes.data as RecentSessionRow[] | null) ?? []}
    />
  );
}
