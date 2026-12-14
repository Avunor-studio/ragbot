"use client";

import { useEffect, useState } from "react";
import { Check, Loader2, SlidersHorizontal, X } from "lucide-react";
import { cn } from "@/lib/cn";
import {
  ACADEMIC_YEARS,
  COMMUTE_MODES,
  type CommuteMode,
  type PreferredLanguage,
  STUDENT_DEPARTMENTS,
  SUPPORTED_LANGUAGES,
} from "@/lib/constants";

export interface StudentPreferences {
  department: string;
  academicYear: string;
  commuteMode: CommuteMode;
  preferredLanguage: PreferredLanguage;
}

export default function ProfileModal({
  open,
  initial,
  isGuest,
  onClose,
  onSaved,
}: {
  open: boolean;
  initial: StudentPreferences;
  isGuest: boolean;
  onClose: () => void;
  onSaved: (next: StudentPreferences) => void;
}) {
  const [department, setDepartment] = useState(initial.department);
  const [academicYear, setAcademicYear] = useState(initial.academicYear);
  const [commuteMode, setCommuteMode] = useState<CommuteMode>(initial.commuteMode);
  const [preferredLanguage, setPreferredLanguage] = useState<PreferredLanguage>(
    initial.preferredLanguage
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (open) {
      setDepartment(initial.department);
      setAcademicYear(initial.academicYear);
      setCommuteMode(initial.commuteMode);
      setPreferredLanguage(initial.preferredLanguage);
      setError("");
    }
  }, [open, initial]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  async function handleSave() {
    const next: StudentPreferences = {
      department,
      academicYear,
      commuteMode,
      preferredLanguage,
    };

    if (isGuest) {
      onSaved(next);
      onClose();
      return;
    }

    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(next),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to save preferences.");
        return;
      }
      onSaved(next);
      onClose();
    } catch {
      setError("Network error while saving preferences.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-[1px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Personalize campus assistant"
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-white/10 bg-[#1B1B1B] p-5 text-[#ECECEC] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex size-8 items-center justify-center rounded-lg bg-[#2F2F2F] text-white">
              <SlidersHorizontal className="size-4" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white">Personalize Campus AI</h2>
              <p className="text-xs text-[#8E8E8E]">
                Tailor answers to your branch, year, commute, and preferred language.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close personalization modal"
            className="rounded-lg p-1.5 text-[#B4B4B4] hover:bg-[#2F2F2F] hover:text-white"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-4 max-h-[65vh] space-y-4 overflow-y-auto pr-1">
          {/* Preferred Language */}
          <div>
            <p className="mb-2 text-xs font-medium text-[#B4B4B4]">Response Language</p>
            <div className="flex flex-wrap gap-1.5">
              {SUPPORTED_LANGUAGES.map((lang) => (
                <button
                  key={lang.value}
                  type="button"
                  onClick={() => setPreferredLanguage(lang.value)}
                  className={cn(
                    "rounded-lg border px-3 py-1.5 text-xs transition-colors",
                    preferredLanguage === lang.value
                      ? "border-white/50 bg-white font-medium text-[#111111]"
                      : "border-white/10 bg-[#262626] text-[#B4B4B4] hover:text-white"
                  )}
                >
                  {lang.label}
                </button>
              ))}
            </div>
          </div>

          {/* Branch / Department */}
          <div>
            <p className="mb-2 text-xs font-medium text-[#B4B4B4]">Branch / Department</p>
            <div className="flex flex-wrap gap-1.5">
              {STUDENT_DEPARTMENTS.map((dept) => (
                <button
                  key={dept}
                  type="button"
                  onClick={() => setDepartment(department === dept ? "" : dept)}
                  className={cn(
                    "rounded-lg border px-2.5 py-1 text-xs transition-colors",
                    department === dept
                      ? "border-white/50 bg-white font-medium text-[#111111]"
                      : "border-white/10 bg-[#262626] text-[#B4B4B4] hover:text-white"
                  )}
                >
                  {dept}
                </button>
              ))}
            </div>
          </div>

          {/* Academic Year */}
          <div>
            <p className="mb-2 text-xs font-medium text-[#B4B4B4]">Academic Year</p>
            <div className="flex flex-wrap gap-1.5">
              {ACADEMIC_YEARS.map((yr) => (
                <button
                  key={yr}
                  type="button"
                  onClick={() => setAcademicYear(academicYear === yr ? "" : yr)}
                  className={cn(
                    "rounded-lg border px-2.5 py-1 text-xs transition-colors",
                    academicYear === yr
                      ? "border-white/50 bg-white font-medium text-[#111111]"
                      : "border-white/10 bg-[#262626] text-[#B4B4B4] hover:text-white"
                  )}
                >
                  {yr}
                </button>
              ))}
            </div>
          </div>

          {/* Commute / Residence */}
          <div>
            <p className="mb-2 text-xs font-medium text-[#B4B4B4]">Campus Status</p>
            <div className="flex flex-wrap gap-1.5">
              {COMMUTE_MODES.map((m) => (
                <button
                  key={m.value}
                  type="button"
                  onClick={() => setCommuteMode(commuteMode === m.value ? "" : m.value)}
                  className={cn(
                    "rounded-lg border px-2.5 py-1 text-xs transition-colors",
                    commuteMode === m.value
                      ? "border-white/50 bg-white font-medium text-[#111111]"
                      : "border-white/10 bg-[#262626] text-[#B4B4B4] hover:text-white"
                  )}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {error && (
            <p className="rounded-lg border border-red-500/30 bg-red-950/50 px-3 py-2 text-xs text-red-200">
              {error}
            </p>
          )}
        </div>

        <div className="mt-4 flex items-center justify-between gap-3 border-t border-white/10 pt-3.5">
          <p className="text-[11px] text-[#8E8E8E]">
            {isGuest
              ? "Applied for this session · Sign in to save permanently."
              : "Saved securely to your JAIN student profile."}
          </p>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-semibold text-[#111111] transition-colors hover:bg-[#E5E5E5] disabled:opacity-50"
          >
            {saving ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Check className="size-3.5" aria-hidden="true" />
            )}
            <span>Save Preferences</span>
          </button>
        </div>
      </div>
    </div>
  );
}
