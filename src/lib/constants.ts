export const KNOWLEDGE_CATEGORIES = [
  { value: "admissions", label: "Admissions" },
  { value: "courses", label: "Courses" },
  { value: "departments", label: "Departments" },
  { value: "faculty", label: "Faculty" },
  { value: "fees", label: "Fees" },
  { value: "scholarships", label: "Scholarships" },
  { value: "campus", label: "Campus & Library" },
  { value: "hostels", label: "Hostels & Dining" },
  { value: "placements", label: "Placements" },
  { value: "notices", label: "Notices & Exams" },
] as const;

export type KnowledgeCategory = (typeof KNOWLEDGE_CATEGORIES)[number]["value"];

export const CATEGORY_LABELS: Record<string, string> = Object.fromEntries(
  KNOWLEDGE_CATEGORIES.map((c) => [c.value, c.label])
);

export const STUDENT_DEPARTMENTS = [
  "CSE (Gen AI)",
  "CSE (Core)",
  "CSE (AI & ML)",
  "CSE (Cyber Security)",
  "CSE (Data Science)",
  "ECE",
  "Aerospace Engineering",
  "Mechanical Engineering",
  "Civil Engineering",
  "M.Tech",
  "Prospective / Undecided",
] as const;

export const ACADEMIC_YEARS = [
  "Prospective",
  "1st Year",
  "2nd Year",
  "3rd Year",
  "4th Year",
  "Postgraduate",
] as const;

export const COMMUTE_MODES = [
  { value: "prospective", label: "Prospective / Parent" },
  { value: "hosteller", label: "On-Campus Hosteller" },
  { value: "day_scholar_bus", label: "Day Scholar (College Bus)" },
  { value: "day_scholar_own", label: "Day Scholar (Own Transport)" },
] as const;

export type CommuteMode = "" | (typeof COMMUTE_MODES)[number]["value"];

export const SUPPORTED_LANGUAGES = [
  { value: "en", label: "English", short: "EN", speechLang: "en-IN" },
  { value: "kn", label: "ಕನ್ನಡ (Kannada)", short: "ಕನ್ನಡ", speechLang: "kn-IN" },
  { value: "hi", label: "हिन्दी (Hindi)", short: "हिन्दी", speechLang: "hi-IN" },
  { value: "hinglish", label: "Hinglish", short: "Hinglish", speechLang: "en-IN" },
] as const;

export type PreferredLanguage = (typeof SUPPORTED_LANGUAGES)[number]["value"];

export const HELPDESK_CONTACTS = {
  campusName: "Faculty of Engineering and Technology (FET), JAIN Global Campus",
  address: "45th km, NH-209, Jakkasandra Post, Kanakapura Road, Ramanagara District, Bengaluru - 562112",
  admissionsPhone: "+91 80 4343 1000",
  admissionsEmail: "admissions@jainuniversity.ac.in",
  studentHelpdeskEmail: "fet.helpdesk@jainuniversity.ac.in",
  websiteUrl: "https://set.jainuniversity.ac.in",
} as const;

export interface CampusBusRoute {
  routeNo: string;
  corridor: string;
  stops: string[];
  departureTime: string;
  campusArrival: string;
}

export const KANAKAPURA_BUS_ROUTES: CampusBusRoute[] = [
  {
    routeNo: "R-01",
    corridor: "Banashankari – Kanakapura Road",
    stops: ["Banashankari Bus Stand", "JP Nagar 6th Phase", "Konanakunte Cross", "Thalaghattapura", "Kaggalipura"],
    departureTime: "7:15 AM",
    campusArrival: "8:30 AM",
  },
  {
    routeNo: "R-02",
    corridor: "Jayanagar – BTM – Silk Board",
    stops: ["Jayanagar 4th Block", "BTM Water Tank", "Silk Board Junction", "Nice Road Entry", "Harohalli"],
    departureTime: "6:55 AM",
    campusArrival: "8:30 AM",
  },
  {
    routeNo: "R-03",
    corridor: "Electronic City – Bannerghatta",
    stops: ["Electronic City Phase 1", "Hosa Road", "Meenakshi Mall", "Bannerghatta Circle", "Jigani Cross"],
    departureTime: "7:00 AM",
    campusArrival: "8:30 AM",
  },
  {
    routeNo: "R-04",
    corridor: "Majestic – Vijaynagar – Kengeri",
    stops: ["Majestic", "Vijaynagar", "RR Nagar Arch", "Kengeri Satellite Town", "Bidadi Cross"],
    departureTime: "6:45 AM",
    campusArrival: "8:30 AM",
  },
  {
    routeNo: "R-05",
    corridor: "Indiranagar – Koramangala – HSR",
    stops: ["Indiranagar 100ft Rd", "Sony World Koramangala", "HSR BDA Complex", "Bommanahalli", "Nice Road"],
    departureTime: "6:45 AM",
    campusArrival: "8:30 AM",
  },
  {
    routeNo: "R-06",
    corridor: "Marathahalli – Bellandur – Sarjapur",
    stops: ["Marathahalli Bridge", "Bellandur Gate", "Iblur Junction", "HSR Sector 2", "Kanakapura Highway"],
    departureTime: "6:35 AM",
    campusArrival: "8:30 AM",
  },
];

export interface CampusCalendarEvent {
  id: string;
  title: string;
  dateIso: string; // YYYY-MM-DD
  displayDate: string;
  category: string;
  description: string;
}

export const CAMPUS_CALENDAR_EVENTS: CampusCalendarEvent[] = [
  {
    id: "jet-phase-1",
    title: "JAIN Entrance Test (JET) — B.Tech Phase 1",
    dateIso: "2027-04-12",
    displayDate: "April 2027 (Tentative)",
    category: "Admissions",
    description: "Online entrance examination for B.Tech aspirants at FET, JAIN Global Campus.",
  },
  {
    id: "even-sem-cie2",
    title: "Even Semester CIE-2 Internal Assessments",
    dateIso: "2027-03-18",
    displayDate: "Mid-March (Academic Cycle)",
    category: "Exams",
    description: "Continuous Internal Evaluation (CIE-2) for B.Tech / M.Tech courses.",
  },
  {
    id: "even-sem-see",
    title: "Semester End Examinations (SEE)",
    dateIso: "2027-05-15",
    displayDate: "May 2027 (Academic Cycle)",
    category: "Exams",
    description: "Minimum 85% attendance (75% with condonation) required for hall ticket eligibility.",
  },
  {
    id: "new-academic-orientation",
    title: "New Academic Year Orientation & Hostel Check-in",
    dateIso: "2027-08-04",
    displayDate: "Early August 2027",
    category: "Campus",
    description: "Freshers induction, hostel allotment confirmation, and Kanakapura bus pass issuance.",
  },
];

export const STARTER_PROMPTS = [
  {
    title: "B.Tech Courses",
    prompt: "What B.Tech and M.Tech programs are offered at Jain University of Engineering?",
    category: "courses",
  },
  {
    title: "Admissions & JET",
    prompt: "What are the eligibility criteria and entrance exams for B.Tech admission?",
    category: "admissions",
  },
  {
    title: "Hostels & Bus Routes",
    prompt: "Tell me about on-campus hostels, dining, and Kanakapura college bus facilities.",
    category: "hostels",
  },
  {
    title: "Placements & Recruiters",
    prompt: "Which companies visit for campus placements and what training is provided?",
    category: "placements",
  },
  {
    title: "Fees & Scholarships",
    prompt: "How do fee payments and merit scholarships work?",
    category: "scholarships",
  },
  {
    title: "Attendance & Exams",
    prompt: "What is the minimum attendance requirement and examination pattern?",
    category: "notices",
  },
];
