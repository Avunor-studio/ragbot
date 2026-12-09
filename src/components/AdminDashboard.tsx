"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  BookOpen,
  Edit3,
  FileText,
  LogOut,
  MessageSquare,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  Users,
  X,
  Loader2,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import type { AuthenticatedUser } from "@/lib/auth-guard";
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
    const [overviewRes, docsRes] = await Promise.all([
      fetch("/api/admin/overview"),
      fetch("/api/admin/knowledge"),
    ]);
    if (overviewRes.ok) {
      const ov = (await overviewRes.json()) as { stats: AdminStats };
      setStats(ov.stats);
    }
    if (docsRes.ok) {
      const kd = (await docsRes.json()) as { documents: KnowledgeDoc[] };
      setDocs(kd.documents);
    }
  }

  async function handleSaveDoc(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");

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

      const data = (await res.json()) as { error?: string };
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

  async function handleDeleteDoc(id: string) {
    if (!confirm("Delete this college knowledge article?")) return;
    const res = await fetch(`/api/admin/knowledge/${id}`, { method: "DELETE" });
    if (res.ok) {
      await refreshOverview();
    }
  }

  async function handleTogglePublish(doc: KnowledgeDoc) {
    const res = await fetch(`/api/admin/knowledge/${doc.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isPublished: !doc.is_published }),
    });
    if (res.ok) {
      await refreshOverview();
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
      iconWrap: "bg-[#F9EAE4] text-[#C2593F] border-[#C2593F]/20",
    },
    {
      label: "Registered Students",
      value: stats.total_students,
      icon: Users,
      iconWrap: "bg-[#EEF5F0] text-[#3F6E58] border-[#3F6E58]/20",
    },
    {
      label: "Chat Sessions",
      value: stats.total_sessions,
      icon: MessageSquare,
      iconWrap: "bg-[#FDF5E6] text-[#B87D24] border-[#D99B38]/25",
    },
    {
      label: "Messages Exchanged",
      value: stats.total_messages,
      icon: FileText,
      iconWrap: "bg-[#F2EAE0] text-[#635447] border-[#E2D6C5]",
    },
  ];

  return (
    <div className="relative min-h-screen bg-[#FAF6EF] text-[#231B15]">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_10%_0%,rgba(217,155,56,0.10),transparent_42%),radial-gradient(circle_at_90%_10%,rgba(194,89,63,0.08),transparent_40%)]"
      />

      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[#E2D6C5] bg-[#F2EAE0]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#D99B38]/35 bg-[#FDF5E6] text-[#B87D24] shadow-[0_6px_16px_-8px_rgba(217,155,56,0.45)]">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h1
                className="truncate text-base font-semibold tracking-tight text-[#231B15] sm:text-xl"
                style={{ fontFamily: "var(--font-serif), Georgia, serif" }}
              >
                Owner Admin Dashboard — {collegeName}
              </h1>
              <p className="truncate text-xs text-[#635447]">
                Signed in exclusively as Owner ({owner.email})
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2D6C5] bg-[#FFFDF9] px-3.5 py-2 text-xs font-semibold text-[#231B15] shadow-[0_4px_12px_-6px_rgba(68,42,24,0.12)] transition hover:bg-[#EAE0D2]"
            >
              <ArrowLeft className="h-3.5 w-3.5 text-[#C2593F]" />
              Back to Chat
            </Link>
            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={() => void handleLogout()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2D6C5] bg-[#FAF6EF] px-3.5 py-2 text-xs font-semibold text-[#635447] transition hover:bg-[#EAE0D2] hover:text-[#231B15]"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </motion.button>
          </div>
        </div>
      </header>

      <main className="relative mx-auto max-w-7xl px-4 py-7 sm:px-6">
        {/* Metrics Cards */}
        <div className="mb-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {statCards.map((card, index) => {
            const Icon = card.icon;
            return (
              <motion.div
                key={card.label}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: 0.35,
                  delay: index * 0.06,
                  ease: [0.22, 1, 0.36, 1],
                }}
                className="rounded-2xl border border-[#E2D6C5] bg-[#FFFDF9] p-5 shadow-[0_14px_34px_-18px_rgba(68,42,24,0.14)]"
              >
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#8C7B6B]">
                    {card.label}
                  </p>
                  <span
                    className={`flex h-8 w-8 items-center justify-center rounded-xl border ${card.iconWrap}`}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                </div>
                <p
                  className="mt-3 text-3xl font-semibold text-[#231B15]"
                  style={{ fontFamily: "var(--font-serif), Georgia, serif" }}
                >
                  {card.value}{" "}
                  {card.suffix && (
                    <span className="font-sans text-sm font-normal text-[#8C7B6B]">
                      {card.suffix}
                    </span>
                  )}
                </p>
              </motion.div>
            );
          })}
        </div>

        {/* Navigation Tabs */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-[#E2D6C5]">
          <div className="flex gap-6">
            <button
              type="button"
              onClick={() => setActiveTab("knowledge")}
              className={`relative pb-3.5 text-sm font-semibold transition ${
                activeTab === "knowledge"
                  ? "text-[#C2593F]"
                  : "text-[#8C7B6B] hover:text-[#231B15]"
              }`}
            >
              College Knowledge Base ({docs.length})
              {activeTab === "knowledge" && (
                <motion.span
                  layoutId="admin-tab"
                  transition={{ type: "spring", stiffness: 420, damping: 32 }}
                  className="absolute inset-x-0 -bottom-px h-0.5 rounded-full bg-[#C2593F]"
                />
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("students")}
              className={`relative pb-3.5 text-sm font-semibold transition ${
                activeTab === "students"
                  ? "text-[#C2593F]"
                  : "text-[#8C7B6B] hover:text-[#231B15]"
              }`}
            >
              Students &amp; Chat Activity
              {activeTab === "students" && (
                <motion.span
                  layoutId="admin-tab"
                  transition={{ type: "spring", stiffness: 420, damping: 32 }}
                  className="absolute inset-x-0 -bottom-px h-0.5 rounded-full bg-[#C2593F]"
                />
              )}
            </button>
          </div>

          {activeTab === "knowledge" && (
            <motion.button
              type="button"
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.97 }}
              onClick={openCreateModal}
              className="mb-2.5 inline-flex items-center gap-1.5 rounded-xl bg-[#C2593F] px-4 py-2 text-xs font-semibold text-[#FFFDF9] shadow-[0_8px_20px_-8px_rgba(194,89,63,0.6)] transition hover:bg-[#A84831]"
            >
              <Plus className="h-4 w-4" />
              Add College Info
            </motion.button>
          )}
        </div>

        {activeTab === "knowledge" ? (
          <div className="space-y-4">
            {/* Search & Filter */}
            <div className="flex flex-col gap-3 sm:flex-row">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-[#8C7B6B]" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search college docs by title, content, or source..."
                  className="w-full rounded-xl border border-[#E2D6C5] bg-[#FFFDF9] py-2.5 pl-10 pr-3.5 text-sm text-[#231B15] placeholder:text-[#8C7B6B] outline-none transition focus:border-[#C2593F] focus:ring-3 focus:ring-[#C2593F]/20"
                />
              </div>

              <select
                value={filterCategory}
                onChange={(e) => setFilterCategory(e.target.value)}
                className="rounded-xl border border-[#E2D6C5] bg-[#FFFDF9] px-3.5 py-2.5 text-sm text-[#231B15] outline-none transition focus:border-[#C2593F] focus:ring-3 focus:ring-[#C2593F]/20"
              >
                <option value="">All Categories</option>
                {KNOWLEDGE_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Docs Grid */}
            {filteredDocs.length === 0 ? (
              <div className="rounded-2xl border border-[#E2D6C5] bg-[#FFFDF9] p-10 text-center">
                <p className="text-sm font-medium text-[#635447]">
                  No knowledge articles match your current filter.
                </p>
              </div>
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {filteredDocs.map((doc) => (
                  <div
                    key={doc.id}
                    className="flex flex-col justify-between rounded-2xl border border-[#E2D6C5] bg-[#FFFDF9] p-5 shadow-[0_10px_28px_-18px_rgba(68,42,24,0.14)] transition hover:border-[#D4C3AE]"
                  >
                    <div>
                      <div className="mb-2.5 flex items-start justify-between gap-2">
                        <div>
                          <span className="inline-block rounded-md border border-[#C2593F]/15 bg-[#F9EAE4] px-2.5 py-0.5 text-[11px] font-semibold text-[#C2593F]">
                            {CATEGORY_LABELS[doc.category] || doc.category}
                          </span>
                          <h3 className="mt-2 text-sm font-bold text-[#231B15]">{doc.title}</h3>
                        </div>

                        <button
                          type="button"
                          onClick={() => void handleTogglePublish(doc)}
                          className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition ${
                            doc.is_published
                              ? "border-[#3F6E58]/25 bg-[#EEF5F0] text-[#3F6E58] hover:bg-[#E1EFE5]"
                              : "border-[#E2D6C5] bg-[#F2EAE0] text-[#635447] hover:bg-[#EAE0D2]"
                          }`}
                        >
                          {doc.is_published ? "Published" : "Draft"}
                        </button>
                      </div>

                      <p className="line-clamp-4 text-xs leading-relaxed text-[#635447]">
                        {doc.content}
                      </p>
                    </div>

                    <div className="mt-4 flex items-center justify-between border-t border-[#F2EAE0] pt-3 text-xs text-[#8C7B6B]">
                      <span>Source: {doc.source_label}</span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditModal(doc)}
                          className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-medium text-[#635447] transition hover:bg-[#F2EAE0] hover:text-[#C2593F]"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteDoc(doc.id)}
                          className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-medium text-[#635447] transition hover:bg-[#F9EAE4] hover:text-[#A84831]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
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
            <div className="rounded-2xl border border-[#E2D6C5] bg-[#FFFDF9] p-5 shadow-[0_14px_34px_-18px_rgba(68,42,24,0.14)]">
              <h2
                className="mb-3.5 text-base font-semibold text-[#231B15]"
                style={{ fontFamily: "var(--font-serif), Georgia, serif" }}
              >
                Registered Accounts ({initialStudents.length})
              </h2>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#E2D6C5] text-[#8C7B6B]">
                      <th className="pb-2.5 font-semibold">Name</th>
                      <th className="pb-2.5 font-semibold">Student ID</th>
                      <th className="pb-2.5 font-semibold">Email</th>
                      <th className="pb-2.5 font-semibold">Role</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F2EAE0]">
                    {initialStudents.map((st) => (
                      <tr key={st.id}>
                        <td className="py-2.5 font-medium text-[#231B15]">
                          {st.full_name || "—"}
                        </td>
                        <td className="py-2.5 text-[#635447]">{st.student_id || "—"}</td>
                        <td className="py-2.5 text-[#635447]">{st.email}</td>
                        <td className="py-2.5">
                          <span
                            className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                              st.role === "owner"
                                ? "border-[#D99B38]/30 bg-[#FDF5E6] text-[#9A6518]"
                                : "border-[#E2D6C5] bg-[#F2EAE0] text-[#635447]"
                            }`}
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
            <div className="rounded-2xl border border-[#E2D6C5] bg-[#FFFDF9] p-5 shadow-[0_14px_34px_-18px_rgba(68,42,24,0.14)]">
              <h2
                className="mb-3.5 text-base font-semibold text-[#231B15]"
                style={{ fontFamily: "var(--font-serif), Georgia, serif" }}
              >
                Recent Student Queries
              </h2>
              {initialRecentSessions.length === 0 ? (
                <p className="text-xs text-[#8C7B6B]">No chat sessions recorded yet.</p>
              ) : (
                <ul className="divide-y divide-[#F2EAE0] text-xs">
                  {initialRecentSessions.map((sess) => (
                    <li key={sess.id} className="flex items-center justify-between py-2.5">
                      <span className="truncate pr-3 font-medium text-[#231B15]">{sess.title}</span>
                      <span className="shrink-0 rounded-md border border-[#E2D6C5] bg-[#F2EAE0] px-2 py-0.5 text-[11px] text-[#635447]">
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

      {/* Create / Edit Modal */}
      <AnimatePresence>
        {modalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#231B15]/45 p-4 backdrop-blur-xs"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              transition={{ type: "spring", stiffness: 360, damping: 28 }}
              className="w-full max-w-lg rounded-3xl border border-[#E2D6C5] bg-[#FFFDF9] p-6 shadow-[0_24px_64px_-20px_rgba(35,27,21,0.35)]"
            >
              <div className="mb-4 flex items-center justify-between">
                <h2
                  className="text-lg font-semibold text-[#231B15]"
                  style={{ fontFamily: "var(--font-serif), Georgia, serif" }}
                >
                  {editingDoc ? "Edit College Knowledge Article" : "Add College Knowledge Article"}
                </h2>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg p-1.5 text-[#8C7B6B] transition hover:bg-[#F2EAE0] hover:text-[#231B15]"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {error && (
                <div className="mb-3 rounded-xl border border-[#C2593F]/30 bg-[#F9EAE4] px-3.5 py-2 text-xs text-[#8F3520]">
                  {error}
                </div>
              )}

              <form onSubmit={handleSaveDoc} className="space-y-4">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#635447]">
                    Title
                  </label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. Semester 2 Exam Timetable Notice"
                    className="w-full rounded-xl border border-[#E2D6C5] bg-[#FAF6EF]/65 px-3.5 py-2 text-sm text-[#231B15] placeholder:text-[#8C7B6B]/75 outline-none transition focus:border-[#C2593F] focus:bg-[#FFFDF9] focus:ring-3 focus:ring-[#C2593F]/20"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#635447]">
                      Category
                    </label>
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      className="w-full rounded-xl border border-[#E2D6C5] bg-[#FAF6EF]/65 px-3 py-2 text-sm text-[#231B15] outline-none transition focus:border-[#C2593F] focus:bg-[#FFFDF9] focus:ring-3 focus:ring-[#C2593F]/20"
                    >
                      {KNOWLEDGE_CATEGORIES.map((c) => (
                        <option key={c.value} value={c.value}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#635447]">
                      Source Label
                    </label>
                    <input
                      type="text"
                      value={sourceLabel}
                      onChange={(e) => setSourceLabel(e.target.value)}
                      placeholder="e.g. Admissions Office"
                      className="w-full rounded-xl border border-[#E2D6C5] bg-[#FAF6EF]/65 px-3.5 py-2 text-sm text-[#231B15] placeholder:text-[#8C7B6B]/75 outline-none transition focus:border-[#C2593F] focus:bg-[#FFFDF9] focus:ring-3 focus:ring-[#C2593F]/20"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#635447]">
                    Content (Details the AI Chatbot will use)
                  </label>
                  <textarea
                    rows={6}
                    required
                    value={content}
                    onChange={(e) => setContent(e.target.value)}
                    placeholder="Write accurate, detailed college information here..."
                    className="w-full rounded-xl border border-[#E2D6C5] bg-[#FAF6EF]/65 px-3.5 py-2.5 text-sm text-[#231B15] placeholder:text-[#8C7B6B]/75 outline-none transition focus:border-[#C2593F] focus:bg-[#FFFDF9] focus:ring-3 focus:ring-[#C2593F]/20"
                  />
                </div>

                <label className="flex items-center gap-2.5 text-xs font-medium text-[#635447]">
                  <input
                    type="checkbox"
                    checked={isPublished}
                    onChange={(e) => setIsPublished(e.target.checked)}
                    className="h-4 w-4 rounded border-[#E2D6C5] accent-[#C2593F]"
                  />
                  Published (visible to chatbot RAG retrieval)
                </label>

                <div className="flex justify-end gap-2.5 border-t border-[#F2EAE0] pt-4">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="rounded-xl border border-[#E2D6C5] bg-[#FAF6EF] px-4 py-2 text-xs font-semibold text-[#635447] transition hover:bg-[#EAE0D2]"
                  >
                    Cancel
                  </button>
                  <motion.button
                    type="submit"
                    disabled={saving}
                    whileTap={saving ? undefined : { scale: 0.97 }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#C2593F] px-4 py-2 text-xs font-semibold text-[#FFFDF9] shadow-[0_8px_18px_-8px_rgba(194,89,63,0.6)] transition hover:bg-[#A84831] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    {saving ? "Saving..." : editingDoc ? "Update Article" : "Publish Article"}
                  </motion.button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
