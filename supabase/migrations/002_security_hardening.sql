-- Security hardening migration:
-- 1. Pin immutable search_path on touch_updated_at()
-- 2. Escape LIKE wildcards & bound query length in search_college_knowledge()
-- 3. Restrict RPC EXECUTE grants to authenticated users only

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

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
        + case
            when p.q <> '' and (
              d.title ilike '%' || p.q_like || '%' escape '\'
              or d.category ilike '%' || p.q_like || '%' escape '\'
            ) then 0.5
            else 0.0
          end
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

revoke all on function public.get_admin_stats() from public, anon;
grant execute on function public.get_admin_stats() to authenticated;

revoke all on function public.is_owner() from public, anon;
grant execute on function public.is_owner() to authenticated;

revoke all on function public.search_college_knowledge(text, text, int) from public, anon;
grant execute on function public.search_college_knowledge(text, text, int) to authenticated;
