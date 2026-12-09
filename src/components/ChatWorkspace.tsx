"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  ArrowUp,
  ArrowUpRight,
  BookOpen,
  Check,
  Copy,
  GraduationCap,
  Loader2,
  LogOut,
  Menu,
  MessageSquare,
  ShieldCheck,
  SquarePen,
  Trash2,
  X,
} from "lucide-react";
import type { AuthenticatedUser } from "@/lib/auth-guard";
import { cn } from "@/lib/cn";
import { CATEGORY_LABELS, STARTER_PROMPTS } from "@/lib/constants";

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

function isSafeExternalHref(href: string | undefined): href is string {
  if (!href) return false;
  try {
    const parsed = new URL(href);
    return parsed.protocol === "https:" || parsed.protocol === "http:" || parsed.protocol === "mailto:";
  } catch {
    return false;
  }
}

const SAFE_MARKDOWN_COMPONENTS: Components = {
  // Block external Markdown images to prevent prompt-injected tracking/data exfiltration
  img: () => null,
  a: ({ href, children }) => {
    if (!isSafeExternalHref(href)) {
      return <span>{children}</span>;
    }
    return (
      <a href={href} target="_blank" rel="noopener noreferrer nofollow">
        {children}
      </a>
    );
  },
};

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
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [loadingSession, setLoadingSession] = useState(false);
  const [error, setError] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const streamAbortRef = useRef<AbortController | null>(null);
  const loadSeqRef = useRef(0);

  useEffect(() => {
    return () => {
      streamAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streaming]);

  useEffect(() => {
    if (!sidebarOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setSidebarOpen(false);
        menuButtonRef.current?.focus();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [sidebarOpen]);

  function adjustTextareaHeight(el: HTMLTextAreaElement | null) {
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }

  async function refreshSessions() {
    try {
      const res = await fetch("/api/sessions");
      if (res.ok) {
        const data = (await res.json()) as { sessions: ChatSessionItem[] };
        setSessions(data.sessions);
      }
    } catch {
      // Ignore transient sidebar refresh errors
    }
  }

  async function loadSession(sessionId: string) {
    streamAbortRef.current?.abort();
    streamAbortRef.current = null;
    setStreaming(false);

    const requestSeq = ++loadSeqRef.current;
    setError("");
    setLoadingSession(true);
    setActiveSessionId(sessionId);
    setSidebarOpen(false);
    try {
      const res = await fetch(`/api/sessions/${sessionId}`);
      if (requestSeq !== loadSeqRef.current) return;
      if (!res.ok) {
        setError("Could not load selected chat session.");
        return;
      }
      const data = (await res.json()) as {
        session: ChatSessionItem;
        messages: ChatMessage[];
      };
      if (requestSeq !== loadSeqRef.current) return;
      setMessages(data.messages);
    } catch {
      if (requestSeq === loadSeqRef.current) {
        setError("Failed to fetch conversation.");
      }
    } finally {
      if (requestSeq === loadSeqRef.current) {
        setLoadingSession(false);
      }
    }
  }

  function startNewChat() {
    streamAbortRef.current?.abort();
    streamAbortRef.current = null;
    loadSeqRef.current += 1;
    setStreaming(false);
    setLoadingSession(false);
    setActiveSessionId(null);
    setMessages([]);
    setError("");
    setSidebarOpen(false);
    textareaRef.current?.focus();
  }

  async function deleteSession(sessionId: string) {
    setError("");
    try {
      const res = await fetch(`/api/sessions/${sessionId}`, { method: "DELETE" });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error || "Could not delete chat session.");
        return;
      }
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
      if (activeSessionId === sessionId) {
        startNewChat();
      }
    } catch {
      setError("Network error while deleting chat session.");
    }
  }

  async function handleLogout() {
    streamAbortRef.current?.abort();
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    router.push("/login");
    router.refresh();
  }

  async function copyMessage(id: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      setError("Unable to copy to clipboard in this browser context.");
    }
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

    const controller = new AbortController();
    streamAbortRef.current = controller;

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

    let receivedContent = false;

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          message: query,
          sessionId: activeSessionId,
          category: overrideCategory,
        }),
      });

      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        setError(errData.error || `Request failed (${res.status}).`);
        setMessages((prev) => prev.filter((m) => m.id !== assistantMsgId));
        return;
      }

      if (!res.body) {
        setError("Empty response stream from server.");
        setMessages((prev) => prev.filter((m) => m.id !== assistantMsgId));
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let resolvedSessionId = activeSessionId;

      const handleChunk = async (chunk: string) => {
        const line = chunk.trim();
        if (!line.startsWith("data:")) return;
        const jsonStr = line.slice(5).trim();
        if (!jsonStr) return;

        try {
          const event = JSON.parse(jsonStr) as {
            type: "meta" | "delta" | "done" | "error";
            sessionId?: string;
            sources?: SourceItem[];
            content?: string;
            message?: string;
          };

          if (controller.signal.aborted) return;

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
            receivedContent = true;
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
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const chunks = buffer.split("\n\n");
        buffer = chunks.pop() ?? "";

        for (const chunk of chunks) {
          await handleChunk(chunk);
        }
      }

      // Flush trailing buffered SSE chunk if stream closed without trailing blank line
      buffer += decoder.decode();
      if (buffer.trim()) {
        await handleChunk(buffer);
      }

      if (!receivedContent && !controller.signal.aborted) {
        setMessages((prev) => prev.filter((m) => m.id !== assistantMsgId));
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      setError("Network error while contacting chatbot.");
      setMessages((prev) => prev.filter((m) => m.id !== assistantMsgId));
    } finally {
      if (streamAbortRef.current === controller) {
        streamAbortRef.current = null;
        setStreaming(false);
      }
    }
  }

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    void sendMessage();
  }

  const initials = getInitials(user.fullName);

  return (
    <div className="flex h-dvh overflow-hidden bg-[#212121] text-[#ECECEC]">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-20 bg-black/60 lg:hidden"
          onClick={() => {
            setSidebarOpen(false);
            menuButtonRef.current?.focus();
          }}
        />
      )}

      {/* Left Sidebar (ChatGPT #171717 rail) */}
      <aside
        aria-label="Chat history navigation"
        className={cn(
          "fixed inset-y-0 left-0 z-30 w-64 shrink-0 flex-col overflow-hidden border-r border-white/10 bg-[#171717] text-[#ECECEC] lg:static lg:flex",
          sidebarOpen ? "flex" : "hidden"
        )}
      >
        {/* Top Sidebar Actions */}
        <div className="flex items-center justify-between gap-2 px-3 pt-3 pb-2">
          <button
            type="button"
            onClick={startNewChat}
            className="flex flex-1 items-center justify-between rounded-lg px-2.5 py-2 text-sm font-medium text-[#ECECEC] transition-colors duration-150 hover:bg-[#212121] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-[#2F2F2F] text-[#FFFFFF]">
                <GraduationCap className="size-4" aria-hidden="true" />
              </span>
              <span className="truncate">New chat</span>
            </span>
            <SquarePen className="size-4 shrink-0 text-[#FFFFFF]" aria-hidden="true" />
          </button>

          {sidebarOpen && (
            <button
              type="button"
              onClick={() => {
                setSidebarOpen(false);
                menuButtonRef.current?.focus();
              }}
              aria-label="Close navigation"
              className="shrink-0 rounded-lg p-2 text-[#FFFFFF] transition-colors duration-150 hover:bg-[#212121] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 lg:hidden"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          )}
        </div>

        {/* Saved Conversations */}
        <div className="flex-1 overflow-y-auto px-2 py-2">
          <p className="mb-1.5 px-2.5 text-xs font-medium text-[#8E8E8E]">Recent chats</p>
          {sessions.length === 0 ? (
            <div className="mx-1 rounded-lg border border-dashed border-white/10 px-3 py-4 text-xs text-pretty text-[#8E8E8E]">
              No saved chats yet. Start with a topic or ask a college question.
            </div>
          ) : (
            <ul className="space-y-0.5">
              {sessions.map((s) => {
                const isActive = activeSessionId === s.id;
                return (
                  <li
                    key={s.id}
                    className={cn(
                      "group flex items-center rounded-lg transition-colors duration-150",
                      isActive ? "bg-[#2F2F2F] text-[#FFFFFF]" : "text-[#ECECEC] hover:bg-[#212121]"
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => void loadSession(s.id)}
                      className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                    >
                      <MessageSquare
                        className="size-3.5 shrink-0 text-[#FFFFFF]"
                        aria-hidden="true"
                      />
                      <span className="truncate">{s.title}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void deleteSession(s.id)}
                      title="Delete chat"
                      aria-label={`Delete chat ${s.title}`}
                      className="mr-1 shrink-0 rounded-md p-1.5 text-[#FFFFFF] opacity-80 transition-colors duration-150 hover:bg-[#383838] focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 sm:opacity-0 sm:group-hover:opacity-100"
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Footer: Owner-only Admin Link + User Profile */}
        <div className="space-y-1.5 border-t border-white/10 p-2.5">
          {user.role === "owner" && (
            <Link
              href="/admin"
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-[#ECECEC] transition-colors duration-150 hover:bg-[#212121] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
            >
              <ShieldCheck className="size-4 shrink-0 text-[#FFFFFF]" aria-hidden="true" />
              <span className="truncate">Owner Admin Dashboard</span>
            </Link>
          )}

          <div className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 hover:bg-[#212121]">
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[#2F2F2F] text-xs font-semibold text-[#FFFFFF]">
                {initials}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-medium text-[#ECECEC]">{user.fullName}</p>
                <p className="truncate text-xs text-[#8E8E8E]">
                  {user.role === "owner" ? "Owner" : user.studentId || "Student"} · {user.email}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleLogout()}
              title="Sign out"
              aria-label="Sign out"
              className="shrink-0 rounded-lg p-1.5 text-[#FFFFFF] transition-colors duration-150 hover:bg-[#2F2F2F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
            >
              <LogOut className="size-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex min-w-0 flex-1 flex-col overflow-hidden bg-[#212121]">
        {/* Minimal ChatGPT Top Bar */}
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-white/[0.06] bg-[#212121] px-3 py-2.5 sm:px-5">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <button
              ref={menuButtonRef}
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation menu"
              className="shrink-0 rounded-lg p-2 text-[#FFFFFF] transition-colors duration-150 hover:bg-[#2F2F2F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 lg:hidden"
            >
              <Menu className="size-5" aria-hidden="true" />
            </button>

            <div className="min-w-0 flex-1">
              <h1 className="truncate text-sm font-semibold text-balance text-[#ECECEC] sm:text-base">
                {collegeName} — Student Helpdesk AI
              </h1>
            </div>
          </div>
        </header>

        {/* Chat Thread */}
        <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-6">
          <div className="mx-auto max-w-3xl space-y-6">
            {loadingSession ? (
              <div
                role="status"
                aria-busy="true"
                className="flex flex-col gap-4 py-10"
              >
                <div className="ml-auto h-11 w-2/3 animate-pulse rounded-3xl bg-[#2F2F2F]" />
                <div className="h-24 w-4/5 animate-pulse rounded-2xl bg-[#2A2A2A]" />
                <div className="flex items-center justify-center gap-2 pt-2 text-xs text-[#8E8E8E]">
                  <Loader2 className="size-4 animate-spin text-[#FFFFFF]" aria-hidden="true" />
                  <span>Loading conversation...</span>
                </div>
              </div>
            ) : messages.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-8 sm:py-16">
                <div className="mb-4 flex size-12 items-center justify-center rounded-full border border-white/10 bg-[#2F2F2F] text-[#FFFFFF]">
                  <GraduationCap className="size-6" aria-hidden="true" />
                </div>
                <h2 className="text-center text-2xl font-semibold text-balance text-[#ECECEC] sm:text-3xl">
                  What can I help with?
                </h2>
                <p className="mt-2 max-w-md text-center text-sm text-pretty text-[#B4B4B4]">
                  Ask anything about {collegeName} — grounded in official handbooks, fees,
                  hostels, and campus notices.
                </p>

                <div className="mt-8 grid w-full gap-2.5 sm:grid-cols-2">
                  {STARTER_PROMPTS.map((item) => (
                    <button
                      type="button"
                      key={item.title}
                      onClick={() => void sendMessage(item.prompt, item.category)}
                      className="group flex flex-col justify-between rounded-2xl border border-white/10 bg-[#2A2A2A] p-3.5 text-left transition-colors duration-150 hover:border-white/20 hover:bg-[#2F2F2F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <span className="text-xs font-medium text-[#ECECEC]">{item.title}</span>
                        <ArrowUpRight
                          className="size-3.5 shrink-0 text-[#FFFFFF]"
                          aria-hidden="true"
                        />
                      </div>
                      <p className="mt-1 line-clamp-2 text-xs text-pretty text-[#B4B4B4]">
                        {item.prompt}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={cn("flex", msg.role === "user" ? "justify-end" : "justify-start")}
                >
                  {msg.role === "user" ? (
                    <div className="max-w-[85%] break-words rounded-3xl bg-[#2F2F2F] px-5 py-3 text-sm leading-relaxed text-[#ECECEC] sm:max-w-[75%]">
                      <p className="whitespace-pre-wrap text-pretty">{msg.content}</p>
                    </div>
                  ) : (
                    <div className="flex w-full items-start gap-3.5">
                      <div className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full border border-white/15 bg-[#171717] text-[#FFFFFF]">
                        <GraduationCap className="size-4" aria-hidden="true" />
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="markdown-body text-pretty text-[#ECECEC]">
                          {msg.content ? (
                            <ReactMarkdown
                              remarkPlugins={[remarkGfm]}
                              components={SAFE_MARKDOWN_COMPONENTS}
                            >
                              {msg.content}
                            </ReactMarkdown>
                          ) : (
                            <span
                              role="status"
                              className="inline-flex items-center gap-2 py-1 text-sm text-[#B4B4B4]"
                            >
                              <span
                                className="size-2 animate-pulse rounded-full bg-[#FFFFFF]"
                                aria-hidden="true"
                              />
                              <span>Searching college records...</span>
                            </span>
                          )}
                        </div>

                        {msg.content && (
                          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 pt-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {msg.sources && msg.sources.length > 0 && (
                                <>
                                  <BookOpen
                                    className="size-3.5 shrink-0 text-[#FFFFFF]"
                                    aria-hidden="true"
                                  />
                                  {msg.sources.map((src, idx) => (
                                    <span
                                      key={src.id}
                                      title={`${src.title} (${src.source_label})`}
                                      className="rounded-full border border-white/10 bg-[#2A2A2A] px-2.5 py-0.5 text-xs text-[#B4B4B4]"
                                    >
                                      [{idx + 1}] {CATEGORY_LABELS[src.category] || src.category}:{" "}
                                      {src.title}
                                    </span>
                                  ))}
                                </>
                              )}
                            </div>

                            <button
                              type="button"
                              onClick={() => void copyMessage(msg.id, msg.content)}
                              aria-label={
                                copiedId === msg.id ? "Copied response" : "Copy response"
                              }
                              className={cn(
                                "inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40",
                                copiedId === msg.id
                                  ? "text-[#FFFFFF]"
                                  : "text-[#B4B4B4] hover:bg-[#2F2F2F] hover:text-[#FFFFFF]"
                              )}
                            >
                              {copiedId === msg.id ? (
                                <>
                                  <Check className="size-3.5 text-[#FFFFFF]" aria-hidden="true" />
                                  <span>Copied</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="size-3.5 text-[#FFFFFF]" aria-hidden="true" />
                                  <span>Copy</span>
                                </>
                              )}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              ))
            )}
            <div ref={bottomRef} />
          </div>
        </div>

        {/* Inline Error Banner */}
        {error && (
          <div role="alert" className="mx-auto mb-2 w-full max-w-3xl px-4 sm:px-6">
            <div className="flex items-center justify-between rounded-xl border border-red-500/30 bg-red-950/50 px-4 py-2.5 text-xs text-red-200">
              <span>{error}</span>
              <button
                type="button"
                onClick={() => setError("")}
                className="ml-3 font-medium text-red-100 underline hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {/* ChatGPT Bottom Pill Composer */}
        <div className="shrink-0 bg-[#212121] px-4 pb-3 pt-1 sm:px-6 sm:pb-4">
          <form
            onSubmit={handleFormSubmit}
            className="mx-auto flex max-w-3xl items-end gap-2 rounded-3xl border border-white/10 bg-[#2F2F2F] px-3 py-2 focus-within:border-white/25"
          >
            <textarea
              ref={textareaRef}
              aria-label="Message input"
              rows={1}
              maxLength={2000}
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
              placeholder="Message Campus AI..."
              className="max-h-40 min-h-[40px] flex-1 resize-none bg-transparent px-2 py-2 text-sm leading-snug text-[#ECECEC] placeholder:text-[#8E8E8E] outline-none"
            />
            <button
              type="submit"
              disabled={streaming || !input.trim()}
              aria-label="Send message"
              className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[#FFFFFF] text-[#0D0D0D] transition-colors duration-150 hover:bg-[#E5E5E5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 disabled:cursor-not-allowed disabled:bg-[#424242] disabled:text-[#212121]"
            >
              {streaming ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <ArrowUp className="size-4 stroke-[2.5]" aria-hidden="true" />
              )}
            </button>
          </form>
          <p className="mt-2 hidden text-center text-xs text-[#8E8E8E] sm:block">
            Grounded in official college records · Press Enter to send, Shift+Enter for a new line
          </p>
        </div>
      </main>
    </div>
  );
}
