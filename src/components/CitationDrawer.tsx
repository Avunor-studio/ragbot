"use client";

import { useEffect } from "react";
import { BookOpen, Calendar, ExternalLink, ShieldCheck, X } from "lucide-react";
import { CATEGORY_LABELS } from "@/lib/constants";

export interface SourceItem {
  id: string;
  document_id?: string;
  title: string;
  category: string;
  source_label: string;
  source_url?: string;
  updated_at?: string | null;
  excerpt?: string;
  score?: number;
}

function isSafeHttpUrl(url: string | undefined): url is string {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export default function CitationDrawer({
  source,
  citationNumber,
  onClose,
}: {
  source: SourceItem | null;
  citationNumber: number | null;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!source) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [source, onClose]);

  if (!source) return null;

  const formattedDate = source.updated_at
    ? new Date(source.updated_at).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-[1px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Verified source citation"
    >
      <div
        className="flex h-full w-full max-w-md flex-col border-l border-white/10 bg-[#171717] text-[#ECECEC] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-white/10 px-5 py-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              {citationNumber !== null && (
                <span className="inline-flex items-center rounded-md bg-[#2F2F2F] px-2 py-0.5 text-xs font-semibold text-white">
                  [{citationNumber}]
                </span>
              )}
              <span className="rounded-full border border-white/10 bg-[#212121] px-2.5 py-0.5 text-xs text-[#B4B4B4]">
                {CATEGORY_LABELS[source.category] || source.category}
              </span>
              <span className="inline-flex items-center gap-1 text-xs text-emerald-400">
                <ShieldCheck className="size-3.5" aria-hidden="true" />
                Verified Record
              </span>
            </div>
            <h2 className="mt-2 text-base font-semibold text-white">{source.title}</h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close source drawer"
            className="shrink-0 rounded-lg p-1.5 text-[#B4B4B4] transition-colors hover:bg-[#2F2F2F] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <div className="flex flex-wrap items-center gap-3 text-xs text-[#8E8E8E]">
            <span className="inline-flex items-center gap-1.5">
              <BookOpen className="size-3.5 text-[#B4B4B4]" aria-hidden="true" />
              {source.source_label}
            </span>
            {formattedDate && (
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="size-3.5 text-[#B4B4B4]" aria-hidden="true" />
                Updated {formattedDate}
              </span>
            )}
          </div>

          <div className="rounded-xl border border-white/10 bg-[#212121] p-4">
            <p className="mb-2 text-[11px] font-medium uppercase tracking-wider text-[#8E8E8E]">
              Retrieved Excerpt
            </p>
            <p className="whitespace-pre-wrap text-sm leading-relaxed text-[#ECECEC]">
              {source.excerpt || "Excerpt preview unavailable for legacy saved messages."}
            </p>
          </div>

          {isSafeHttpUrl(source.source_url) && (
            <a
              href={source.source_url}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-[#2A2A2A] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-[#333333]"
            >
              <span>Open Official Source</span>
              <ExternalLink className="size-3.5" aria-hidden="true" />
            </a>
          )}
        </div>

        <div className="border-t border-white/10 px-5 py-3 text-xs text-[#8E8E8E]">
          Answers are strictly grounded in JAIN University FET official handbook records and notices.
        </div>
      </div>
    </div>
  );
}
