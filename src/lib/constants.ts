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

export const STARTER_PROMPTS = [
  {
    title: "B.Tech Courses",
    prompt: "What B.Tech and M.Tech programs are offered at Jain University of Engineering?",
    category: "courses",
  },
  {
    title: "Admissions & Eligibility",
    prompt: "What are the eligibility criteria and entrance exams for B.Tech admission?",
    category: "admissions",
  },
  {
    title: "Hostels & Transport",
    prompt: "Tell me about on-campus hostels, dining, and college bus facilities.",
    category: "hostels",
  },
  {
    title: "Placements & Recruiters",
    prompt: "Which companies visit for campus placements and what training is provided?",
    category: "placements",
  },
  {
    title: "Scholarships & Fees",
    prompt: "How do fee payments and merit scholarships work?",
    category: "scholarships",
  },
  {
    title: "Attendance & Exams",
    prompt: "What is the minimum attendance requirement and examination pattern?",
    category: "notices",
  },
];
