# Jain University of Engineering, Kanakapura — College Info AI Chatbot (RAGbot v2.0)

A secure, 100% free-tier full-stack College Information AI Chatbot built with **Next.js (App Router, Tailwind CSS)**, **Supabase (PostgreSQL Hybrid `pgvector` + Full-Text + Trigram RAG, Built-in `gte-small` Edge Embeddings, Auth, RLS, Persistent Rate Limiting)**, and **OpenRouter Free Models**.

## Key Features (v2.0)

- **Hybrid RAG Brain (`pgvector` + FTS + Trigram via RRF):** Combines free 384-dim `Supabase/gte-small` semantic vectors with PostgreSQL full-text search, trigram fuzzy matching, overlapping paragraph chunking (`knowledge_chunks`), and multi-turn query rewriting.
- **Guest Mode + Personalized Student Accounts:** Prospective students and parents can ask questions immediately on `/` with persistent per-IP rate limiting; logged-in students get private saved chat histories plus **Branch / Year / Commute / Language** profile personalization.
- **High-Trust Citation Drawer & Helpdesk Escalation:** Clicking any inline `[1]` badge or source chip opens a slide-over drawer displaying the exact retrieved excerpt, source label, last-updated date, and official link. Low-confidence queries automatically trigger a **JAIN FET Helpdesk Escalation Card** instead of guessing.
- **Multilingual (English, ಕನ್ನಡ, हिन्दी, Hinglish) + Browser Voice:** Switch languages in one click, dictate questions via browser Web Speech API (`en-IN`, `kn-IN`, `hi-IN`), and listen to responses via TTS.
- **Interactive Campus Cards:** Renders structured **Kanakapura Campus Bus Route Lookup**, **Indicative Fee & Scholarship Estimator**, and **Academic Calendar with `.ics` export** alongside grounded answers.
- **Self-Improving Owner Admin Dashboard (`/admin`):**
  - Strictly restricted to `OWNER_EMAIL` across Middleware, Server Components, API routes, and PostgreSQL RLS.
  - **PDF / TXT / MD Circular Ingestion:** Upload official notices (up to 5 MB), preview extracted text & chunk count, and auto-index with `pgvector` embeddings.
  - **Knowledge Gaps Queue:** Automatically captures low-confidence queries, thumbs-down ratings, and student escalations so admins can turn gaps into official knowledge docs in one click.
- **Omnichannel Reach:** Includes an embeddable floating portal widget (`<script src="https://ragbot-wheat.vercel.app/widget.js"></script>` → `/embed`) and an optional zero-cost **Telegram Bot Webhook** (`/api/integrations/telegram`).
- **Zero Frontend-Exposed API Keys:** No `NEXT_PUBLIC_*` secrets exist anywhere in the codebase.

## Setup

1. Copy `.env.example` to `.env.local` and configure your server-only secrets (`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `OPENROUTER_API_KEY`, `OWNER_EMAIL`).
2. Apply migrations in `supabase/migrations/` (`001` → `002` → `003_v2_upgrades.sql`) and deploy the free embedding function:
   ```bash
   supabase functions deploy embed --no-verify-jwt --project-ref <your-project-ref>
   ```
3. Run locally:
   ```bash
   npm install
   npm run dev
   ```
4. Embed on any JAIN FET website or student portal:
   ```html
   <script src="https://ragbot-wheat.vercel.app/widget.js" defer></script>
   ```
