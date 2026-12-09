# Jain University of Engineering, Kanakapura — College Info AI Chatbot

A secure, full-stack College Information AI Chatbot built with **Next.js (App Router, Tailwind CSS)**, **Supabase (PostgreSQL Full-Text Search RAG, Auth, RLS)**, and **OpenRouter Free Models (`openrouter/free`)**.

## Key Features

- **Strictly College Information**: Answers questions about admissions, B.Tech/M.Tech courses, departments, fees, scholarships, hostels, campus facilities, placements, and exam notices—citing verified Supabase records.
- **Student Authentication**: Students sign up and sign in via Supabase Auth (`HttpOnly` cookie sessions proxied through `/api/auth/*`) and keep private saved chat histories.
- **Owner-Only Admin Dashboard (`/admin`)**: Strictly restricted to the configured `OWNER_EMAIL` across Next.js Middleware, Server Components, API route guards (`403 Forbidden`), and PostgreSQL RLS policies. Allows managing college knowledge documents and viewing student/chat statistics.
- **Zero Frontend-Exposed API Keys**: No `NEXT_PUBLIC_*` secrets exist anywhere in the codebase. `OPENROUTER_API_KEY`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `OWNER_EMAIL` remain strictly on the backend.

## Setup

1. Copy `.env.example` to `.env.local` and fill in your Supabase credentials and `OPENROUTER_API_KEY` from [openrouter.ai/keys](https://openrouter.ai/keys):
   ```env
   SUPABASE_URL=https://your-project-ref.supabase.co
   SUPABASE_ANON_KEY=your-supabase-anon-key
   OPENROUTER_API_KEY=sk-or-v1-your-openrouter-api-key
   OPENROUTER_DEFAULT_MODEL=openrouter/free
   OWNER_EMAIL=owner@example.com
   APP_SITE_URL=http://localhost:3000
   COLLEGE_NAME=Jain University of Engineering, Kanakapura
   ```
2. Install dependencies & run:
   ```bash
   npm install
   npm run dev
   ```
3. Open `http://localhost:3000`.
