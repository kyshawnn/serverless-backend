-- Kyounime Supabase PostgreSQL Schema
-- Jalankan seluruh script ini di Dashboard Supabase -> SQL Editor -> Run

create extension if not exists pg_trgm;

create table if not exists public.animes (
  slug text primary key,
  canonical_key text not null default '',
  source text not null default 'sokuja',
  title text not null,
  cover_url text not null default '',
  backdrop_url text not null default '',
  rating text not null default '8.0',
  type text not null default 'TV',
  studio text not null default '-',
  status text not null default 'Ongoing',
  release_year text not null default '',
  genres text[] not null default '{}',
  genre_slugs text[] not null default '{}',
  synopsis text not null default '',
  episode_or_views text not null default '',
  total_episodes integer not null default 0,
  is_ongoing boolean not null default false,
  is_popular boolean not null default false,
  is_movie boolean not null default false,
  home_rank integer not null default 999999,
  schedule_day integer,
  schedule_time text not null default '',
  updated_at timestamptz not null default now()
);

create table if not exists public.anime_episodes (
  anime_slug text not null references public.animes(slug) on delete cascade,
  number integer not null,
  slug text not null,
  title text not null,
  updated_at timestamptz not null default now(),
  primary key (anime_slug, number)
);

-- Indexes for fast filtering, search, and home sections
create index if not exists idx_animes_genre_slugs_gin
  on public.animes using gin (genre_slugs);

create index if not exists idx_animes_title_trgm
  on public.animes using gin (title gin_trgm_ops);

create index if not exists idx_animes_home_rank
  on public.animes (home_rank asc, title asc);

create index if not exists idx_animes_is_ongoing
  on public.animes (is_ongoing, home_rank asc)
  where is_ongoing = true;

create index if not exists idx_animes_is_popular
  on public.animes (is_popular, home_rank asc)
  where is_popular = true;

create index if not exists idx_animes_is_movie
  on public.animes (is_movie, updated_at desc)
  where is_movie = true;

create index if not exists idx_animes_schedule_day
  on public.animes (schedule_day)
  where schedule_day is not null;

create index if not exists idx_anime_episodes_anime_slug_number
  on public.anime_episodes (anime_slug, number asc);

-- Security: Read-only public access via anon key; writes require service_role key
alter table public.animes enable row level security;
alter table public.anime_episodes enable row level security;

drop policy if exists "Public read animes" on public.animes;
create policy "Public read animes"
  on public.animes
  for select
  to anon, authenticated
  using (true);

drop policy if exists "Public read anime_episodes" on public.anime_episodes;
create policy "Public read anime_episodes"
  on public.anime_episodes
  for select
  to anon, authenticated
  using (true);

grant usage on schema public to anon, authenticated, service_role;
grant select on public.animes to anon, authenticated;
grant select on public.anime_episodes to anon, authenticated;
grant select, insert, update, delete on public.animes to service_role;
grant select, insert, update, delete on public.anime_episodes to service_role;
