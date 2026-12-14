"use client";

import { ChangeEvent, FormEvent, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Edit3,
  FileText,
  FileUp,
  Loader2,
  LogOut,
  MessageSquare,
  Plus,
  Search,
  ShieldCheck,
  ThumbsUp,
  Trash2,
  Users,
  X,
} from "lucide-react";
import type { AuthenticatedUser } from "@/lib/auth-guard";
import { cn } from "@/lib/cn";
import { CATEGORY_LABELS, KNOWLEDGE_CATEGORIES } from "@/lib/constants";

export interface KnowledgeDoc {
  id: string;
  title: string;
  category: string;
  content: string;
  source_label: string;
  source_url?: string;
  is_published: boolean;
  created_at: string;
  updated_at: string;
}

export interface KnowledgeGapRow {
  id: string;
  query_text: string;
  rewritten_query: string;
  category_guess: string;
  best_score: number;
  source_reason: "low_confidence" | "thumbs_down" | "helpdesk_escalation";
  hit_count: number;
  status: "open" | "resolved" | "dismissed";
  resolved_doc_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface AdminStats {
  total_students: number;
  total_sessions: number;
  total_messages: number;
  total_docs: number;
  published_docs: number;
  total_chunks?: number;
  open_gaps?: number;
  helpful_votes?: number;
  unhelpful_votes?: number;
}

export interface StudentRow {
  id: string;
  email: string;
  full_name: string;
  student_id: string;
  role: string;
  department?: string;
  academic_year?: string;
  created_at: string;
}

export interface RecentSessionRow {
  id: string;
  user_id: string;
  title: string;
  model: string;
  updated_at: string;
}

const GAP_REASON_LABELS: Record<KnowledgeGapRow["source_reason"], string> = {
  low_confidence: "Low RAG Match",
  thumbs_down: "Thumbs Down",
  helpdesk_escalation: "Student Escalated",
};

export default function AdminDashboard({
  owner,
  collegeName,
  initialStats,
  initialDocs,
  initialStudents,
  initialRecentSessions,
  initialGaps = [],
}: {
  owner: AuthenticatedUser;
  collegeName: string;
  initialStats: AdminStats;
  initialDocs: KnowledgeDoc[];
  initialStudents: StudentRow[];
  initialRecentSessions: RecentSessionRow[];
  initialGaps?: KnowledgeGapRow[];
}) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<"knowledge" | "gaps" | "students">("knowledge");
  const [stats, setStats] = useState<AdminStats>(initialStats);
  const [docs, setDocs] = useState<KnowledgeDoc[]>(initialDocs);
  const [gaps, setGaps] = useState<KnowledgeGapRow[]>(initialGaps);
  const [students, setStudents] = useState<StudentRow[]>(initialStudents);
  const [recentSessions, setRecentSessions] = useState<RecentSessionRow[]>(initialRecentSessions);
  const [actionError, setActionError] = useState("");
  const [actionNotice, setActionNotice] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [filterCategory, setFilterCategory] = useState("");

  // Modal state for Create / Edit
  const [modalOpen, setModalOpen] = useState(false);
  const [editingDoc, setEditingDoc] = useState<KnowledgeDoc | null>(null);
  const [resolvingGapId, setResolvingGapId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<string>("admissions");
  const [sourceLabel, setSourceLabel] = useState("Jain University FET Handbook");
  const [sourceUrl, setSourceUrl] = useState("");
  const [content, setContent] = useState("");
  const [isPublished, setIsPublished] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  // PDF / Circular Upload Modal state
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [uploadPreview, setUploadPreview] = useState<{
    fileName: string;
    pageCount: number;
    estimatedChunks: number;
    truncated: boolean;
  } | null>(null);

  // Destructive Delete AlertDialog state
  const [deleteTarget, setDeleteTarget] = useState<KnowledgeDoc | null>(null);
  const [deleting, setDeleting] = useState(false);

  const titleInputRef = useRef<HTMLInputElement>(null);
  const cancelDeleteRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (modalOpen) {
      titleInputRef.current?.focus();
    }
  }, [modalOpen]);

  useEffect(() => {
    if (deleteTarget) {
      cancelDeleteRef.current?.focus();
    }
  }, [deleteTarget]);

  useEffect(() => {
    if (!modalOpen && !deleteTarget && !uploadOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        if (deleteTarget && !deleting) setDeleteTarget(null);
        else if (uploadOpen && !uploading) setUploadOpen(false);
        else if (modalOpen && !saving) setModalOpen(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [modalOpen, deleteTarget, uploadOpen, saving, deleting, uploading]);

  const filteredDocs = docs.filter((doc) => {
    const matchesCat = !filterCategory || doc.category === filterCategory;
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      doc.title.toLowerCase().includes(q) ||
      doc.content.toLowerCase().includes(q) ||
      doc.source_label.toLowerCase().includes(q);
    return matchesCat && matchesSearch;
  });

  const openGaps = gaps.filter((g) => g.status === "open");

  function openCreateModal() {
    setEditingDoc(null);
    setResolvingGapId(null);
    setTitle("");
    setCategory("admissions");
    setSourceLabel("Jain University FET Handbook");
    setSourceUrl("");
    setContent("");
    setIsPublished(true);
    setError("");
    setModalOpen(true);
  }

  function openCreateFromGap(gap: KnowledgeGapRow) {
    setEditingDoc(null);
    setResolvingGapId(gap.id);
    setTitle(gap.query_text.slice(0, 120));
    setCategory(
      KNOWLEDGE_CATEGORIES.some((c) => c.value === gap.category_guess)
        ? gap.category_guess
        : "notices"
    );
    setSourceLabel("Jain University FET Official Response");
    setSourceUrl("");
    setContent("");
    setIsPublished(true);
    setError("");
    setModalOpen(true);
  }

  function openEditModal(doc: KnowledgeDoc) {
    setEditingDoc(doc);
    setResolvingGapId(null);
    setTitle(doc.title);
    setCategory(doc.category);
    setSourceLabel(doc.source_label);
    setSourceUrl(doc.source_url ?? "");
    setContent(doc.content);
    setIsPublished(doc.is_published);
    setError("");
    setModalOpen(true);
  }

  async function refreshOverview() {
    try {
      const [overviewRes, docsRes] = await Promise.all([
        fetch("/api/admin/overview"),
        fetch("/api/admin/knowledge"),
      ]);
      if (overviewRes.ok) {
        const ov = (await overviewRes.json()) as {
          stats: AdminStats;
          students?: StudentRow[];
          recentSessions?: RecentSessionRow[];
          gaps?: KnowledgeGapRow[];
        };
        setStats(ov.stats);
        if (ov.students) setStudents(ov.students);
        if (ov.recentSessions) setRecentSessions(ov.recentSessions);
        if (ov.gaps) setGaps(ov.gaps);
      } else {
        setActionError("Failed to refresh dashboard overview.");
      }
      if (docsRes.ok) {
        const kd = (await docsRes.json()) as { documents: KnowledgeDoc[] };
        setDocs(kd.documents);
      } else {
        setActionError("Failed to refresh knowledge documents.");
      }
    } catch {
      setActionError("Network error while refreshing dashboard data.");
    }
  }

  async function handleSaveDoc(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    setActionError("");
    setActionNotice("");

    try {
      const endpoint = editingDoc
        ? `/api/admin/knowledge/${editingDoc.id}`
        : "/api/admin/knowledge";
      const method = editingDoc ? "PATCH" : "POST";

      const res = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          category,
          sourceLabel,
          sourceUrl,
          content,
          isPublished,
          resolveGapId: resolvingGapId || undefined,
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        chunkCount?: number;
        embeddedCount?: number;
      };
      if (!res.ok) {
        setError(data.error || "Failed to save document.");
        setSaving(false);
        return;
      }

      setModalOpen(false);
      setResolvingGapId(null);
      if (typeof data.chunkCount === "number") {
        setActionNotice(
          `Saved article and indexed ${data.chunkCount} chunk(s)${
            data.embeddedCount ? ` (${data.embeddedCount} with pgvector embeddings)` : ""
          }.`
        );
      }
      await refreshOverview();
    } catch {
      setError("Network error while saving document.");
    } finally {
      setSaving(false);
    }
  }

  async function handleFileSelectForPreview(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setUploadError("");
    setUploadPreview(null);

    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("mode", "preview");

      const res = await fetch("/api/admin/knowledge/upload", {
        method: "POST",
        body: formData,
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        fileName?: string;
        pageCount?: number;
        suggestedTitle?: string;
        extractedText?: string;
        estimatedChunks?: number;
        truncated?: boolean;
      };

      if (!res.ok || !data.extractedText) {
        setUploadError(data.error || "Could not extract text from file.");
        return;
      }

      setUploadPreview({
        fileName: data.fileName || file.name,
        pageCount: data.pageCount || 1,
        estimatedChunks: data.estimatedChunks || 1,
        truncated: Boolean(data.truncated),
      });
      setTitle(data.suggestedTitle || file.name);
      setCategory("notices");
      setSourceLabel(data.fileName || file.name);
      setSourceUrl("");
      setContent(data.extractedText);
      setIsPublished(true);
    } catch {
      setUploadError("Network error while extracting file.");
    } finally {
      setUploading(false);
    }
  }

  function proceedFromUploadToEditor() {
    setUploadOpen(false);
    setEditingDoc(null);
    setResolvingGapId(null);
    setError("");
    setModalOpen(true);
  }

  async function handleUpdateGapStatus(gapId: string, status: "resolved" | "dismissed") {
    setActionError("");
    try {
      const res = await fetch(`/api/admin/gaps/${gapId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      if (res.ok) {
        await refreshOverview();
      } else {
        setActionError("Failed to update knowledge gap status.");
      }
    } catch {
      setActionError("Network error while updating knowledge gap.");
    }
  }

  async function confirmDeleteDoc() {
    if (!deleteTarget) return;
    setDeleting(true);
    setActionError("");
    try {
      const res = await fetch(`/api/admin/knowledge/${deleteTarget.id}`, { method: "DELETE" });
      if (res.ok) {
        setDeleteTarget(null);
        await refreshOverview();
      } else {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setActionError(data.error || "Failed to delete document.");
        setDeleteTarget(null);
      }
    } catch {
      setActionError("Network error while deleting document.");
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  async function handleTogglePublish(doc: KnowledgeDoc) {
    setActionError("");
    try {
      const res = await fetch(`/api/admin/knowledge/${doc.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isPublished: !doc.is_published }),
      });
      if (res.ok) {
        await refreshOverview();
      } else {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setActionError(data.error || "Failed to update publish status.");
      }
    } catch {
      setActionError("Network error while updating publish status.");
    }
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  const totalVotes = (stats.helpful_votes ?? 0) + (stats.unhelpful_votes ?? 0);
  const helpfulRate =
    totalVotes > 0 ? `${Math.round(((stats.helpful_votes ?? 0) / totalVotes) * 100)}%` : "—";

  const statCards = [
    {
      label: "Knowledge Base",
      value: stats.published_docs,
      suffix: `docs · ${stats.total_chunks ?? stats.total_docs} chunks`,
      icon: BookOpen,
    },
    {
      label: "Open Knowledge Gaps",
      value: stats.open_gaps ?? openGaps.length,
      suffix: "needs review",
      icon: AlertCircle,
    },
    {
      label: "Helpful Rating",
      value: helpfulRate,
      suffix: totalVotes > 0 ? `(${totalVotes} votes)` : "no votes yet",
      icon: ThumbsUp,
    },
    {
      label: "Registered Students",
      value: stats.total_students,
      suffix: `${stats.total_sessions} sessions`,
      icon: Users,
    },
    {
      label: "Messages Exchanged",
      value: stats.total_messages,
      icon: MessageSquare,
    },
  ];

  return (
    <div className="min-h-dvh bg-[#212121] text-[#ECECEC]">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#171717]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-full border border-white/10 bg-[#2F2F2F] text-[#FFFFFF]">
              <ShieldCheck className="size-4.5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-base font-semibold text-balance text-[#FFFFFF] sm:text-lg">
                Owner Admin Dashboard — {collegeName}
              </h1>
              <p className="truncate text-xs text-[#8E8E8E]">
                Signed in exclusively as Owner ({owner.email})
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#2F2F2F] px-3 py-1.5 text-xs font-medium text-[#ECECEC] transition-colors duration-150 hover:bg-[#383838] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
            >
              <ArrowLeft className="size-3.5" aria-hidden="true" />
              Back to Chat
            </Link>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-transparent px-3 py-1.5 text-xs font-medium text-[#B4B4B4] transition-colors duration-150 hover:bg-[#2F2F2F] hover:text-[#ECECEC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
            >
              <LogOut className="size-3.5" aria-hidden="true" />
              Sign Out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {actionError && (
          <div
            role="alert"
            className="mb-5 flex items-center justify-between rounded-xl border border-red-500/30 bg-red-950/50 px-4 py-2.5 text-xs text-red-200"
          >
            <span>{actionError}</span>
            <button
              type="button"
              onClick={() => setActionError("")}
              className="ml-3 font-medium text-red-100 underline hover:text-white"
            >
              Dismiss
            </button>
          </div>
        )}

        {actionNotice && (
          <div
            role="status"
            className="mb-5 flex items-center justify-between rounded-xl border border-emerald-500/30 bg-emerald-950/40 px-4 py-2.5 text-xs text-emerald-200"
          >
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="size-4 text-emerald-400" aria-hidden="true" />
              {actionNotice}
            </span>
            <button
              type="button"
              onClick={() => setActionNotice("")}
              className="ml-3 font-medium text-emerald-100 underline hover:text-white"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Metrics Cards */}
        <div className="mb-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {statCards.map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.label}
                className="rounded-2xl border border-white/10 bg-[#171717] p-4"
              >
                <div className="flex items-center justify-between">
                  <p className="text-xs font-medium text-[#8E8E8E]">{card.label}</p>
                  <span className="flex size-8 items-center justify-center rounded-lg border border-white/10 bg-[#2F2F2F] text-[#FFFFFF]">
                    <Icon className="size-4" aria-hidden="true" />
                  </span>
                </div>
                <p className="mt-3 text-2xl font-semibold tabular-nums text-[#FFFFFF]">
                  {card.value}
                </p>
                {card.suffix && (
                  <p className="mt-0.5 text-xs text-[#8E8E8E]">{card.suffix}</p>
                )}
              </div>
            );
          })}
        </div>

        {/* Navigation Tabs */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-white/10">
          <div role="tablist" aria-label="Admin sections" className="flex gap-6">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "knowledge"}
              onClick={() => setActiveTab("knowledge")}
              className={cn(
                "relative pb-3 text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40",
                activeTab === "knowledge"
                  ? "text-[#FFFFFF]"
                  : "text-[#8E8E8E] hover:text-[#ECECEC]"
              )}
            >
              Knowledge Base (<span className="tabular-nums">{docs.length}</span>)
              {activeTab === "knowledge" && (
                <span aria-hidden="true" className="absolute inset-x-0 -bottom-px h-0.5 bg-[#FFFFFF]" />
              )}
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "gaps"}
              onClick={() => setActiveTab("gaps")}
              className={cn(
                "relative inline-flex items-center gap-1.5 pb-3 text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40",
                activeTab === "gaps"
                  ? "text-[#FFFFFF]"
                  : "text-[#8E8E8E] hover:text-[#ECECEC]"
              )}
            >
              <span>Knowledge Gaps</span>
              {openGaps.length > 0 && (
                <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[11px] font-semibold text-amber-300 tabular-nums">
                  {openGaps.length}
                </span>
              )}
              {activeTab === "gaps" && (
                <span aria-hidden="true" className="absolute inset-x-0 -bottom-px h-0.5 bg-[#FFFFFF]" />
              )}
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "students"}
              onClick={() => setActiveTab("students")}
              className={cn(
                "relative pb-3 text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40",
                activeTab === "students"
                  ? "text-[#FFFFFF]"
                  : "text-[#8E8E8E] hover:text-[#ECECEC]"
              )}
            >
              Students &amp; Activity
              {activeTab === "students" && (
                <span aria-hidden="true" className="absolute inset-x-0 -bottom-px h-0.5 bg-[#FFFFFF]" />
              )}
            </button>
          </div>

          {activeTab === "knowledge" && (
            <div className="mb-2 flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setUploadError("");
                  setUploadPreview(null);
                  setUploadOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-[#2A2A2A] px-3.5 py-1.5 text-xs font-medium text-[#ECECEC] transition-colors hover:bg-[#333333]"
              >
                <FileUp className="size-3.5" aria-hidden="true" />
                Upload PDF / Circular
              </button>
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#FFFFFF] px-4 py-1.5 text-xs font-semibold text-[#0D0D0D] transition-colors duration-150 hover:bg-[#E5E5E5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
              >
                <Plus className="size-4" aria-hidden="true" />
                Add College Info
              </button>
            </div>
          )}
        </div>

        {activeTab === "knowledge" ? (
          <div className="space-y-4">
            {/* Search & Filter */}
            <div className="flex flex-col gap-3 sm:flex-row">
              <div className="relative flex-1">
                <Search
                  className="pointer-events-none absolute left-3.5 top-3 size-4 text-[#FFFFFF]"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  aria-label="Search college knowledge articles"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search college docs by title, content, or source..."
                  className="w-full rounded-xl border border-white/10 bg-[#2F2F2F] py-2.5 pl-10 pr-3.5 text-sm text-[#ECECEC] placeholder:text-[#8E8E8E] outline-none transition-colors duration-150 focus:border-white/30"
                />
              </div>

              <select
                aria-label="Filter knowledge articles by category"
                value={filterCategory}
                onChange={(e) => setFilterCategory(e.target.value)}
                className="rounded-xl border border-white/10 bg-[#2F2F2F] px-3.5 py-2.5 text-sm text-[#ECECEC] outline-none transition-colors duration-150 focus:border-white/30"
              >
                <option value="" className="bg-[#2F2F2F]">
                  All Categories
                </option>
                {KNOWLEDGE_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value} className="bg-[#2F2F2F]">
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Docs Grid */}
            {filteredDocs.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-2xl border border-white/10 bg-[#171717] p-10 text-center">
                <p className="text-sm text-pretty text-[#B4B4B4]">
                  No knowledge articles match your current filter.
                </p>
                {searchQuery || filterCategory ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery("");
                      setFilterCategory("");
                    }}
                    className="mt-4 rounded-full border border-white/15 bg-[#2F2F2F] px-4 py-1.5 text-xs font-medium text-[#ECECEC] transition-colors duration-150 hover:bg-[#383838]"
                  >
                    Clear filters
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={openCreateModal}
                    className="mt-4 rounded-full bg-[#FFFFFF] px-4 py-1.5 text-xs font-semibold text-[#0D0D0D] transition-colors duration-150 hover:bg-[#E5E5E5]"
                  >
                    Add your first article
                  </button>
                )}
              </div>
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {filteredDocs.map((doc) => (
                  <div
                    key={doc.id}
                    className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#171717] p-5 transition-colors duration-150 hover:border-white/20"
                  >
                    <div>
                      <div className="mb-2.5 flex items-start justify-between gap-2">
                        <div>
                          <span className="inline-block rounded-md border border-white/10 bg-[#2F2F2F] px-2.5 py-0.5 text-xs font-medium text-[#B4B4B4]">
                            {CATEGORY_LABELS[doc.category] || doc.category}
                          </span>
                          <h3 className="mt-2 text-sm font-semibold text-balance text-[#FFFFFF]">
                            {doc.title}
                          </h3>
                        </div>

                        <button
                          type="button"
                          onClick={() => void handleTogglePublish(doc)}
                          className={cn(
                            "shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40",
                            doc.is_published
                              ? "border-white/25 bg-[#2F2F2F] text-[#FFFFFF] hover:bg-[#383838]"
                              : "border-white/10 bg-[#212121] text-[#8E8E8E] hover:bg-[#2F2F2F]"
                          )}
                        >
                          {doc.is_published ? "Published" : "Draft"}
                        </button>
                      </div>

                      <p className="line-clamp-4 text-xs leading-relaxed text-pretty text-[#B4B4B4]">
                        {doc.content}
                      </p>
                    </div>

                    <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-3 text-xs text-[#8E8E8E]">
                      <span className="truncate">Source: {doc.source_label}</span>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditModal(doc)}
                          aria-label={`Edit ${doc.title}`}
                          className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-medium text-[#ECECEC] transition-colors duration-150 hover:bg-[#2F2F2F] hover:text-[#FFFFFF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                        >
                          <Edit3 className="size-3.5 text-[#FFFFFF]" aria-hidden="true" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(doc)}
                          aria-label={`Delete ${doc.title}`}
                          className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-medium text-[#ECECEC] transition-colors duration-150 hover:bg-red-950/50 hover:text-red-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                        >
                          <Trash2 className="size-3.5 text-[#FFFFFF]" aria-hidden="true" />
                          Delete
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : activeTab === "gaps" ? (
          <div className="space-y-4">
            <div className="rounded-2xl border border-white/10 bg-[#171717] p-5">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-white">
                    Unanswered &amp; Low-Confidence Student Questions
                  </h2>
                  <p className="mt-0.5 text-xs text-[#8E8E8E]">
                    Automatically captured from low RAG matches, thumbs-down ratings, and student
                    helpdesk escalations. Turn any gap into an official knowledge doc in one click.
                  </p>
                </div>
              </div>

              {openGaps.length === 0 ? (
                <div className="rounded-xl border border-dashed border-white/10 p-8 text-center text-xs text-[#8E8E8E]">
                  No open knowledge gaps right now. Your knowledge base is covering student queries!
                </div>
              ) : (
                <div className="space-y-3">
                  {openGaps.map((gap) => (
                    <div
                      key={gap.id}
                      className="flex flex-col justify-between gap-3 rounded-xl border border-white/10 bg-[#212121] p-4 sm:flex-row sm:items-center"
                    >
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-md bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-300">
                            {GAP_REASON_LABELS[gap.source_reason]}
                          </span>
                          <span className="rounded-md bg-[#2F2F2F] px-2 py-0.5 text-[11px] text-[#ECECEC]">
                            Asked {gap.hit_count}×
                          </span>
                          {gap.category_guess && (
                            <span className="rounded-md border border-white/10 px-2 py-0.5 text-[11px] text-[#B4B4B4]">
                              {CATEGORY_LABELS[gap.category_guess] || gap.category_guess}
                            </span>
                          )}
                        </div>
                        <p className="text-sm font-medium text-white">&ldquo;{gap.query_text}&rdquo;</p>
                        {gap.rewritten_query && gap.rewritten_query !== gap.query_text && (
                          <p className="text-xs text-[#8E8E8E]">Note: {gap.rewritten_query}</p>
                        )}
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openCreateFromGap(gap)}
                          className="inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-xs font-semibold text-[#111111] transition-colors hover:bg-[#E5E5E5]"
                        >
                          <Plus className="size-3.5" aria-hidden="true" />
                          Create Doc
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleUpdateGapStatus(gap.id, "dismissed")}
                          className="rounded-full border border-white/15 px-3 py-1.5 text-xs font-medium text-[#B4B4B4] transition-colors hover:bg-[#2F2F2F] hover:text-white"
                        >
                          Dismiss
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="grid gap-6 lg:grid-cols-2">
            {/* Registered Students */}
            <div className="rounded-2xl border border-white/10 bg-[#171717] p-5">
              <h2 className="mb-3.5 text-base font-semibold text-balance text-[#FFFFFF]">
                Registered Accounts (<span className="tabular-nums">{students.length}</span>)
              </h2>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-white/10 text-[#8E8E8E]">
                      <th className="pb-2.5 font-medium">Name</th>
                      <th className="pb-2.5 font-medium">Branch / ID</th>
                      <th className="pb-2.5 font-medium">Email</th>
                      <th className="pb-2.5 font-medium">Role</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {students.map((st) => (
                      <tr key={st.id}>
                        <td className="py-2.5 font-medium text-[#ECECEC]">
                          {st.full_name || "—"}
                        </td>
                        <td className="py-2.5 text-[#B4B4B4]">
                          {st.department || st.student_id || "—"}
                        </td>
                        <td className="py-2.5 text-[#B4B4B4]">{st.email}</td>
                        <td className="py-2.5">
                          <span
                            className={cn(
                              "rounded-md border px-2 py-0.5 text-xs font-medium",
                              st.role === "owner"
                                ? "border-white/25 bg-[#2F2F2F] text-[#FFFFFF]"
                                : "border-white/10 bg-[#212121] text-[#B4B4B4]"
                            )}
                          >
                            {st.role}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Recent Chat Sessions */}
            <div className="rounded-2xl border border-white/10 bg-[#171717] p-5">
              <h2 className="mb-3.5 text-base font-semibold text-balance text-[#FFFFFF]">
                Recent Student Queries
              </h2>
              {recentSessions.length === 0 ? (
                <p className="text-xs text-[#8E8E8E]">No chat sessions recorded yet.</p>
              ) : (
                <ul className="divide-y divide-white/[0.06] text-xs">
                  {recentSessions.map((sess) => (
                    <li key={sess.id} className="flex items-center justify-between py-2.5">
                      <span className="truncate pr-3 font-medium text-[#ECECEC]">{sess.title}</span>
                      <span className="shrink-0 rounded-md border border-white/10 bg-[#2F2F2F] px-2 py-0.5 text-xs text-[#B4B4B4]">
                        {sess.model}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </main>

      {/* PDF / Circular Upload Modal */}
      {uploadOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="upload-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
        >
          <div className="w-full max-w-lg rounded-2xl border border-white/15 bg-[#171717] p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 id="upload-modal-title" className="text-lg font-semibold text-white">
                Upload College Circular (PDF / TXT / MD)
              </h2>
              <button
                type="button"
                aria-label="Close upload modal"
                onClick={() => setUploadOpen(false)}
                className="rounded-lg p-1.5 text-white hover:bg-[#2F2F2F]"
              >
                <X className="size-5" aria-hidden="true" />
              </button>
            </div>

            <p className="mb-4 text-xs text-[#B4B4B4]">
              Upload an official JAIN FET circular, syllabus, exam timetable, or fee notice (max 5
              MB). Text will be extracted, auto-chunked, and indexed with free pgvector embeddings.
            </p>

            <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-white/20 bg-[#212121] p-6 text-center transition-colors hover:border-white/40">
              {uploading ? (
                <Loader2 className="size-6 animate-spin text-white" aria-hidden="true" />
              ) : (
                <FileText className="size-6 text-white" aria-hidden="true" />
              )}
              <span className="mt-2 text-xs font-medium text-white">
                {uploading ? "Extracting text..." : "Choose a .pdf, .txt, or .md file"}
              </span>
              <span className="mt-1 text-[11px] text-[#8E8E8E]">Up to 5 MB</span>
              <input
                type="file"
                accept=".pdf,.txt,.md,application/pdf,text/plain,text/markdown"
                disabled={uploading}
                onChange={(e) => void handleFileSelectForPreview(e)}
                className="hidden"
              />
            </label>

            {uploadError && (
              <div
                role="alert"
                className="mt-3 rounded-xl border border-red-500/30 bg-red-950/50 px-3.5 py-2 text-xs text-red-200"
              >
                {uploadError}
              </div>
            )}

            {uploadPreview && (
              <div className="mt-4 space-y-3 rounded-xl border border-emerald-500/25 bg-emerald-950/25 p-3.5 text-xs">
                <div className="flex items-center justify-between text-emerald-200">
                  <span className="font-medium">{uploadPreview.fileName}</span>
                  <span>
                    {uploadPreview.pageCount} page(s) · ~{uploadPreview.estimatedChunks} RAG
                    chunk(s)
                  </span>
                </div>
                <p className="line-clamp-4 whitespace-pre-wrap rounded-lg bg-[#171717] p-2.5 text-[11px] text-[#B4B4B4]">
                  {content}
                </p>
                {uploadPreview.truncated && (
                  <p className="text-[11px] text-amber-300">
                    Note: Very long document trimmed to 40,000 characters.
                  </p>
                )}
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={proceedFromUploadToEditor}
                    className="rounded-full bg-white px-4 py-1.5 text-xs font-semibold text-[#111111] hover:bg-[#E5E5E5]"
                  >
                    Review &amp; Publish
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Create / Edit Dialog */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="article-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
        >
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-white/15 bg-[#171717] p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h2
                id="article-modal-title"
                className="text-lg font-semibold text-balance text-[#FFFFFF]"
              >
                {editingDoc
                  ? "Edit College Knowledge Article"
                  : resolvingGapId
                    ? "Resolve Knowledge Gap with Official Doc"
                    : "Add College Knowledge Article"}
              </h2>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-[#FFFFFF] transition-colors duration-150 hover:bg-[#2F2F2F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
              >
                <X className="size-5" aria-hidden="true" />
              </button>
            </div>

            {error && (
              <div
                role="alert"
                className="mb-3 rounded-xl border border-red-500/30 bg-red-950/50 px-3.5 py-2 text-xs text-red-200"
              >
                {error}
              </div>
            )}

            <form onSubmit={handleSaveDoc} className="space-y-4">
              <div>
                <label
                  htmlFor="doc-title"
                  className="mb-1.5 block text-xs font-medium text-[#B4B4B4]"
                >
                  Title
                </label>
                <input
                  ref={titleInputRef}
                  id="doc-title"
                  type="text"
                  required
                  maxLength={200}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Semester 2 Exam Timetable Notice"
                  className="w-full rounded-xl border border-white/15 bg-[#212121] px-3.5 py-2 text-sm text-[#ECECEC] placeholder:text-[#8E8E8E] outline-none transition-colors duration-150 focus:border-white/40"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="doc-category"
                    className="mb-1.5 block text-xs font-medium text-[#B4B4B4]"
                  >
                    Category
                  </label>
                  <select
                    id="doc-category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full rounded-xl border border-white/15 bg-[#212121] px-3.5 py-2 text-sm text-[#ECECEC] outline-none transition-colors duration-150 focus:border-white/40"
                  >
                    {KNOWLEDGE_CATEGORIES.map((c) => (
                      <option key={c.value} value={c.value} className="bg-[#212121]">
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="doc-source"
                    className="mb-1.5 block text-xs font-medium text-[#B4B4B4]"
                  >
                    Source Label
                  </label>
                  <input
                    id="doc-source"
                    type="text"
                    maxLength={150}
                    value={sourceLabel}
                    onChange={(e) => setSourceLabel(e.target.value)}
                    placeholder="e.g. Admissions Office"
                    className="w-full rounded-xl border border-white/15 bg-[#212121] px-3.5 py-2 text-sm text-[#ECECEC] placeholder:text-[#8E8E8E] outline-none transition-colors duration-150 focus:border-white/40"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="doc-source-url"
                  className="mb-1.5 block text-xs font-medium text-[#B4B4B4]"
                >
                  Official Source URL (Optional — shown in Citation Drawer)
                </label>
                <input
                  id="doc-source-url"
                  type="url"
                  maxLength={300}
                  value={sourceUrl}
                  onChange={(e) => setSourceUrl(e.target.value)}
                  placeholder="https://set.jainuniversity.ac.in/..."
                  className="w-full rounded-xl border border-white/15 bg-[#212121] px-3.5 py-2 text-sm text-[#ECECEC] placeholder:text-[#8E8E8E] outline-none transition-colors duration-150 focus:border-white/40"
                />
              </div>

              <div>
                <label
                  htmlFor="doc-content"
                  className="mb-1.5 block text-xs font-medium text-[#B4B4B4]"
                >
                  Content (Auto-chunked &amp; vector-indexed for RAG)
                </label>
                <textarea
                  id="doc-content"
                  rows={7}
                  required
                  maxLength={40000}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="Write or paste verified college information here..."
                  className="w-full rounded-xl border border-white/15 bg-[#212121] px-3.5 py-2.5 text-sm text-[#ECECEC] placeholder:text-[#8E8E8E] outline-none transition-colors duration-150 focus:border-white/40"
                />
              </div>

              <label className="flex items-center gap-2.5 text-xs font-medium text-[#B4B4B4]">
                <input
                  type="checkbox"
                  checked={isPublished}
                  onChange={(e) => setIsPublished(e.target.checked)}
                  className="size-4 rounded border-white/20 bg-[#212121] accent-[#FFFFFF]"
                />
                Published (visible to chatbot RAG retrieval)
              </label>

              <div className="flex justify-end gap-2.5 border-t border-white/10 pt-4">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-full border border-white/15 bg-transparent px-4 py-2 text-xs font-medium text-[#ECECEC] transition-colors duration-150 hover:bg-[#2F2F2F]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#0D0D0D] transition-colors duration-150 hover:bg-[#E5E5E5] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {saving && <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />}
                  {saving ? "Indexing..." : editingDoc ? "Update Article" : "Publish & Index"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Destructive Action AlertDialog */}
      {deleteTarget && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="delete-dialog-title"
          aria-describedby="delete-dialog-desc"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
        >
          <div className="w-full max-w-sm rounded-2xl border border-white/15 bg-[#171717] p-6 shadow-2xl">
            <h2
              id="delete-dialog-title"
              className="text-base font-semibold text-balance text-[#FFFFFF]"
            >
              Delete college knowledge article?
            </h2>
            <p
              id="delete-dialog-desc"
              className="mt-2 text-xs leading-relaxed text-pretty text-[#B4B4B4]"
            >
              &ldquo;{deleteTarget.title}&rdquo; and its vector chunks will be permanently removed
              from the knowledge base.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                ref={cancelDeleteRef}
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="rounded-full border border-white/15 px-4 py-2 text-xs font-medium text-[#ECECEC] transition-colors duration-150 hover:bg-[#2F2F2F]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void confirmDeleteDoc()}
                className="inline-flex items-center gap-1.5 rounded-full bg-red-600 px-4 py-2 text-xs font-semibold text-white transition-colors duration-150 hover:bg-red-500 disabled:opacity-50"
              >
                {deleting && <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />}
                {deleting ? "Deleting..." : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
