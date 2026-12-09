-- Enable trigram similarity for typo-tolerant college search
create extension if not exists pg_trgm;

-- 1. User profiles (students & single owner)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  full_name text not null default '',
  student_id text not null default '',
  role text not null default 'student' check (role in ('student', 'owner')),
  created_at timestamptz not null default now()
);

-- Security helper: check whether current authenticated user is the owner
create or replace function public.is_owner()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role = 'owner'
  );
$$;

-- Prevent non-privileged users from escalating their role on profile update
create or replace function public.prevent_role_escalation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.role is distinct from old.role and current_user not in ('postgres', 'supabase_admin') then
    raise exception 'Role modification is not permitted';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_prevent_role_escalation on public.profiles;
create trigger trg_prevent_role_escalation
  before update on public.profiles
  for each row
  execute function public.prevent_role_escalation();

-- Auto-create profile when a new Supabase Auth user signs up
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  assigned_role text := 'student';
begin
  if lower(coalesce(new.email, '')) = 'sreesaisharaan50@gmail.com' then
    assigned_role := 'owner';
  end if;

  insert into public.profiles (id, email, full_name, student_id, role)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    coalesce(new.raw_user_meta_data ->> 'student_id', ''),
    assigned_role
  )
  on conflict (id) do update
    set email = excluded.email,
        role = case
          when lower(excluded.email) = 'sreesaisharaan50@gmail.com' then 'owner'
          else public.profiles.role
        end;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function public.handle_new_user();

-- 2. College Knowledge Base documents
create table if not exists public.knowledge_documents (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  category text not null check (
    category in (
      'admissions',
      'courses',
      'departments',
      'faculty',
      'fees',
      'scholarships',
      'campus',
      'hostels',
      'placements',
      'notices'
    )
  ),
  content text not null,
  source_label text not null default 'Jain University FET Handbook',
  is_published boolean not null default true,
  fts tsvector generated always as (
    setweight(to_tsvector('english', coalesce(title, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(category, '')), 'B') ||
    setweight(to_tsvector('english', coalesce(content, '')), 'C')
  ) stored,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_knowledge_documents_fts
  on public.knowledge_documents using gin (fts);

create index if not exists idx_knowledge_documents_title_trgm
  on public.knowledge_documents using gin (title gin_trgm_ops);

create index if not exists idx_knowledge_documents_content_trgm
  on public.knowledge_documents using gin (content gin_trgm_ops);

create index if not exists idx_knowledge_documents_category
  on public.knowledge_documents (category, is_published);

-- Auto-update updated_at timestamp
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_knowledge_updated_at on public.knowledge_documents;
create trigger trg_knowledge_updated_at
  before update on public.knowledge_documents
  for each row
  execute function public.touch_updated_at();

-- 3. Student Chat Sessions & Messages
create table if not exists public.chat_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'New Chat',
  model text not null default 'openrouter/free',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_chat_sessions_user_updated
  on public.chat_sessions (user_id, updated_at desc);

drop trigger if exists trg_chat_sessions_updated_at on public.chat_sessions;
create trigger trg_chat_sessions_updated_at
  before update on public.chat_sessions
  for each row
  execute function public.touch_updated_at();

create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.chat_sessions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  sources jsonb not null default '[]'::jsonb,
  model text,
  created_at timestamptz not null default now()
);

create index if not exists idx_chat_messages_session_created
  on public.chat_messages (session_id, created_at asc);

-- 4. Row-Level Security (RLS)
alter table public.profiles enable row level security;
alter table public.knowledge_documents enable row level security;
alter table public.chat_sessions enable row level security;
alter table public.chat_messages enable row level security;

-- Profiles policies
create policy "Users can view own profile or owner views all"
  on public.profiles for select
  to authenticated
  using (auth.uid() = id or public.is_owner());

create policy "Users can update own profile"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Knowledge documents policies
create policy "Authenticated users read published docs or owner reads all"
  on public.knowledge_documents for select
  to authenticated
  using (is_published = true or public.is_owner());

create policy "Only owner can insert knowledge documents"
  on public.knowledge_documents for insert
  to authenticated
  with check (public.is_owner());

create policy "Only owner can update knowledge documents"
  on public.knowledge_documents for update
  to authenticated
  using (public.is_owner())
  with check (public.is_owner());

create policy "Only owner can delete knowledge documents"
  on public.knowledge_documents for delete
  to authenticated
  using (public.is_owner());

-- Chat sessions policies
create policy "Users view own chat sessions or owner views for analytics"
  on public.chat_sessions for select
  to authenticated
  using (auth.uid() = user_id or public.is_owner());

create policy "Users create own chat sessions"
  on public.chat_sessions for insert
  to authenticated
  with check (auth.uid() = user_id);

create policy "Users update own chat sessions"
  on public.chat_sessions for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users delete own chat sessions"
  on public.chat_sessions for delete
  to authenticated
  using (auth.uid() = user_id);

-- Chat messages policies
create policy "Users view own chat messages"
  on public.chat_messages for select
  to authenticated
  using (auth.uid() = user_id);

create policy "Users insert own chat messages"
  on public.chat_messages for insert
  to authenticated
  with check (auth.uid() = user_id);

create policy "Users delete own chat messages"
  on public.chat_messages for delete
  to authenticated
  using (auth.uid() = user_id);

-- 5. Full-Text + Trigram Search RPC for RAG
create or replace function public.search_college_knowledge(
  query_text text,
  filter_category text default null,
  match_count int default 5
)
returns table (
  id uuid,
  title text,
  category text,
  content text,
  source_label text,
  score double precision
)
language sql
stable
security invoker
set search_path = public
as $$
  with params as (
    select
      trim(coalesce(query_text, '')) as q,
      websearch_to_tsquery('english', trim(coalesce(query_text, ''))) as tsq
  ),
  scored as (
    select
      d.id,
      d.title,
      d.category,
      d.content,
      d.source_label,
      (
        case
          when p.q = '' then 0.1
          when p.tsq <> ''::tsquery and d.fts @@ p.tsq then ts_rank_cd(d.fts, p.tsq) * 2.0
          else 0.0
        end
        + greatest(similarity(d.title, p.q), similarity(d.content, p.q) * 0.6)
        + case when p.q <> '' and (d.title ilike '%' || p.q || '%' or d.category ilike '%' || p.q || '%') then 0.5 else 0.0 end
      )::double precision as score
    from public.knowledge_documents d
    cross join params p
    where d.is_published = true
      and (filter_category is null or filter_category = '' or d.category = filter_category)
  )
  select s.id, s.title, s.category, s.content, s.source_label, s.score
  from scored s
  where s.score > 0.04
  order by s.score desc
  limit greatest(1, least(match_count, 10));
$$;

-- 6. Owner-only aggregate stats RPC (keeps student message contents private)
create or replace function public.get_admin_stats()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_owner() then
    raise exception 'Forbidden: owner access required';
  end if;

  return jsonb_build_object(
    'total_students', (select count(*) from public.profiles where role = 'student'),
    'total_sessions', (select count(*) from public.chat_sessions),
    'total_messages', (select count(*) from public.chat_messages),
    'total_docs', (select count(*) from public.knowledge_documents),
    'published_docs', (select count(*) from public.knowledge_documents where is_published = true)
  );
end;
$$;

