-- RAGbot v2.0 Upgrade Migration
-- 1. pgvector + chunked knowledge storage (knowledge_chunks) + source_url
-- 2. Hybrid RRF search RPC (pgvector cosine + FTS + trigram) for authenticated & public guest access
-- 3. Student profile personalization columns (department, academic_year, commute_mode, preferred_language)
-- 4. Message feedback & automated knowledge_gaps loop + updated get_admin_stats()
-- 5. Persistent Postgres sliding-window rate limiter RPC (survives serverless cold starts)

create extension if not exists vector;

-- 1. Extend knowledge_documents with optional official source URL
alter table public.knowledge_documents
  add column if not exists source_url text not null default '';

-- 2. Chunked knowledge storage with FTS + 384-dim pgvector embeddings (Supabase gte-small)
create table if not exists public.knowledge_chunks (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.knowledge_documents(id) on delete cascade,
  chunk_index int not null default 0,
  content text not null,
  fts tsvector generated always as (
    to_tsvector('english', coalesce(content, ''))
  ) stored,
  embedding vector(384),
  created_at timestamptz not null default now(),
  unique (document_id, chunk_index)
);

create index if not exists idx_knowledge_chunks_doc
  on public.knowledge_chunks (document_id, chunk_index);

create index if not exists idx_knowledge_chunks_fts
  on public.knowledge_chunks using gin (fts);

create index if not exists idx_knowledge_chunks_trgm
  on public.knowledge_chunks using gin (content gin_trgm_ops);

create index if not exists idx_knowledge_chunks_embedding_hnsw
  on public.knowledge_chunks using hnsw (embedding vector_cosine_ops);

alter table public.knowledge_chunks enable row level security;

drop policy if exists "Authenticated users read published chunks or owner reads all" on public.knowledge_chunks;
create policy "Authenticated users read published chunks or owner reads all"
  on public.knowledge_chunks for select
  to authenticated
  using (
    exists (
      select 1 from public.knowledge_documents d
      where d.id = document_id and (d.is_published = true or public.is_owner())
    )
  );

drop policy if exists "Only owner can insert knowledge chunks" on public.knowledge_chunks;
create policy "Only owner can insert knowledge chunks"
  on public.knowledge_chunks for insert
  to authenticated
  with check (public.is_owner());

drop policy if exists "Only owner can update knowledge chunks" on public.knowledge_chunks;
create policy "Only owner can update knowledge chunks"
  on public.knowledge_chunks for update
  to authenticated
  using (public.is_owner())
  with check (public.is_owner());

drop policy if exists "Only owner can delete knowledge chunks" on public.knowledge_chunks;
create policy "Only owner can delete knowledge chunks"
  on public.knowledge_chunks for delete
  to authenticated
  using (public.is_owner());

-- Backfill chunk 0 for any existing documents that do not yet have chunks
insert into public.knowledge_chunks (document_id, chunk_index, content)
select d.id, 0, d.content
from public.knowledge_documents d
where not exists (
  select 1 from public.knowledge_chunks c where c.document_id = d.id
);

-- 3. Student profile personalization columns
alter table public.profiles
  add column if not exists department text not null default '',
  add column if not exists academic_year text not null default '',
  add column if not exists commute_mode text not null default ''
    check (commute_mode in ('', 'hosteller', 'day_scholar_bus', 'day_scholar_own', 'prospective')),
  add column if not exists preferred_language text not null default 'en'
    check (preferred_language in ('en', 'kn', 'hi', 'hinglish'));

-- 4. Message feedback table
create table if not exists public.message_feedback (
  id uuid primary key default gen_random_uuid(),
  message_id uuid references public.chat_messages(id) on delete cascade,
  session_id uuid references public.chat_sessions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  rating smallint not null check (rating in (-1, 1)),
  comment text not null default '',
  query_text text not null default '',
  created_at timestamptz not null default now(),
  unique (message_id, user_id)
);

create index if not exists idx_message_feedback_created
  on public.message_feedback (created_at desc);

alter table public.message_feedback enable row level security;

drop policy if exists "Users manage own feedback and owner views all" on public.message_feedback;
create policy "Users manage own feedback and owner views all"
  on public.message_feedback for select
  to authenticated
  using (auth.uid() = user_id or public.is_owner());

drop policy if exists "Users insert own feedback" on public.message_feedback;
create policy "Users insert own feedback"
  on public.message_feedback for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users update own feedback" on public.message_feedback;
create policy "Users update own feedback"
  on public.message_feedback for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 5. Knowledge Gaps table (low-confidence queries & negative feedback)
create table if not exists public.knowledge_gaps (
  id uuid primary key default gen_random_uuid(),
  query_text text not null,
  normalized_query text not null,
  rewritten_query text not null default '',
  category_guess text not null default '',
  best_score double precision not null default 0,
  source_reason text not null default 'low_confidence'
    check (source_reason in ('low_confidence', 'thumbs_down', 'helpdesk_escalation')),
  hit_count int not null default 1,
  status text not null default 'open'
    check (status in ('open', 'resolved', 'dismissed')),
  resolved_doc_id uuid references public.knowledge_documents(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists idx_knowledge_gaps_open_norm
  on public.knowledge_gaps (normalized_query)
  where status = 'open';

create index if not exists idx_knowledge_gaps_status_updated
  on public.knowledge_gaps (status, updated_at desc);

drop trigger if exists trg_knowledge_gaps_updated_at on public.knowledge_gaps;
create trigger trg_knowledge_gaps_updated_at
  before update on public.knowledge_gaps
  for each row
  execute function public.touch_updated_at();

alter table public.knowledge_gaps enable row level security;

drop policy if exists "Only owner reads knowledge gaps" on public.knowledge_gaps;
create policy "Only owner reads knowledge gaps"
  on public.knowledge_gaps for select
  to authenticated
  using (public.is_owner());

drop policy if exists "Only owner updates knowledge gaps" on public.knowledge_gaps;
create policy "Only owner updates knowledge gaps"
  on public.knowledge_gaps for update
  to authenticated
  using (public.is_owner())
  with check (public.is_owner());

drop policy if exists "Only owner deletes knowledge gaps" on public.knowledge_gaps;
create policy "Only owner deletes knowledge gaps"
  on public.knowledge_gaps for delete
  to authenticated
  using (public.is_owner());

-- Safe RPC to log or increment an open knowledge gap (works for guests & students without exposing gap rows)
create or replace function public.log_knowledge_gap(
  p_query_text text,
  p_rewritten_query text default '',
  p_category_guess text default '',
  p_best_score double precision default 0,
  p_source_reason text default 'low_confidence'
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_clean text := left(trim(coalesce(p_query_text, '')), 400);
  v_norm text := lower(regexp_replace(left(trim(coalesce(p_query_text, '')), 200), '\s+', ' ', 'g'));
  v_reason text := case
    when p_source_reason in ('low_confidence', 'thumbs_down', 'helpdesk_escalation') then p_source_reason
    else 'low_confidence'
  end;
begin
  if length(v_norm) < 4 then
    return;
  end if;

  insert into public.knowledge_gaps (
    query_text,
    normalized_query,
    rewritten_query,
    category_guess,
    best_score,
    source_reason
  )
  values (
    v_clean,
    v_norm,
    left(trim(coalesce(p_rewritten_query, '')), 400),
    left(trim(coalesce(p_category_guess, '')), 60),
    coalesce(p_best_score, 0),
    v_reason
  )
  on conflict (normalized_query) where status = 'open'
  do update set
    hit_count = public.knowledge_gaps.hit_count + 1,
    best_score = least(public.knowledge_gaps.best_score, excluded.best_score),
    source_reason = case
      when excluded.source_reason = 'thumbs_down' then 'thumbs_down'
      when excluded.source_reason = 'helpdesk_escalation' then 'helpdesk_escalation'
      else public.knowledge_gaps.source_reason
    end,
    updated_at = now();
end;
$$;

revoke all on function public.log_knowledge_gap(text, text, text, double precision, text) from public;
grant execute on function public.log_knowledge_gap(text, text, text, double precision, text) to anon, authenticated;

-- 6. Hybrid RRF Search RPC (pgvector cosine + FTS + Trigram) over published knowledge chunks
create or replace function public.search_college_knowledge_v2(
  query_text text,
  query_embedding vector(384) default null,
  filter_category text default null,
  match_count int default 5
)
returns table (
  id uuid,
  document_id uuid,
  chunk_index int,
  title text,
  category text,
  content text,
  source_label text,
  source_url text,
  updated_at timestamptz,
  score double precision,
  lexical_score double precision,
  vector_score double precision
)
language sql
stable
security definer
set search_path = public, extensions
as $$
  with params as (
    select
      left(trim(coalesce(query_text, '')), 400) as q,
      replace(
        replace(
          replace(left(trim(coalesce(query_text, '')), 400), '\', '\\'),
          '%', '\%'
        ),
        '_', '\_'
      ) as q_like,
      websearch_to_tsquery('english', left(trim(coalesce(query_text, '')), 400)) as tsq
  ),
  candidates as (
    select
      c.id,
      d.id as document_id,
      c.chunk_index,
      d.title,
      d.category,
      c.content,
      d.source_label,
      d.source_url,
      d.updated_at,
      (
        case
          when p.q = '' then 0.0
          when p.tsq <> ''::tsquery and (c.fts @@ p.tsq or d.fts @@ p.tsq)
            then greatest(ts_rank_cd(c.fts, p.tsq), ts_rank_cd(d.fts, p.tsq)) * 2.2
          else 0.0
        end
        + greatest(
            similarity(d.title, p.q) * 1.1,
            similarity(c.content, p.q) * 0.7
          )
        + case
            when p.q <> '' and (
              d.title ilike '%' || p.q_like || '%' escape '\'
              or d.category ilike '%' || p.q_like || '%' escape '\'
            ) then 0.45
            else 0.0
          end
      )::double precision as lex_score,
      case
        when query_embedding is not null and c.embedding is not null
          then greatest(0.0, 1.0 - (c.embedding <=> query_embedding))::double precision
        else 0.0::double precision
      end as vec_score
    from public.knowledge_chunks c
    join public.knowledge_documents d on d.id = c.document_id
    cross join params p
    where d.is_published = true
      and (filter_category is null or filter_category = '' or d.category = filter_category)
  ),
  ranked as (
    select
      *,
      row_number() over (order by lex_score desc) as lex_rank,
      row_number() over (order by vec_score desc) as vec_rank
    from candidates
    where lex_score > 0.03 or vec_score > 0.45
  ),
  fused as (
    select
      id,
      document_id,
      chunk_index,
      title,
      category,
      content,
      source_label,
      source_url,
      updated_at,
      lex_score as lexical_score,
      vec_score as vector_score,
      (
        case when query_embedding is not null and vec_score > 0.45
          then (0.55 * vec_score) + (0.45 * least(lex_score, 1.5) / 1.5) + (1.0 / (60.0 + lex_rank)) + (1.0 / (60.0 + vec_rank))
          else lex_score
        end
      )::double precision as score
    from ranked
  )
  select
    id,
    document_id,
    chunk_index,
    title,
    category,
    content,
    source_label,
    source_url,
    updated_at,
    score,
    lexical_score,
    vector_score
  from fused
  order by score desc
  limit greatest(1, least(match_count, 10));
$$;

revoke all on function public.search_college_knowledge_v2(text, vector, text, int) from public;
grant execute on function public.search_college_knowledge_v2(text, vector, text, int) to anon, authenticated;

-- 7. Persistent Serverless-Safe Rate Limiter Table & Atomic RPC
create table if not exists public.rate_limit_buckets (
  bucket_key text primary key,
  window_start timestamptz not null default now(),
  request_count int not null default 1
);

alter table public.rate_limit_buckets enable row level security;
-- No direct table policies: accessible ONLY via SECURITY DEFINER RPC below.

create or replace function public.check_rate_limit(
  p_bucket_key text,
  p_max_requests int,
  p_window_seconds int
)
returns table (
  allowed boolean,
  remaining int,
  retry_after_seconds int
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now timestamptz := now();
  v_key text := left(trim(coalesce(p_bucket_key, 'unknown')), 160);
  v_window interval := make_interval(secs => greatest(1, least(p_window_seconds, 86400)));
  v_max int := greatest(1, least(p_max_requests, 10000));
  v_row public.rate_limit_buckets%rowtype;
  v_retry int;
begin
  -- Opportunistic cleanup of stale buckets (~2% of calls)
  if random() < 0.02 then
    delete from public.rate_limit_buckets
    where window_start < v_now - interval '1 day';
  end if;

  insert into public.rate_limit_buckets (bucket_key, window_start, request_count)
  values (v_key, v_now, 1)
  on conflict (bucket_key) do update set
    request_count = case
      when public.rate_limit_buckets.window_start + v_window <= v_now then 1
      else public.rate_limit_buckets.request_count + 1
    end,
    window_start = case
      when public.rate_limit_buckets.window_start + v_window <= v_now then v_now
      else public.rate_limit_buckets.window_start
    end
  returning * into v_row;

  if v_row.request_count > v_max then
    v_retry := greatest(
      1,
      ceil(extract(epoch from ((v_row.window_start + v_window) - v_now)))::int
    );
    return query select false, 0, v_retry;
  else
    return query select true, greatest(0, v_max - v_row.request_count), 0;
  end if;
end;
$$;

revoke all on function public.check_rate_limit(text, int, int) from public;
grant execute on function public.check_rate_limit(text, int, int) to anon, authenticated;

-- 8. Upgrade get_admin_stats() with feedback & knowledge gap metrics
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
    'published_docs', (select count(*) from public.knowledge_documents where is_published = true),
    'total_chunks', (select count(*) from public.knowledge_chunks),
    'open_gaps', (select count(*) from public.knowledge_gaps where status = 'open'),
    'helpful_votes', (select count(*) from public.message_feedback where rating = 1),
    'unhelpful_votes', (select count(*) from public.message_feedback where rating = -1)
  );
end;
$$;
