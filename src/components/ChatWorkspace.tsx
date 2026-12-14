"use client";

import {
  Children,
  FormEvent,
  Fragment,
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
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
  Globe,
  GraduationCap,
  Loader2,
  LogIn,
  LogOut,
  Menu,
  MessageSquare,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  SquarePen,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import type { AuthenticatedUser } from "@/lib/auth-guard";
import { cn } from "@/lib/cn";
import {
  CATEGORY_LABELS,
  type PreferredLanguage,
  STARTER_PROMPTS,
  SUPPORTED_LANGUAGES,
} from "@/lib/constants";
import type { CampusCardType } from "@/lib/query-rewrite";
import type { RetrievalConfidence } from "@/lib/rag";
import CampusCards from "@/components/CampusCards";
import CitationDrawer, { type SourceItem } from "@/components/CitationDrawer";
import HelpdeskEscalationCard from "@/components/HelpdeskEscalationCard";
import ProfileModal, { type StudentPreferences } from "@/components/ProfileModal";
import VoiceInputButton from "@/components/VoiceInputButton";

interface ChatMessage {
  id: string;
  dbMessageId?: string | null;
  role: "user" | "assistant";
  content: string;
  promptForReply?: string;
  sources?: SourceItem[];
  confidence?: RetrievalConfidence;
  followUps?: string[];
  suggestedCard?: CampusCardType;
  feedback?: 1 | -1 | null;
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

/**
 * Turns inline [1], [2] markers inside markdown text nodes into interactive citation buttons.
 */
function renderCitationsInChildren(
  children: ReactNode,
  sources: SourceItem[] | undefined,
  onSelectCitation: (source: SourceItem, num: number) => void
): ReactNode {
  if (!sources || sources.length === 0) return children;

  return Children.map(children, (child, childIdx) => {
    if (typeof child !== "string") return child;
    if (!/\[\d+\]/.test(child)) return child;

    const parts = child.split(/(\[\d+\])/g);
    return (
      <Fragment key={childIdx}>
        {parts.map((part, partIdx) => {
          const match = part.match(/^\[(\d+)\]$/);
          if (!match) return part;
          const num = Number(match[1]);
          const target = sources[num - 1];
          if (!target) return part;

          return (
            <button
              key={partIdx}
              type="button"
              onClick={() => onSelectCitation(target, num)}
              title={`View source: ${target.title}`}
              className="mx-0.5 inline-flex items-center rounded bg-[#2F2F2F] px-1.5 py-0.5 align-baseline font-mono text-[11px] font-semibold text-white ring-1 ring-white/15 transition-colors hover:bg-white hover:text-[#111111]"
            >
              {num}
            </button>
          );
        })}
      </Fragment>
    );
  });
}

export default function ChatWorkspace({
  user,
  initialSessions,
  collegeName,
  embedMode = false,
}: {
  user: AuthenticatedUser | null;
  initialSessions: ChatSessionItem[];
  collegeName: string;
  embedMode?: boolean;
}) {
  const router = useRouter();
  const isGuest = !user;

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sessions, setSessions] = useState<ChatSessionItem[]>(initialSessions);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [loadingSession, setLoadingSession] = useState(false);
  const [error, setError] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [speakingId, setSpeakingId] = useState<string | null>(null);

  const [preferences, setPreferences] = useState<StudentPreferences>({
    department: user?.department ?? "",
    academicYear: user?.academicYear ?? "",
    commuteMode: user?.commuteMode ?? "",
    preferredLanguage: user?.preferredLanguage ?? "en",
  });
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [langMenuOpen, setLangMenuOpen] = useState(false);

  const [activeCitation, setActiveCitation] = useState<{
    source: SourceItem;
    num: number;
  } | null>(null);

  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const streamAbortRef = useRef<AbortController | null>(null);
  const loadSeqRef = useRef(0);

  useEffect(() => {
    return () => {
      streamAbortRef.current?.abort();
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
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

  const activeLangMeta = useMemo(
    () =>
      SUPPORTED_LANGUAGES.find((l) => l.value === preferences.preferredLanguage) ??
      SUPPORTED_LANGUAGES[0],
    [preferences.preferredLanguage]
  );

  function adjustTextareaHeight(el: HTMLTextAreaElement | null) {
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }

  async function refreshSessions() {
    if (isGuest) return;
    try {
      const res = await fetch("/api/sessions");
      if (res.ok) {
        const data = await res.json();
        setSessions(data.sessions ?? []);
      }
    } catch {
      // Non-critical sidebar refresh
    }
  }

  async function loadSession(sessionId: string) {
    if (isGuest) return;
    streamAbortRef.current?.abort();
    streamAbortRef.current = null;
    setStreaming(false);

    const requestSeq = ++loadSeqRef.current;
    setLoadingSession(true);
    setError("");
    setSidebarOpen(false);

    try {
      const res = await fetch(`/api/sessions/${sessionId}`);
      const data = await res.json();
      if (requestSeq !== loadSeqRef.current) return;
      if (!res.ok) {
        setError(data.error || "Failed to load conversation.");
        return;
      }
      setActiveSessionId(sessionId);
      const rawMsgs = (data.messages ?? []) as Array<{
        id: string;
        role: "user" | "assistant";
        content: string;
        sources?: SourceItem[];
      }>;
      setMessages(
        rawMsgs.map((m, idx) => ({
          id: m.id,
          dbMessageId: m.id,
          role: m.role,
          content: m.content,
          sources: m.sources,
          promptForReply:
            m.role === "assistant" && idx > 0 && rawMsgs[idx - 1]?.role === "user"
              ? rawMsgs[idx - 1].content
              : undefined,
        }))
      );
    } catch {
      if (requestSeq !== loadSeqRef.current) return;
      setError("Network error while loading conversation.");
    } finally {
      if (requestSeq === loadSeqRef.current) {
        setLoadingSession(false);
      }
    }
  }

  function startNewChat() {
    loadSeqRef.current++;
    streamAbortRef.current?.abort();
    streamAbortRef.current = null;
    setStreaming(false);
    setLoadingSession(false);
    setActiveSessionId(null);
    setMessages([]);
    setError("");
    setSidebarOpen(false);
    textareaRef.current?.focus();
  }

  async function deleteSession(sessionId: string) {
    if (isGuest) return;
    try {
      const res = await fetch(`/api/sessions/${sessionId}`, { method: "DELETE" });
      if (res.ok) {
        setSessions((prev) => prev.filter((s) => s.id !== sessionId));
        if (activeSessionId === sessionId) {
          startNewChat();
        }
      }
    } catch {
      setError("Failed to delete chat session.");
    }
  }

  async function handleLogout() {
    streamAbortRef.current?.abort();
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  async function copyMessage(id: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Clipboard blocked
    }
  }

  function toggleSpeakMessage(id: string, text: string) {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    if (speakingId === id) {
      window.speechSynthesis.cancel();
      setSpeakingId(null);
      return;
    }
    window.speechSynthesis.cancel();
    const cleaned = text.replace(/\[\d+\]/g, "").replace(/[#*_`>-]/g, " ");
    const utterance = new SpeechSynthesisUtterance(cleaned.slice(0, 1200));
    utterance.lang = activeLangMeta.speechLang;
    utterance.onend = () => setSpeakingId(null);
    utterance.onerror = () => setSpeakingId(null);
    setSpeakingId(id);
    window.speechSynthesis.speak(utterance);
  }

  async function submitFeedback(msg: ChatMessage, rating: 1 | -1) {
    setMessages((prev) =>
      prev.map((m) => (m.id === msg.id ? { ...m, feedback: rating } : m))
    );
    try {
      await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rating,
          messageId: msg.dbMessageId || undefined,
          sessionId: activeSessionId || undefined,
          queryText: msg.promptForReply || "",
        }),
      });
    } catch {
      // Non-blocking feedback
    }
  }

  async function handleQuickLanguageSwitch(lang: PreferredLanguage) {
    setLangMenuOpen(false);
    setPreferences((prev) => ({ ...prev, preferredLanguage: lang }));
    if (!isGuest) {
      try {
        await fetch("/api/profile", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ preferredLanguage: lang }),
        });
      } catch {
        // Non-blocking save
      }
    }
  }

  async function sendMessage(textToSend?: string, overrideCategory?: string) {
    const trimmed = (textToSend ?? input).trim();
    if (!trimmed || streaming) return;

    setError("");
    setInput("");
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }

    const userMsgId = `u-${Date.now()}`;
    const assistantMsgId = `a-${Date.now() + 1}`;
    const priorGuestHistory = isGuest
      ? messages
          .filter((m) => m.content.trim().length > 0)
          .slice(-6)
          .map((m) => ({ role: m.role, content: m.content }))
      : undefined;

    setMessages((prev) => [
      ...prev,
      { id: userMsgId, role: "user", content: trimmed },
      {
        id: assistantMsgId,
        role: "assistant",
        content: "",
        promptForReply: trimmed,
        sources: [],
      },
    ]);
    setStreaming(true);

    streamAbortRef.current?.abort();
    const controller = new AbortController();
    streamAbortRef.current = controller;

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          message: trimmed,
          sessionId: !isGuest ? activeSessionId || undefined : undefined,
          category: overrideCategory || undefined,
          language: preferences.preferredLanguage,
          guestHistory: priorGuestHistory,
        }),
      });

      if (!res.ok || !res.body) {
        let msg = "Failed to get response from Campus AI.";
        try {
          const errJson = await res.json();
          if (errJson.error) msg = errJson.error;
        } catch {
          // Ignore non-JSON error
        }
        setError(msg);
        setMessages((prev) => prev.filter((m) => m.id !== assistantMsgId));
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let sseBuffer = "";
      let resolvedSessionId = activeSessionId;

      const handleEvent = (rawLine: string) => {
        const line = rawLine.trim();
        if (!line.startsWith("data:")) return;
        const jsonStr = line.slice(5).trim();
        if (!jsonStr) return;

        try {
          const event = JSON.parse(jsonStr) as {
            type: string;
            sessionId?: string | null;
            messageId?: string | null;
            sources?: SourceItem[];
            confidence?: RetrievalConfidence;
            suggestedCard?: CampusCardType;
            followUps?: string[];
            cleanContent?: string;
            content?: string;
            message?: string;
          };

          if (event.type === "meta") {
            if (!isGuest && event.sessionId) {
              resolvedSessionId = event.sessionId;
              setActiveSessionId(event.sessionId);
            }
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId
                  ? {
                      ...m,
                      sources: event.sources ?? [],
                      confidence: event.confidence,
                      suggestedCard: event.suggestedCard ?? null,
                    }
                  : m
              )
            );
          } else if (event.type === "delta" && event.content) {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId ? { ...m, content: m.content + event.content } : m
              )
            );
          } else if (event.type === "done") {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId
                  ? {
                      ...m,
                      dbMessageId: event.messageId ?? m.dbMessageId,
                      content: event.cleanContent || m.content,
                      confidence: event.confidence ?? m.confidence,
                      suggestedCard: event.suggestedCard ?? m.suggestedCard,
                      followUps: event.followUps ?? [],
                    }
                  : m
              )
            );
          } else if (event.type === "error") {
            setError(event.message || "Error while generating response.");
          }
        } catch {
          // Ignore malformed chunk
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        sseBuffer += decoder.decode(value, { stream: true });
        const lines = sseBuffer.split("\n");
        sseBuffer = lines.pop() ?? "";
        for (const rawLine of lines) {
          handleEvent(rawLine);
        }
      }

      sseBuffer += decoder.decode();
      if (sseBuffer.trim()) {
        handleEvent(sseBuffer);
      }

      if (!isGuest && resolvedSessionId) {
        await refreshSessions();
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      setError("Connection interrupted. Please try again.");
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantMsgId && !m.content
            ? {
                ...m,
                content: "Connection was interrupted before a response could be completed.",
              }
            : m
        )
      );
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

  function buildMarkdownComponents(sources: SourceItem[] | undefined): Components {
    const onSelect = (src: SourceItem, num: number) => setActiveCitation({ source: src, num });
    return {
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
      p: ({ children }) => <p>{renderCitationsInChildren(children, sources, onSelect)}</p>,
      li: ({ children }) => <li>{renderCitationsInChildren(children, sources, onSelect)}</li>,
      td: ({ children }) => <td>{renderCitationsInChildren(children, sources, onSelect)}</td>,
    };
  }

  const initials = user ? getInitials(user.fullName) : "G";
  const hasProfileContext = Boolean(
    preferences.department || preferences.academicYear || preferences.commuteMode
  );

  return (
    <div className="flex h-[100dvh] w-full overflow-hidden bg-[#212121] text-[#ECECEC]">
      {/* Mobile Sidebar Overlay */}
      {!embedMode && sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/60 backdrop-blur-[1px] lg:hidden"
          onClick={() => {
            setSidebarOpen(false);
            menuButtonRef.current?.focus();
          }}
        />
      )}

      {/* Left Sidebar (Hidden in /embed widget mode) */}
      {!embedMode && (
        <aside
          aria-label="Conversation navigation"
          className={cn(
            "fixed inset-y-0 left-0 z-40 w-[260px] flex-col border-r border-white/[0.06] bg-[#171717] transition-transform duration-200 lg:static lg:flex lg:translate-x-0",
            sidebarOpen ? "flex translate-x-0" : "hidden lg:flex"
          )}
        >
          {/* Sidebar Header */}
          <div className="flex items-center justify-between gap-2 px-3 py-3">
            <button
              type="button"
              onClick={startNewChat}
              className="flex flex-1 items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium text-[#ECECEC] transition-colors duration-150 hover:bg-[#212121] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
            >
              <SquarePen className="size-4 shrink-0 text-[#FFFFFF]" aria-hidden="true" />
              <span>New chat</span>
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

          {/* Saved Conversations or Guest Notice */}
          <div className="flex-1 overflow-y-auto px-2 py-2">
            <p className="mb-1.5 px-2.5 text-xs font-medium text-[#8E8E8E]">Recent chats</p>
            {isGuest ? (
              <div className="mx-1 space-y-2.5 rounded-xl border border-white/10 bg-[#212121] p-3 text-xs text-[#B4B4B4]">
                <p className="font-medium text-[#ECECEC]">Guest Preview Mode</p>
                <p className="text-pretty leading-relaxed text-[#8E8E8E]">
                  Ask admissions, courses, hostel, or bus questions right away. Sign in to save chat
                  history and personalize by branch &amp; year.
                </p>
                <div className="flex gap-1.5 pt-1">
                  <Link
                    href="/login"
                    className="flex-1 rounded-lg bg-white px-2.5 py-1.5 text-center text-xs font-semibold text-[#111111] transition-colors hover:bg-[#E5E5E5]"
                  >
                    Sign in
                  </Link>
                  <Link
                    href="/signup"
                    className="flex-1 rounded-lg border border-white/15 bg-[#2A2A2A] px-2.5 py-1.5 text-center text-xs font-medium text-white transition-colors hover:bg-[#333333]"
                  >
                    Sign up
                  </Link>
                </div>
              </div>
            ) : sessions.length === 0 ? (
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

          {/* Footer: Owner-only Admin Link + User Profile / Guest CTA */}
          <div className="space-y-1.5 border-t border-white/10 p-2.5">
            {user?.role === "owner" && (
              <Link
                href="/admin"
                className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-[#ECECEC] transition-colors duration-150 hover:bg-[#212121] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
              >
                <ShieldCheck className="size-4 shrink-0 text-[#FFFFFF]" aria-hidden="true" />
                <span className="truncate">Owner Admin Dashboard</span>
              </Link>
            )}

            {user ? (
              <div className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 hover:bg-[#212121]">
                <button
                  type="button"
                  onClick={() => setProfileModalOpen(true)}
                  className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                  title="Edit campus profile preferences"
                >
                  <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[#2F2F2F] text-xs font-semibold text-[#FFFFFF]">
                    {initials}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium text-[#ECECEC]">{user.fullName}</p>
                    <p className="truncate text-xs text-[#8E8E8E]">
                      {preferences.department ||
                        (user.role === "owner" ? "Owner" : user.studentId || "Student")}
                    </p>
                  </div>
                </button>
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
            ) : (
              <Link
                href="/login"
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-white/10 bg-[#212121] px-3 py-2 text-xs font-medium text-[#ECECEC] transition-colors hover:bg-[#2F2F2F]"
              >
                <LogIn className="size-3.5" aria-hidden="true" />
                <span>Sign in as Student</span>
              </Link>
            )}
          </div>
        </aside>
      )}

      {/* Main Content */}
      <main className="flex min-w-0 flex-1 flex-col overflow-hidden bg-[#212121]">
        {/* Top Bar */}
        <header className="flex shrink-0 items-center justify-between gap-2 border-b border-white/[0.06] bg-[#212121] px-3 py-2.5 sm:px-5">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            {!embedMode && (
              <button
                ref={menuButtonRef}
                type="button"
                onClick={() => setSidebarOpen(true)}
                aria-label="Open navigation menu"
                className="shrink-0 rounded-lg p-2 text-[#FFFFFF] transition-colors duration-150 hover:bg-[#2F2F2F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 lg:hidden"
              >
                <Menu className="size-5" aria-hidden="true" />
              </button>
            )}

            <div className="min-w-0 flex-1">
              <h1 className="truncate text-sm font-semibold text-balance text-[#ECECEC] sm:text-base">
                {embedMode ? "JAIN FET Campus AI" : `${collegeName} — Student Helpdesk AI`}
              </h1>
            </div>
          </div>

          {/* Right controls: Language switcher + Personalize + Guest Sign-in */}
          <div className="flex shrink-0 items-center gap-1.5">
            {/* Custom Popover Language Switcher (zero <select> elements) */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setLangMenuOpen((v) => !v)}
                aria-label="Switch response language"
                aria-expanded={langMenuOpen}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#2A2A2A] px-2.5 py-1.5 text-xs font-medium text-[#ECECEC] transition-colors hover:bg-[#333333] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
              >
                <Globe className="size-3.5 text-[#B4B4B4]" aria-hidden="true" />
                <span>{activeLangMeta.short}</span>
              </button>

              {langMenuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-30"
                    onClick={() => setLangMenuOpen(false)}
                  />
                  <div className="absolute right-0 z-40 mt-1.5 w-44 rounded-xl border border-white/10 bg-[#1B1B1B] p-1 shadow-xl">
                    {SUPPORTED_LANGUAGES.map((lang) => (
                      <button
                        key={lang.value}
                        type="button"
                        onClick={() => void handleQuickLanguageSwitch(lang.value)}
                        className={cn(
                          "flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors",
                          preferences.preferredLanguage === lang.value
                            ? "bg-[#2F2F2F] font-medium text-white"
                            : "text-[#B4B4B4] hover:bg-[#262626] hover:text-white"
                        )}
                      >
                        <span>{lang.label}</span>
                        {preferences.preferredLanguage === lang.value && (
                          <Check className="size-3 text-white" aria-hidden="true" />
                        )}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>

            {!embedMode && (
              <button
                type="button"
                onClick={() => setProfileModalOpen(true)}
                aria-label="Personalize campus profile"
                title="Personalize by branch, year, and commute"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40",
                  hasProfileContext
                    ? "border-emerald-400/30 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/20"
                    : "border-white/10 bg-[#2A2A2A] text-[#ECECEC] hover:bg-[#333333]"
                )}
              >
                <SlidersHorizontal className="size-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">
                  {preferences.department ? preferences.department : "Personalize"}
                </span>
              </button>
            )}

            {isGuest && !embedMode && (
              <Link
                href="/login"
                className="inline-flex items-center gap-1.5 rounded-lg bg-white px-2.5 py-1.5 text-xs font-semibold text-[#111111] transition-colors hover:bg-[#E5E5E5]"
              >
                <span>Sign in</span>
              </Link>
            )}
          </div>
        </header>

        {/* Chat Thread */}
        <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-6">
          <div className="mx-auto max-w-3xl space-y-6">
            {loadingSession ? (
              <div role="status" aria-busy="true" className="flex flex-col gap-4 py-10">
                <div className="ml-auto h-11 w-2/3 animate-pulse rounded-3xl bg-[#2F2F2F]" />
                <div className="h-24 w-4/5 animate-pulse rounded-2xl bg-[#2A2A2A]" />
                <div className="flex items-center justify-center gap-2 pt-2 text-xs text-[#8E8E8E]">
                  <Loader2 className="size-4 animate-spin text-[#FFFFFF]" aria-hidden="true" />
                  <span>Loading conversation...</span>
                </div>
              </div>
            ) : messages.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-6 sm:py-14">
                <div className="mb-4 flex size-12 items-center justify-center rounded-full border border-white/10 bg-[#2F2F2F] text-[#FFFFFF]">
                  <GraduationCap className="size-6" aria-hidden="true" />
                </div>
                <h2 className="text-center text-2xl font-semibold text-balance text-[#ECECEC] sm:text-3xl">
                  What can I help with?
                </h2>
                <p className="mt-2 max-w-md text-center text-sm text-pretty text-[#B4B4B4]">
                  Ask anything about {collegeName} — verified handbook citations, Kanakapura bus
                  routes, fees, hostels, and Kannada/Hindi/Hinglish support.
                </p>

                <div className="mt-7 grid w-full gap-2.5 sm:grid-cols-2">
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
              messages.map((msg, msgIndex) => {
                const isLastMessage = msgIndex === messages.length - 1;
                return (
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
                                components={buildMarkdownComponents(msg.sources)}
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

                          {/* Low-Confidence Helpdesk Escalation Card */}
                          {msg.content &&
                            !streaming &&
                            msg.confidence === "low" &&
                            msg.promptForReply && (
                              <HelpdeskEscalationCard queryText={msg.promptForReply} />
                            )}

                          {/* Interactive Campus Card (Bus Routes / Fee Estimator / Calendar .ics) */}
                          {msg.content && msg.suggestedCard && (
                            <CampusCards cardType={msg.suggestedCard} />
                          )}

                          {/* Citations + Actions Bar */}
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
                                      <button
                                        key={`${src.id}-${idx}`}
                                        type="button"
                                        onClick={() =>
                                          setActiveCitation({ source: src, num: idx + 1 })
                                        }
                                        title={`Inspect source: ${src.title} (${src.source_label})`}
                                        className="rounded-full border border-white/10 bg-[#2A2A2A] px-2.5 py-0.5 text-left text-xs text-[#B4B4B4] transition-colors hover:border-white/30 hover:bg-[#333333] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                                      >
                                        [{idx + 1}] {CATEGORY_LABELS[src.category] || src.category}:{" "}
                                        {src.title}
                                      </button>
                                    ))}
                                  </>
                                )}
                              </div>

                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => void submitFeedback(msg, 1)}
                                  aria-label="Helpful response"
                                  title="Helpful"
                                  className={cn(
                                    "rounded-lg p-1.5 transition-colors hover:bg-[#2F2F2F]",
                                    msg.feedback === 1
                                      ? "text-emerald-400"
                                      : "text-[#8E8E8E] hover:text-white"
                                  )}
                                >
                                  <ThumbsUp className="size-3.5" aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void submitFeedback(msg, -1)}
                                  aria-label="Unhelpful response"
                                  title="Needs improvement"
                                  className={cn(
                                    "rounded-lg p-1.5 transition-colors hover:bg-[#2F2F2F]",
                                    msg.feedback === -1
                                      ? "text-red-400"
                                      : "text-[#8E8E8E] hover:text-white"
                                  )}
                                >
                                  <ThumbsDown className="size-3.5" aria-hidden="true" />
                                </button>

                                <button
                                  type="button"
                                  onClick={() => toggleSpeakMessage(msg.id, msg.content)}
                                  aria-label={speakingId === msg.id ? "Stop reading" : "Read aloud"}
                                  title={speakingId === msg.id ? "Stop reading" : "Read aloud"}
                                  className="rounded-lg p-1.5 text-[#8E8E8E] transition-colors hover:bg-[#2F2F2F] hover:text-white"
                                >
                                  {speakingId === msg.id ? (
                                    <VolumeX className="size-3.5 text-white" aria-hidden="true" />
                                  ) : (
                                    <Volume2 className="size-3.5" aria-hidden="true" />
                                  )}
                                </button>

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
                            </div>
                          )}

                          {/* Suggested Follow-up Chips on Latest Completed Reply */}
                          {isLastMessage &&
                            !streaming &&
                            msg.followUps &&
                            msg.followUps.length > 0 && (
                              <div className="mt-3.5 space-y-1.5 border-t border-white/[0.06] pt-3">
                                <p className="inline-flex items-center gap-1 text-[11px] font-medium text-[#8E8E8E]">
                                  <Sparkles className="size-3" aria-hidden="true" />
                                  <span>Related follow-ups</span>
                                </p>
                                <div className="flex flex-wrap gap-1.5">
                                  {msg.followUps.map((q) => (
                                    <button
                                      key={q}
                                      type="button"
                                      onClick={() => void sendMessage(q)}
                                      className="rounded-xl border border-white/10 bg-[#2A2A2A] px-3 py-1.5 text-left text-xs text-[#ECECEC] transition-colors hover:border-white/25 hover:bg-[#333333]"
                                    >
                                      {q}
                                    </button>
                                  ))}
                                </div>
                              </div>
                            )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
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

        {/* Composer */}
        <div className="shrink-0 bg-[#212121] px-4 pb-3 pt-1 sm:px-6 sm:pb-4">
          <form
            onSubmit={handleFormSubmit}
            className="mx-auto flex max-w-3xl items-end gap-1.5 rounded-3xl border border-white/10 bg-[#2F2F2F] px-3 py-2 focus-within:border-white/25"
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
              placeholder={
                preferences.preferredLanguage === "kn"
                  ? "Ask in ಕನ್ನಡ or English..."
                  : preferences.preferredLanguage === "hi"
                    ? "हिन्दी या English में पूछें..."
                    : "Message Campus AI..."
              }
              className="max-h-40 min-h-[40px] flex-1 resize-none bg-transparent px-2 py-2 text-sm leading-snug text-[#ECECEC] placeholder:text-[#8E8E8E] outline-none"
            />

            <VoiceInputButton
              language={preferences.preferredLanguage}
              disabled={streaming}
              onTranscript={(spoken) => {
                setInput((prev) => (prev ? `${prev} ${spoken}` : spoken));
                setTimeout(() => adjustTextareaHeight(textareaRef.current), 0);
              }}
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
            Grounded in official college records · Click any [1] badge to verify sources
          </p>
        </div>
      </main>

      {/* Slide-over Verified Source Drawer */}
      <CitationDrawer
        source={activeCitation?.source ?? null}
        citationNumber={activeCitation?.num ?? null}
        onClose={() => setActiveCitation(null)}
      />

      {/* Personalization Modal */}
      <ProfileModal
        open={profileModalOpen}
        initial={preferences}
        isGuest={isGuest}
        onClose={() => setProfileModalOpen(false)}
        onSaved={(next) => setPreferences(next)}
      />
    </div>
  );
}
