create or replace function public.match_ai_knowledge(
  query_text text,
  query_embedding extensions.vector(1024),
  match_count integer default 8,
  filter_category text default null
)
returns table (
  id uuid, slug text, title text, content text, category text, source_type text,
  source_path text, source_url text, metadata jsonb, similarity double precision, text_rank real
)
language sql stable security invoker
set search_path = public, extensions, pg_catalog
as $$
  with tokens as (
    select distinct token
    from regexp_split_to_table(lower(coalesce(query_text, '')), '[^[:alnum:]]+') as token
    where length(token) >= 3
      and token not in (
        'wat','hoe','waar','deze','dit','voor','van','met','een','het','dan',
        'ook','als','kan','kun','mijn','jouw','zijn','haar','hun','over',
        'naar','door','alle','alles','geef','graag','wil','wilt','heeft',
        'hebben','wordt','worden','uit','bij','niet','wel','meer','veel',
        'grutto','vraag','vragen'
      )
  ),
  q as (
    select
      websearch_to_tsquery('simple'::regconfig, coalesce(query_text, '')) as exact_q,
      (select to_tsquery('simple'::regconfig, string_agg(token || ':*', ' | ')) from tokens) as broad_q
  )
  select
    d.id,d.slug,d.title,d.content,d.category,d.source_type,d.source_path,d.source_url,d.metadata,
    case when d.embedding is not null and query_embedding is not null
      then greatest(0::double precision,1::double precision-(d.embedding <=> query_embedding))
      else 0::double precision end as similarity,
    greatest(
      ts_rank_cd(d.search_vector,q.exact_q),
      0.65 * coalesce(ts_rank_cd(d.search_vector,q.broad_q),0)
    )::real as text_rank
  from public.ai_knowledge_documents d
  cross join q
  where d.is_active
    and (filter_category is null or d.category=filter_category)
    and (
      (d.embedding is not null and query_embedding is not null)
      or (numnode(q.exact_q)>0 and d.search_vector @@ q.exact_q)
      or (q.broad_q is not null and numnode(q.broad_q)>0 and d.search_vector @@ q.broad_q)
    )
  order by (
    0.72 * case when d.embedding is not null and query_embedding is not null
      then greatest(0::double precision,1::double precision-(d.embedding <=> query_embedding))
      else 0::double precision end
    + 0.28 * greatest(
      ts_rank_cd(d.search_vector,q.exact_q),
      0.65 * coalesce(ts_rank_cd(d.search_vector,q.broad_q),0)
    )
  ) desc, d.updated_at desc
  limit least(greatest(coalesce(match_count,8),1),12);
$$;
revoke all on function public.match_ai_knowledge(text, extensions.vector, integer, text) from public, anon, authenticated;
grant execute on function public.match_ai_knowledge(text, extensions.vector, integer, text) to service_role;
