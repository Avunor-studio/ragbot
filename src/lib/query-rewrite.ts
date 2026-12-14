export type CampusCardType = "bus" | "fees" | "calendar" | null;

export interface RewriteResult {
  searchQuery: string;
  expandedQuery: string;
  detectedCategoryHint: string | null;
  suggestedCard: CampusCardType;
  isGreeting: boolean;
}

const GREETING_REGEX =
  /^(hi+|hello+|hey+|namaste|namaskara|good\s*(morning|afternoon|evening)|hola|yo|hii+|thanks?|thank\s*you)[!.\s?]*$/i;

const FOLLOWUP_PRONOUN_REGEX =
  /\b(it|its|that|this|they|them|those|these|what about|how about|and for|same for|more details?|tell me more|eligibility for|fees for|cost of|duration of)\b/i;

/**
 * Campus-specific synonym & multilingual (Kannada/Hindi/Hinglish) term map
 * to bridge informal student/parent queries to English handbook documents.
 */
const SYNONYM_EXPANSIONS: Array<{ pattern: RegExp; add: string; category?: string }> = [
  {
    pattern: /\b(hostel|dorm|stay|room|mess|food|dining|accommodation|pg|vasati|vasathi|oota|khana)\b/i,
    add: "hostel accommodation mess dining campus residential",
    category: "hostels",
  },
  {
    pattern: /\b(bus|buses|transport|shuttle|commute|route|pickup|kanakapura\s*bus|gaadi|bussu)\b/i,
    add: "transport college bus shuttle routes timings Kanakapura",
    category: "campus",
  },
  {
    pattern: /\b(fee|fees|tuition|cost|price|paisa|kitna|yestu|estu|shulka|payment|installment)\b/i,
    add: "fees tuition fee structure payment",
    category: "fees",
  },
  {
    pattern: /\b(scholarship|waiver|discount|merit|financial\s*aid|concession|vidyavritti)\b/i,
    add: "scholarship merit waiver eligibility financial aid",
    category: "scholarships",
  },
  {
    pattern: /\b(admission|apply|join|eligibility|jet|kcet|comedk|cutoff|rank|pravesha|dakhila)\b/i,
    add: "admissions eligibility JET KCET COMEDK application",
    category: "admissions",
  },
  {
    pattern: /\b(placement|job|package|ctc|salary|recruiter|company|companies|internship|tpo|hiring)\b/i,
    add: "placements recruiters package salary training career",
    category: "placements",
  },
  {
    pattern: /\b(exam|exams|attendance|cie|see|cgpa|sgpa|backlog|timetable|calendar|holiday|notice|circular|pariksha)\b/i,
    add: "examination attendance notices academic calendar pattern",
    category: "notices",
  },
  {
    pattern: /\b(btech|b\.tech|mtech|m\.tech|cse|ai|gen\s*ai|ece|mech|mechanical|aerospace|civil|course|courses|branch|branches|program|syllabus)\b/i,
    add: "B.Tech M.Tech courses programs departments engineering",
    category: "courses",
  },
  {
    pattern: /\b(library|lab|labs|wifi|sports|gym|canteen|cafeteria|campus|facility|facilities|auditorium)\b/i,
    add: "campus facilities library laboratories sports",
    category: "campus",
  },
  {
    pattern: /\b(faculty|professor|hod|dean|teacher|mentor|staff)\b/i,
    add: "faculty professors department head academic staff",
    category: "faculty",
  },
];

/**
 * Detects whether a student query would benefit from an interactive Campus Card.
 */
export function detectCampusCard(query: string): CampusCardType {
  if (/\b(bus|buses|shuttle|transport|route|pickup|timing|timings|silk\s*board|majestic|banashankari|electronic\s*city|jp\s*nagar|jayanagar|marathahalli|yelahanka)\b/i.test(query)) {
    return "bus";
  }
  if (/\b(fee|fees|tuition|scholarships?|estimator|estimate|cost|how\s*much|yestu|kitna)\b/i.test(query)) {
    return "fees";
  }
  if (/\b(calendar|important\s*dates?|deadline|exam\s*date|semester\s*start|jet\s*date|schedule|academic\s*year|timetable)\b/i.test(query)) {
    return "calendar";
  }
  return null;
}

/**
 * Rewrites multi-turn follow-up questions and expands campus/multilingual terms
 * with zero added LLM latency.
 */
export function rewriteCollegeQuery(
  rawMessage: string,
  recentHistory: Array<{ role: "user" | "assistant"; content: string }>,
  profileContext?: {
    department?: string;
    academicYear?: string;
    commuteMode?: string;
  }
): RewriteResult {
  const cleaned = rawMessage.trim().slice(0, 400);
  if (GREETING_REGEX.test(cleaned)) {
    return {
      searchQuery: cleaned,
      expandedQuery: cleaned,
      detectedCategoryHint: null,
      suggestedCard: null,
      isGreeting: true,
    };
  }

  let contextualQuery = cleaned;

  // Merge prior user turn context when the current message is a short follow-up
  const isLikelyFollowup =
    recentHistory.length > 0 &&
    (cleaned.length < 70 || FOLLOWUP_PRONOUN_REGEX.test(cleaned));

  if (isLikelyFollowup) {
    const previousUserTurns = recentHistory
      .filter((m) => m.role === "user")
      .slice(-2)
      .map((m) => m.content.trim())
      .filter((t) => t.length > 0 && !GREETING_REGEX.test(t));

    if (previousUserTurns.length > 0) {
      const priorContext = previousUserTurns[previousUserTurns.length - 1].slice(0, 140);
      contextualQuery = `${priorContext} ${cleaned}`.slice(0, 360);
    }
  }

  // Enrich with student's saved department/commute if the query says "my ..."
  if (profileContext && /\b(my|our|mera|nanna)\b/i.test(cleaned)) {
    const extra: string[] = [];
    if (profileContext.department && /\b(branch|course|dept|department|syllabus|exam|faculty|hod|fee|placement)\b/i.test(cleaned)) {
      extra.push(profileContext.department);
    }
    if (profileContext.commuteMode === "day_scholar_bus" && /\b(bus|transport|commute|route|timing)\b/i.test(cleaned)) {
      extra.push("college bus transport Kanakapura");
    }
    if (profileContext.commuteMode === "hosteller" && /\b(room|mess|hostel|food|curfew|outing)\b/i.test(cleaned)) {
      extra.push("hostel dining residential");
    }
    if (extra.length > 0) {
      contextualQuery = `${contextualQuery} ${extra.join(" ")}`.slice(0, 380);
    }
  }

  const addedTerms: string[] = [];
  let detectedCategoryHint: string | null = null;

  for (const rule of SYNONYM_EXPANSIONS) {
    if (rule.pattern.test(contextualQuery)) {
      addedTerms.push(rule.add);
      if (!detectedCategoryHint && rule.category) {
        detectedCategoryHint = rule.category;
      }
    }
  }

  const expandedQuery =
    addedTerms.length > 0
      ? `${contextualQuery} ${addedTerms.slice(0, 2).join(" ")}`.slice(0, 400)
      : contextualQuery;

  return {
    searchQuery: contextualQuery,
    expandedQuery,
    detectedCategoryHint,
    suggestedCard: detectCampusCard(contextualQuery),
    isGreeting: false,
  };
}
