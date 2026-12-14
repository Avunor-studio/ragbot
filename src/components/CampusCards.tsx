"use client";

import { useMemo, useState } from "react";
import { Bus, Calculator, Calendar, Download, Search } from "lucide-react";
import { cn } from "@/lib/cn";
import {
  CAMPUS_CALENDAR_EVENTS,
  type CampusCalendarEvent,
  KANAKAPURA_BUS_ROUTES,
} from "@/lib/constants";
import type { CampusCardType } from "@/lib/query-rewrite";

function escapeIcs(text: string): string {
  return text.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
}

export function buildIcsContent(event: CampusCalendarEvent): string {
  const ymd = event.dateIso.replace(/-/g, "");
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//JAIN FET RAGbot//Campus Calendar//EN",
    "BEGIN:VEVENT",
    `UID:${event.id}@ragbot-fet.jainuniversity.ac.in`,
    `DTSTART;VALUE=DATE:${ymd}`,
    `DTEND;VALUE=DATE:${ymd}`,
    `SUMMARY:${escapeIcs(event.title)}`,
    `DESCRIPTION:${escapeIcs(event.description)}`,
    "LOCATION:JAIN Global Campus, Kanakapura Road, Bengaluru",
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
}

function downloadEventIcs(event: CampusCalendarEvent) {
  const ics = buildIcsContent(event);
  const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${event.id}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function BusRouteCard() {
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return KANAKAPURA_BUS_ROUTES.slice(0, 4);
    return KANAKAPURA_BUS_ROUTES.filter(
      (r) =>
        r.routeNo.toLowerCase().includes(q) ||
        r.corridor.toLowerCase().includes(q) ||
        r.stops.some((s) => s.toLowerCase().includes(q))
    );
  }, [query]);

  return (
    <div className="mt-3 rounded-2xl border border-white/10 bg-[#1B1B1B] p-3.5 text-xs text-[#ECECEC]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2.5">
        <div className="flex items-center gap-2">
          <Bus className="size-4 text-white" aria-hidden="true" />
          <span className="font-semibold text-white">Kanakapura Campus Bus Lookup</span>
        </div>
        <span className="text-[11px] text-[#8E8E8E]">Arrival target: 8:30 AM</span>
      </div>

      <div className="relative mt-2.5">
        <Search
          className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[#8E8E8E]"
          aria-hidden="true"
        />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search pickup stop (e.g. Silk Board, Banashankari, Majestic)..."
          aria-label="Filter campus bus routes"
          className="w-full rounded-xl border border-white/10 bg-[#262626] py-1.5 pl-8 pr-3 text-xs text-[#ECECEC] placeholder:text-[#8E8E8E] outline-none focus:border-white/25"
        />
      </div>

      <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
        {filtered.length === 0 ? (
          <p className="col-span-2 py-2 text-center text-[#8E8E8E]">
            No route matched &ldquo;{query}&rdquo;. Contact Transport Desk for custom stops.
          </p>
        ) : (
          filtered.map((route) => (
            <div
              key={route.routeNo}
              className="rounded-xl border border-white/10 bg-[#242424] p-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="rounded bg-[#333333] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-white">
                  {route.routeNo}
                </span>
                <span className="text-[11px] text-[#B4B4B4]">Starts {route.departureTime}</span>
              </div>
              <p className="mt-1 font-medium text-[#ECECEC]">{route.corridor}</p>
              <p className="mt-1 text-[11px] text-[#8E8E8E]">{route.stops.join(" → ")}</p>
            </div>
          ))
        )}
      </div>
      <p className="mt-2 text-[11px] text-[#8E8E8E]">
        Indicative pickup windows — verify exact boarding point with the FET Transport Office.
      </p>
    </div>
  );
}

const FEE_PROGRAMS = [
  { id: "cse-spec", label: "B.Tech CSE (Gen AI / AI&ML)", tuitionLakhs: 3.25 },
  { id: "cse-core", label: "B.Tech CSE (Core)", tuitionLakhs: 2.85 },
  { id: "ece-aero", label: "B.Tech ECE / Aerospace", tuitionLakhs: 2.55 },
  { id: "mech-civil", label: "B.Tech Mech / Civil", tuitionLakhs: 2.15 },
] as const;

const SCHOLARSHIP_TIERS = [
  { id: "none", label: "Standard (0%)", pct: 0 },
  { id: "merit-25", label: "JET / Merit (25%)", pct: 25 },
  { id: "merit-50", label: "Top Rank (50%)", pct: 50 },
] as const;

function FeeEstimatorCard() {
  const [programId, setProgramId] = useState<string>(FEE_PROGRAMS[0].id);
  const [tierId, setTierId] = useState<string>(SCHOLARSHIP_TIERS[0].id);
  const [includeHostel, setIncludeHostel] = useState(true);

  const program = FEE_PROGRAMS.find((p) => p.id === programId) ?? FEE_PROGRAMS[0];
  const tier = SCHOLARSHIP_TIERS.find((t) => t.id === tierId) ?? SCHOLARSHIP_TIERS[0];

  const netTuition = program.tuitionLakhs * (1 - tier.pct / 100);
  const hostelEst = includeHostel ? 1.65 : 0;
  const totalEst = netTuition + hostelEst;

  return (
    <div className="mt-3 rounded-2xl border border-white/10 bg-[#1B1B1B] p-3.5 text-xs text-[#ECECEC]">
      <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2.5">
        <div className="flex items-center gap-2">
          <Calculator className="size-4 text-white" aria-hidden="true" />
          <span className="font-semibold text-white">Indicative Annual Fee & Scholarship Estimator</span>
        </div>
      </div>

      <div className="mt-2.5 space-y-2.5">
        <div>
          <p className="mb-1.5 text-[11px] text-[#8E8E8E]">Program Track</p>
          <div className="flex flex-wrap gap-1.5">
            {FEE_PROGRAMS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setProgramId(p.id)}
                className={cn(
                  "rounded-lg border px-2.5 py-1 text-[11px] transition-colors",
                  programId === p.id
                    ? "border-white/40 bg-white text-[#111111] font-medium"
                    : "border-white/10 bg-[#262626] text-[#B4B4B4] hover:text-white"
                )}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="mb-1.5 text-[11px] text-[#8E8E8E]">Merit / JET Scholarship</p>
            <div className="flex flex-wrap gap-1.5">
              {SCHOLARSHIP_TIERS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTierId(t.id)}
                  className={cn(
                    "rounded-lg border px-2.5 py-1 text-[11px] transition-colors",
                    tierId === t.id
                      ? "border-white/40 bg-white text-[#111111] font-medium"
                      : "border-white/10 bg-[#262626] text-[#B4B4B4] hover:text-white"
                  )}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIncludeHostel((v) => !v)}
            className={cn(
              "mt-4 rounded-lg border px-2.5 py-1 text-[11px] transition-colors",
              includeHostel
                ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
                : "border-white/10 bg-[#262626] text-[#8E8E8E]"
            )}
          >
            {includeHostel ? "✓ Hostel + Mess Included" : "+ Add Hostel & Mess"}
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2 rounded-xl border border-white/10 bg-[#242424] p-2.5">
          <div>
            <p className="text-[11px] text-[#8E8E8E]">Est. Tuition / yr</p>
            <p className="mt-0.5 text-sm font-semibold text-white">₹{netTuition.toFixed(2)}L</p>
          </div>
          <div>
            <p className="text-[11px] text-[#8E8E8E]">Hostel & Mess</p>
            <p className="mt-0.5 text-sm font-semibold text-white">
              {includeHostel ? `₹${hostelEst.toFixed(2)}L` : "—"}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-[#8E8E8E]">Estimated Total</p>
            <p className="mt-0.5 text-sm font-semibold text-emerald-300">₹{totalEst.toFixed(2)}L</p>
          </div>
        </div>
      </div>

      <p className="mt-2 text-[11px] text-[#8E8E8E]">
        Estimate only for planning — verify official batch-wise fee circulars with JAIN FET Admissions.
      </p>
    </div>
  );
}

function AcademicCalendarCard() {
  return (
    <div className="mt-3 rounded-2xl border border-white/10 bg-[#1B1B1B] p-3.5 text-xs text-[#ECECEC]">
      <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2.5">
        <div className="flex items-center gap-2">
          <Calendar className="size-4 text-white" aria-hidden="true" />
          <span className="font-semibold text-white">JAIN FET Key Academic Milestones</span>
        </div>
        <span className="text-[11px] text-[#8E8E8E]">Click to export .ics</span>
      </div>

      <div className="mt-2.5 space-y-2">
        {CAMPUS_CALENDAR_EVENTS.map((ev) => (
          <div
            key={ev.id}
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#242424] p-2.5"
          >
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="rounded bg-[#333333] px-1.5 py-0.5 text-[10px] font-medium text-[#ECECEC]">
                  {ev.category}
                </span>
                <span className="text-[11px] text-[#B4B4B4]">{ev.displayDate}</span>
              </div>
              <p className="mt-1 font-medium text-white">{ev.title}</p>
              <p className="mt-0.5 text-[11px] text-[#8E8E8E]">{ev.description}</p>
            </div>
            <button
              type="button"
              onClick={() => downloadEventIcs(ev)}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-white/15 bg-[#2F2F2F] px-2.5 py-1.5 text-[11px] font-medium text-white transition-colors hover:bg-[#3A3A3A]"
            >
              <Download className="size-3" aria-hidden="true" />
              <span>.ics</span>
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function CampusCards({ cardType }: { cardType: CampusCardType }) {
  if (!cardType) return null;
  if (cardType === "bus") return <BusRouteCard />;
  if (cardType === "fees") return <FeeEstimatorCard />;
  if (cardType === "calendar") return <AcademicCalendarCard />;
  return null;
}
