"use client";

import { useState } from "react";
import { AlertTriangle, CheckCircle2, Mail, Phone, Send } from "lucide-react";
import { HELPDESK_CONTACTS } from "@/lib/constants";

export default function HelpdeskEscalationCard({
  queryText,
}: {
  queryText: string;
}) {
  const [notified, setNotified] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function handleEscalate() {
    if (notified || submitting || !queryText.trim()) return;
    setSubmitting(true);
    try {
      await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "escalate",
          queryText,
          comment: "Student escalated low-confidence answer to admin knowledge queue",
        }),
      });
      setNotified(true);
    } catch {
      // Ignore network errors silently
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mt-3 rounded-2xl border border-amber-500/25 bg-amber-950/20 p-3.5 text-xs text-[#ECECEC]">
      <div className="flex items-start gap-2.5">
        <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-400" aria-hidden="true" />
        <div className="min-w-0 flex-1 space-y-2">
          <div>
            <p className="font-medium text-amber-200">
              Limited verified record match — confirm with JAIN FET Helpdesk
            </p>
            <p className="mt-0.5 text-[#B4B4B4]">
              To prevent inaccuracies on official fees, dates, or policies, please double-check with the campus office.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            <a
              href={`tel:${HELPDESK_CONTACTS.admissionsPhone.replace(/\s+/g, "")}`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#2A2A2A] px-2.5 py-1.5 text-xs text-[#ECECEC] transition-colors hover:bg-[#333333]"
            >
              <Phone className="size-3.5 text-amber-300" aria-hidden="true" />
              <span>{HELPDESK_CONTACTS.admissionsPhone}</span>
            </a>

            <a
              href={`mailto:${HELPDESK_CONTACTS.studentHelpdeskEmail}?subject=${encodeURIComponent(
                `Student Query: ${queryText.slice(0, 80)}`
              )}`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#2A2A2A] px-2.5 py-1.5 text-xs text-[#ECECEC] transition-colors hover:bg-[#333333]"
            >
              <Mail className="size-3.5 text-amber-300" aria-hidden="true" />
              <span>{HELPDESK_CONTACTS.studentHelpdeskEmail}</span>
            </a>

            <button
              type="button"
              disabled={notified || submitting}
              onClick={() => void handleEscalate()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/30 bg-amber-500/15 px-2.5 py-1.5 text-xs font-medium text-amber-100 transition-colors hover:bg-amber-500/25 disabled:cursor-default disabled:opacity-80"
            >
              {notified ? (
                <>
                  <CheckCircle2 className="size-3.5 text-emerald-400" aria-hidden="true" />
                  <span>Flagged for Admin Review</span>
                </>
              ) : (
                <>
                  <Send className="size-3.5" aria-hidden="true" />
                  <span>{submitting ? "Sending..." : "Request Official Doc"}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
