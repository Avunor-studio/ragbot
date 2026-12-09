"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowUpRight,
  BookOpen,
  Check,
  Copy,
  GraduationCap,
  Loader2,
  LogOut,
  Menu,
  MessageSquare,
  Plus,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import type { AuthenticatedUser } from "@/lib/auth-guard";
import { CATEGORY_LABELS, KNOWLEDGE_CATEGORIES, STARTER_PROMPTS } from "@/lib/constants";

interface SourceItem {
  id: string;
  title: string;
  category: string;
  source_label: string;
}

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  sources?: SourceItem[];
}

interface ChatSessionItem {
  id: string;
  title: string;
  updated_at: string;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "U";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export default function ChatWorkspace({
  user,
  initialSessions,
  collegeName,
}: {
  user: AuthenticatedUser;
  initialSessions: ChatSessionItem[];
  collegeName: string;
}) {
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sessions, setSessions] = useState<ChatSessionItem[]>(initialSessions);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>("");
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [loadingSession, setLoadingSession] = useState(false);
  const [error, setError] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streaming]);

  function adjustTextareaHeight(el: HTMLTextAreaElement | null) {
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 144)}px`;
  }

  async function refreshSessions() {
    const res = await fetch("/api/sessions");
    if (res.ok) {
      const data = (await res.json()) as { sessions: ChatSessionItem[] };
      setSessions(data.sessions);
    }
  }

  async function loadSession(sessionId: string) {
    setError("");
    setLoadingSession(true);
    setActiveSessionId(sessionId);
    setSidebarOpen(false);
    try {
      const res = await fetch(`/api/sessions/${sessionId}`);
      if (!res.ok) {
        setError("Could not load selected chat session.");
        return;
      }
      const data = (await res.json()) as {
        session: ChatSessionItem;
        messages: ChatMessage[];
      };
      setMessages(data.messages);
    } catch {
      setError("Failed to fetch conversation.");
    } finally {
      setLoadingSession(false);
    }
  }

  function startNewChat() {
    setActiveSessionId(null);
    setMessages([]);
    setError("");
    setSidebarOpen(false);
  }

  async function deleteSession(sessionId: string, e: React.MouseEvent) {
    e.stopPropagation();
    const res = await fetch(`/api/sessions/${sessionId}`, { method: "DELETE" });
    if (res.ok) {
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
      if (activeSessionId === sessionId) {
        startNewChat();
      }
    }
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  async function copyMessage(id: string, text: string) {
    await navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  }

  async function sendMessage(textToSend?: string, overrideCategory?: string) {
    const query = (textToSend ?? input).trim();
    if (!query || streaming) return;

    setError("");
    if (!textToSend) {
      setInput("");
      if (textareaRef.current) {
        textareaRef.current.style.height = "auto";
      }
    }

    const userMsg: ChatMessage = {
      id: `temp-user-${Date.now()}`,
      role: "user",
      content: query,
    };
    const assistantMsgId = `temp-assistant-${Date.now()}`;
    const assistantPlaceholder: ChatMessage = {
      id: assistantMsgId,
      role: "assistant",
      content: "",
      sources: [],
    };

    setMessages((prev) => [...prev, userMsg, assistantPlaceholder]);
    setStreaming(true);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: query,
          sessionId: activeSessionId,
          category: overrideCategory ?? selectedCategory,
        }),
      });

      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        setError(errData.error || `Request failed (${res.status}).`);
        setMessages((prev) => prev.filter((m) => m.id !== assistantMsgId));
        setStreaming(false);
        return;
      }

      if (!res.body) {
        setError("Empty response stream from server.");
        setStreaming(false);
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let resolvedSessionId = activeSessionId;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const chunks = buffer.split("\n\n");
        buffer = chunks.pop() ?? "";

        for (const chunk of chunks) {
          const line = chunk.trim();
          if (!line.startsWith("data:")) continue;
          const jsonStr = line.slice(5).trim();
          if (!jsonStr) continue;

          try {
            const event = JSON.parse(jsonStr) as {
              type: "meta" | "delta" | "done" | "error";
              sessionId?: string;
              sources?: SourceItem[];
              content?: string;
              message?: string;
            };

            if (event.type === "meta") {
              if (event.sessionId) {
                resolvedSessionId = event.sessionId;
                setActiveSessionId(event.sessionId);
              }
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId ? { ...m, sources: event.sources ?? [] } : m
                )
              );
            } else if (event.type === "delta" && event.content) {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId ? { ...m, content: m.content + event.content } : m
                )
              );
            } else if (event.type === "error") {
              setError(event.message || "Error during generation.");
            } else if (event.type === "done" && resolvedSessionId) {
              await refreshSessions();
            }
          } catch {
            // Skip malformed partial chunk
          }
        }
      }
    } catch {
      setError("Network error while contacting chatbot.");
      setMessages((prev) => prev.filter((m) => m.id !== assistantMsgId));
    } finally {
      setStreaming(false);
    }
  }

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    void sendMessage();
  }

  const initials = getInitials(user.fullName);

  return (
    <div className="warm-ambient-canvas flex h-screen overflow-hidden bg-[#FAF6EF] text-[#231B15]">
      {/* Mobile Sidebar Backdrop */}
      <AnimatePresence>
        {sidebarOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 z-20 bg-[#231B15]/35 backdrop-blur-[2px] lg:hidden"
            onClick={() => setSidebarOpen(false)}
          />
        )}
      </AnimatePresence>

      {/* Left Linen Sidebar */}
      <motion.aside
        initial={false}
        animate={sidebarOpen ? { x: [-24, 0], opacity: [0.6, 1] } : { x: 0, opacity: 1 }}
        transition={{ duration: 0.2, ease: "easeOut" }}
        className={`fixed inset-y-0 left-0 z-30 w-72 shrink-0 flex-col overflow-hidden border-r border-[#E2D6C5] bg-[#F2EAE0] text-[#231B15] shadow-[16px_0_40px_-20px_rgba(35,27,21,0.28)] lg:static lg:flex lg:shadow-none ${
          sidebarOpen ? "flex" : "hidden"
        }`}
      >
        <div className="flex items-center justify-between gap-2.5 border-b border-[#E2D6C5] px-4 py-4">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#C2593F] text-[#FFFDF9] shadow-[0_4px_12px_-4px_rgba(194,89,63,0.45)]">
              <GraduationCap className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <p
                className="truncate text-sm font-semibold text-[#231B15]"
                title={collegeName}
                style={{ fontFamily: "var(--font-serif), Georgia, serif" }}
              >
                {collegeName}
              </p>
              <p className="truncate text-[11px] font-medium text-[#635447]">
                Campus Info Assistant
              </p>
            </div>
          </div>

          {sidebarOpen && (
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              aria-label="Close navigation"
              className="shrink-0 rounded-lg p-1.5 text-[#635447] transition hover:bg-[#EAE0D2] hover:text-[#231B15] lg:hidden"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>

        <div className="p-3.5">
          <motion.button
            type="button"
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.97 }}
            transition={{ type: "spring", stiffness: 420, damping: 26 }}
            onClick={startNewChat}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#C2593F] px-3.5 py-2.5 text-sm font-medium text-[#FFFDF9] shadow-[0_8px_18px_-8px_rgba(194,89,63,0.55)] transition-colors hover:bg-[#A84831]"
          >
            <Plus className="h-4 w-4" />
            New Conversation
          </motion.button>
        </div>

        {/* Saved Conversations */}
        <div className="flex-1 overflow-y-auto px-3 py-1.5">
          <p className="mb-2.5 px-1.5 text-[11px] font-semibold uppercase tracking-[0.09em] text-[#8C7B6B]">
            Your Chat History
          </p>
          {sessions.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#D9CBB8] bg-[#FAF6EF]/60 px-3 py-4 text-xs leading-relaxed text-[#635447]">
              No saved conversations yet. Ask any college question to begin.
            </div>
          ) : (
            <ul className="space-y-1.5">
              <AnimatePresence initial={false}>
                {sessions.map((s) => {
                  const isActive = activeSessionId === s.id;
                  return (
                    <motion.li
                      key={s.id}
                      layout
                      initial={{ opacity: 0, x: -8 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: -8 }}
                      transition={{ duration: 0.18 }}
                    >
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => void loadSession(s.id)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") void loadSession(s.id);
                        }}
                        className={`group relative flex cursor-pointer items-center justify-between rounded-xl border px-3 py-2.5 text-xs transition ${
                          isActive
                            ? "border-[#E2D6C5] bg-[#FFFDF9] font-medium text-[#231B15] shadow-[0_3px_10px_-6px_rgba(68,42,24,0.18)]"
                            : "border-transparent text-[#635447] hover:bg-[#EAE0D2]/85 hover:text-[#231B15]"
                        }`}
                      >
                        {isActive && (
                          <span
                            aria-hidden="true"
                            className="absolute inset-y-2 left-0 w-1 rounded-r-full bg-[#C2593F]"
                          />
                        )}
                        <div className="flex min-w-0 flex-1 items-center gap-2.5">
                          <MessageSquare
                            className={`h-3.5 w-3.5 shrink-0 ${
                              isActive ? "text-[#C2593F]" : "text-[#8C7B6B]"
                            }`}
                          />
                          <span className="truncate">{s.title}</span>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => void deleteSession(s.id, e)}
                          title="Delete chat"
                          aria-label={`Delete chat ${s.title}`}
                          className="ml-2 shrink-0 rounded-md p-1 text-[#8C7B6B] opacity-75 transition hover:bg-[#F9EAE4] hover:text-[#C2593F] sm:opacity-0 sm:group-hover:opacity-100 sm:focus:opacity-100"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </motion.li>
                  );
                })}
              </AnimatePresence>
            </ul>
          )}
        </div>

        {/* Footer: Owner-only Admin Link + Student Profile */}
        <div className="space-y-2.5 border-t border-[#E2D6C5] p-3.5">
          {user.role === "owner" && (
            <Link
              href="/admin"
              className="flex w-full items-center gap-2.5 rounded-xl border border-[#D99B38]/45 bg-[#FDF5E6] px-3 py-2.5 text-xs font-semibold text-[#7A5212] shadow-2xs transition hover:bg-[#FAECD0]"
            >
              <ShieldCheck className="h-4 w-4 shrink-0 text-[#C6831E]" />
              <span>Owner Admin Dashboard</span>
            </Link>
          )}

          <div className="flex items-center justify-between gap-2.5 rounded-xl border border-[#E2D6C5] bg-[#FAF6EF]/85 px-3 py-2.5">
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#C2593F]/20 bg-[#F9EAE4] text-[11px] font-bold text-[#C2593F]">
                {initials}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-[#231B15]">{user.fullName}</p>
                <p className="truncate text-[11px] text-[#635447]">
                  {user.role === "owner" ? "Owner" : user.studentId || "Student"} · {user.email}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleLogout()}
              title="Sign out"
              aria-label="Sign out"
              className="shrink-0 rounded-lg p-1.5 text-[#635447] transition hover:bg-[#EAE0D2] hover:text-[#231B15]"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </motion.aside>

      {/* Main Content */}
      <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Editorial Top Header */}
        <header className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#E2D6C5] bg-[#FAF6EF]/90 px-4 py-3 backdrop-blur-md sm:gap-3 sm:px-6">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation menu"
              className="shrink-0 rounded-xl border border-[#E2D6C5] bg-[#FFFDF9] p-2 text-[#635447] transition hover:bg-[#EAE0D2] hover:text-[#231B15] lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>

            <div className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#C2593F]/20 bg-[#F9EAE4] text-[#C2593F] sm:flex">
              <GraduationCap className="h-4.5 w-4.5" />
            </div>

            <div className="min-w-0 flex-1">
              <h1
                className="truncate text-base font-semibold tracking-tight text-[#231B15] sm:text-lg"
                style={{ fontFamily: "var(--font-serif), Georgia, serif" }}
              >
                {collegeName} — Student Helpdesk AI
              </h1>
              <p className="truncate text-xs text-[#635447]">
                Verified answers on admissions, courses, hostels, fees, exams &amp; campus
                facilities
              </p>
            </div>
          </div>

          <div className="shrink-0">
            <select
              aria-label="Filter by college topic"
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="rounded-full border border-[#D9CBB8] bg-[#FFFDF9] px-3.5 py-1.5 text-xs font-medium text-[#231B15] shadow-2xs outline-none transition hover:border-[#C2593F]/60 focus:border-[#C2593F] focus:ring-2 focus:ring-[#C2593F]/15"
            >
              <option value="">All College Topics</option>
              {KNOWLEDGE_CATEGORIES.map((cat) => (
                <option key={cat.value} value={cat.value}>
                  {cat.label}
                </option>
              ))}
            </select>
          </div>
        </header>

        {/* Chat Messages Area */}
        <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-6">
          <div className="mx-auto max-w-3xl space-y-6">
            {loadingSession ? (
              <div className="flex items-center justify-center py-20 text-sm text-[#635447]">
                <Loader2 className="mr-2.5 h-5 w-5 animate-spin text-[#C2593F]" />
                Loading conversation...
              </div>
            ) : messages.length === 0 ? (
              <div className="py-4 sm:py-10">
                <motion.div
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.32, ease: "easeOut" }}
                  className="mb-8 text-center"
                >
                  <div className="mx-auto mb-4 flex h-13 w-13 items-center justify-center rounded-2xl border border-[#C2593F]/20 bg-[#F9EAE4] text-[#C2593F] shadow-[0_8px_20px_-10px_rgba(194,89,63,0.4)]">
                    <Sparkles className="h-6 w-6" />
                  </div>
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#C2593F]">
                    Official Campus Companion
                  </p>
                  <h2
                    className="text-2xl font-semibold tracking-tight text-[#231B15] sm:text-3xl"
                    style={{ fontFamily: "var(--font-serif), Georgia, serif" }}
                  >
                    Ask anything about {collegeName}
                  </h2>
                  <p className="mx-auto mt-2.5 max-w-lg text-sm leading-relaxed text-[#635447]">
                    Instant, grounded answers drawn from the official college knowledge base,
                    academic handbooks, and campus notices.
                  </p>
                </motion.div>

                <div className="grid gap-3.5 sm:grid-cols-2">
                  {STARTER_PROMPTS.map((item, idx) => (
                    <motion.button
                      type="button"
                      key={item.title}
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.28, delay: 0.06 + idx * 0.045, ease: "easeOut" }}
                      whileHover={{ y: -2 }}
                      whileTap={{ scale: 0.985 }}
                      onClick={() => void sendMessage(item.prompt, item.category)}
                      className="group flex flex-col justify-between rounded-2xl border border-[#E2D6C5] bg-[#FFFDF9] p-4 text-left shadow-[0_6px_18px_-12px_rgba(68,42,24,0.16)] transition-colors hover:border-[#C2593F]/50 hover:bg-[#FFFBF5] hover:shadow-[0_12px_24px_-14px_rgba(194,89,63,0.28)]"
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <p className="text-[11px] font-semibold uppercase tracking-[0.07em] text-[#C2593F]">
                          {item.title}
                        </p>
                        <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-[#8C7B6B] opacity-70 transition-all group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[#C2593F] group-hover:opacity-100" />
                      </div>
                      <p className="mt-1.5 text-sm leading-relaxed text-[#231B15]/90">
                        {item.prompt}
                      </p>
                    </motion.button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg) => (
                <motion.div
                  key={msg.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.22, ease: "easeOut" }}
                  className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
                >
                  {msg.role === "user" ? (
                    <div className="max-w-[88%] break-words rounded-2xl rounded-br-md bg-[#C2593F] px-4 py-3 text-[14.5px] leading-relaxed text-[#FFFDF9] shadow-[0_8px_20px_-10px_rgba(194,89,63,0.55)] sm:max-w-[78%]">
                      <p className="whitespace-pre-wrap">{msg.content}</p>
                    </div>
                  ) : (
                    <div className="w-full max-w-[95%] break-words rounded-2xl border border-[#E6DAC8] bg-[#FFFDF9] px-5 py-4 text-[#231B15] shadow-[0_8px_24px_-16px_rgba(68,42,24,0.18)] sm:max-w-[88%]">
                      <div className="mb-2.5 flex items-center gap-2">
                        <span className="inline-flex h-5 w-5 items-center justify-center rounded-md bg-[#F9EAE4] text-[#C2593F]">
                          <GraduationCap className="h-3 w-3" />
                        </span>
                        <span className="text-xs font-semibold text-[#231B15]">Campus Guide</span>
                        <span className="rounded-full bg-[#3F6E58]/10 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-[#3F6E58]">
                          Verified
                        </span>
                      </div>

                      <div className="markdown-body text-[14.5px] leading-[1.7] text-[#231B15]">
                        {msg.content ? (
                          <ReactMarkdown remarkPlugins={[remarkGfm]}>{msg.content}</ReactMarkdown>
                        ) : (
                          <span className="inline-flex items-center gap-2.5 py-1 text-sm text-[#635447]">
                            <span className="inline-flex items-center gap-1" aria-hidden="true">
                              <motion.span
                                className="h-2 w-2 rounded-full bg-[#C2593F]"
                                animate={{ opacity: [0.35, 1, 0.35], scale: [0.85, 1.15, 0.85] }}
                                transition={{ duration: 1.2, repeat: Infinity, delay: 0 }}
                              />
                              <motion.span
                                className="h-2 w-2 rounded-full bg-[#D99B38]"
                                animate={{ opacity: [0.35, 1, 0.35], scale: [0.85, 1.15, 0.85] }}
                                transition={{ duration: 1.2, repeat: Infinity, delay: 0.2 }}
                              />
                              <motion.span
                                className="h-2 w-2 rounded-full bg-[#C2593F]"
                                animate={{ opacity: [0.35, 1, 0.35], scale: [0.85, 1.15, 0.85] }}
                                transition={{ duration: 1.2, repeat: Infinity, delay: 0.4 }}
                              />
                            </span>
                            <span>Searching college records...</span>
                          </span>
                        )}
                      </div>

                      {msg.content && (
                        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#EFE5D6] pt-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {msg.sources && msg.sources.length > 0 && (
                              <>
                                <BookOpen className="h-3.5 w-3.5 shrink-0 text-[#8C7B6B]" />
                                {msg.sources.map((src, idx) => (
                                  <span
                                    key={src.id}
                                    title={`${src.title} (${src.source_label})`}
                                    className="rounded-full border border-[#E6DAC8] bg-[#FAF6EF] px-2.5 py-0.5 text-[11px] font-medium text-[#635447]"
                                  >
                                    [{idx + 1}] {CATEGORY_LABELS[src.category] || src.category}:{" "}
                                    {src.title}
                                  </span>
                                ))}
                              </>
                            )}
                          </div>

                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.94 }}
                            onClick={() => void copyMessage(msg.id, msg.content)}
                            className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-medium transition ${
                              copiedId === msg.id
                                ? "bg-[#3F6E58]/10 text-[#3F6E58]"
                                : "text-[#8C7B6B] hover:bg-[#F2EAE0] hover:text-[#231B15]"
                            }`}
                          >
                            {copiedId === msg.id ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-[#3F6E58]" />
                                Copied
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5" />
                                Copy
                              </>
                            )}
                          </motion.button>
                        </div>
                      )}
                    </div>
                  )}
                </motion.div>
              ))
            )}
            <div ref={bottomRef} />
          </div>
        </div>

        {/* Animated Error Banner */}
        <AnimatePresence>
          {error && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 6 }}
              transition={{ duration: 0.18 }}
              className="mx-auto mb-2 w-full max-w-3xl px-4 sm:px-6"
            >
              <div className="flex items-center justify-between rounded-xl border border-[#C2593F]/30 bg-[#F9EAE4] px-4 py-2.5 text-xs text-[#8C331D] shadow-2xs">
                <span>{error}</span>
                <button
                  type="button"
                  onClick={() => setError("")}
                  className="ml-3 font-semibold underline hover:text-[#231B15]"
                >
                  Dismiss
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Floating-feel Warm Composer */}
        <div className="bg-gradient-to-t from-[#FAF6EF] via-[#FAF6EF]/95 to-transparent px-4 pb-4 pt-2 sm:px-6">
          <form
            onSubmit={handleFormSubmit}
            className="mx-auto flex max-w-3xl items-end gap-2 rounded-2xl border border-[#D9CBB8] bg-[#FFFDF9] p-2 shadow-[0_10px_30px_-14px_rgba(68,42,24,0.18)] transition focus-within:border-[#C2593F] focus-within:ring-2 focus-within:ring-[#C2593F]/15"
          >
            <textarea
              ref={textareaRef}
              rows={1}
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                adjustTextareaHeight(e.target);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void sendMessage();
                }
              }}
              placeholder="Ask about courses, hostels, fees, exams..."
              className="max-h-36 min-h-[42px] flex-1 resize-none bg-transparent px-2.5 py-2 text-sm leading-snug text-[#231B15] placeholder:text-[#8C7B6B] outline-none"
            />
            <motion.button
              type="submit"
              disabled={streaming || !input.trim()}
              aria-label="Send message"
              whileHover={streaming || !input.trim() ? undefined : { scale: 1.02 }}
              whileTap={streaming || !input.trim() ? undefined : { scale: 0.96 }}
              className="flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-[#C2593F] px-4 text-sm font-medium text-[#FFFDF9] shadow-[0_6px_14px_-6px_rgba(194,89,63,0.5)] transition-colors hover:bg-[#A84831] disabled:opacity-45 disabled:shadow-none"
            >
              {streaming ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              <span className="hidden sm:inline">Send</span>
            </motion.button>
          </form>
          <p className="mt-2 hidden text-center text-[11px] text-[#8C7B6B] sm:block">
            Grounded in official college records · Press Enter to send, Shift+Enter for a new line
          </p>
        </div>
      </main>
    </div>
  );
}
