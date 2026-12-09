"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  BookOpen,
  Edit3,
  FileText,
  Loader2,
  LogOut,
  MessageSquare,
  Plus,
  Search,
  ShieldCheck,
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
  is_published: boolean;
  created_at: string;
  updated_at: string;
}

export interface AdminStats {
  total_students: number;
  total_sessions: number;
  total_messages: number;
  total_docs: number;
  published_docs: number;
}

export interface StudentRow {
  id: string;
  email: string;
  full_name: string;
  student_id: string;
  role: string;
  created_at: string;
}

export interface RecentSessionRow {
  id: string;
  user_id: string;
  title: string;
  model: string;
  updated_at: string;
}

export default function AdminDashboard({
  owner,
  collegeName,
  initialStats,
  initialDocs,
  initialStudents,
  initialRecentSessions,
}: {
  owner: AuthenticatedUser;
  collegeName: string;
  initialStats: AdminStats;
  initialDocs: KnowledgeDoc[];
  initialStudents: StudentRow[];
  initialRecentSessions: RecentSessionRow[];
}) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<"knowledge" | "students">("knowledge");
  const [stats, setStats] = useState<AdminStats>(initialStats);
  const [docs, setDocs] = useState<KnowledgeDoc[]>(initialDocs);
  const [students, setStudents] = useState<StudentRow[]>(initialStudents);
  const [recentSessions, setRecentSessions] = useState<RecentSessionRow[]>(initialRecentSessions);
  const [actionError, setActionError] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [filterCategory, setFilterCategory] = useState("");

  // Modal state for Create / Edit
  const [modalOpen, setModalOpen] = useState(false);
  const [editingDoc, setEditingDoc] = useState<KnowledgeDoc | null>(null);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<string>("admissions");
  const [sourceLabel, setSourceLabel] = useState("Jain University FET Handbook");
  const [content, setContent] = useState("");
  const [isPublished, setIsPublished] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  // Accessible AlertDialog state for destructive delete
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
    if (!modalOpen && !deleteTarget) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        if (deleteTarget && !deleting) setDeleteTarget(null);
        else if (modalOpen && !saving) setModalOpen(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [modalOpen, deleteTarget, saving, deleting]);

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

  function openCreateModal() {
    setEditingDoc(null);
    setTitle("");
    setCategory("admissions");
    setSourceLabel("Jain University FET Handbook");
    setContent("");
    setIsPublished(true);
    setError("");
    setModalOpen(true);
  }

  function openEditModal(doc: KnowledgeDoc) {
    setEditingDoc(doc);
    setTitle(doc.title);
    setCategory(doc.category);
    setSourceLabel(doc.source_label);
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
        };
        setStats(ov.stats);
        if (ov.students) setStudents(ov.students);
        if (ov.recentSessions) setRecentSessions(ov.recentSessions);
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

    try {
      const endpoint = editingDoc
        ? `/api/admin/knowledge/${editingDoc.id}`
        : "/api/admin/knowledge";
      const method = editingDoc ? "PATCH" : "POST";

      const res = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, category, sourceLabel, content, isPublished }),
      });

      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error || "Failed to save document.");
        setSaving(false);
        return;
      }

      setModalOpen(false);
      await refreshOverview();
    } catch {
      setError("Network error while saving document.");
    } finally {
      setSaving(false);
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

  const statCards = [
    {
      label: "Knowledge Articles",
      value: stats.published_docs,
      suffix: `/ ${stats.total_docs} total`,
      icon: BookOpen,
    },
    {
      label: "Registered Students",
      value: stats.total_students,
      icon: Users,
    },
    {
      label: "Chat Sessions",
      value: stats.total_sessions,
      icon: MessageSquare,
    },
    {
      label: "Messages Exchanged",
      value: stats.total_messages,
      icon: FileText,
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

        {/* Metrics Cards */}
        <div className="mb-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {statCards.map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.label}
                className="rounded-2xl border border-white/10 bg-[#171717] p-5"
              >
                <div className="flex items-center justify-between">
                  <p className="text-xs font-medium text-[#8E8E8E]">{card.label}</p>
                  <span className="flex size-8 items-center justify-center rounded-lg border border-white/10 bg-[#2F2F2F] text-[#FFFFFF]">
                    <Icon className="size-4" aria-hidden="true" />
                  </span>
                </div>
                <p className="mt-3 text-3xl font-semibold tabular-nums text-[#FFFFFF]">
                  {card.value}{" "}
                  {card.suffix && (
                    <span className="text-sm font-normal text-[#8E8E8E]">{card.suffix}</span>
                  )}
                </p>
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
              College Knowledge Base (<span className="tabular-nums">{docs.length}</span>)
              {activeTab === "knowledge" && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 -bottom-px h-0.5 bg-[#FFFFFF]"
                />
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
              Students &amp; Chat Activity
              {activeTab === "students" && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 -bottom-px h-0.5 bg-[#FFFFFF]"
                />
              )}
            </button>
          </div>

          {activeTab === "knowledge" && (
            <button
              type="button"
              onClick={openCreateModal}
              className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-[#FFFFFF] px-4 py-1.5 text-xs font-semibold text-[#0D0D0D] transition-colors duration-150 hover:bg-[#E5E5E5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
            >
              <Plus className="size-4" aria-hidden="true" />
              Add College Info
            </button>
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
                      <th className="pb-2.5 font-medium">Student ID</th>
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
                        <td className="py-2.5 text-[#B4B4B4]">{st.student_id || "—"}</td>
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

      {/* Create / Edit Dialog */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="article-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
        >
          <div className="w-full max-w-lg rounded-2xl border border-white/15 bg-[#171717] p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h2
                id="article-modal-title"
                className="text-lg font-semibold text-balance text-[#FFFFFF]"
              >
                {editingDoc ? "Edit College Knowledge Article" : "Add College Knowledge Article"}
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
                  htmlFor="doc-content"
                  className="mb-1.5 block text-xs font-medium text-[#B4B4B4]"
                >
                  Content (Details the AI Chatbot will use)
                </label>
                <textarea
                  id="doc-content"
                  rows={6}
                  required
                  maxLength={20000}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="Write accurate, detailed college information here..."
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
                  {saving ? "Saving..." : editingDoc ? "Update Article" : "Publish Article"}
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
            <p id="delete-dialog-desc" className="mt-2 text-xs leading-relaxed text-pretty text-[#B4B4B4]">
              &ldquo;{deleteTarget.title}&rdquo; will be permanently removed from the knowledge base
              and can no longer be cited by the chatbot.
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
