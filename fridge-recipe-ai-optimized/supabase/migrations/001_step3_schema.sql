-- FridgeChef AI Step 3: Supabase / PostgreSQL Migration (PRD_step3.md Section 4.2 & 4.3)

create extension if not exists pgcrypto;

-- 1. profiles
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  nickname text not null check (char_length(nickname) between 2 and 20),
  diet_type text not null default 'general'
    check (diet_type in ('general', 'vegetarian', 'vegan', 'pescatarian', 'low_carb', 'other')),
  allergies text[] not null default '{}',
  disliked_ingredients text[] not null default '{}',
  preferred_cuisines text[] not null default '{}',
  default_servings int not null default 2 check (default_servings between 1 and 4),
  cooking_level text not null default 'beginner'
    check (cooking_level in ('beginner', 'intermediate', 'advanced')),
  assume_pantry boolean not null default true,
  save_scan_history boolean not null default false,
  onboarding_completed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. saved_recipes
create table if not exists public.saved_recipes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null,
  summary text not null default '',
  cuisine text not null default 'other',
  difficulty text not null check (difficulty in ('easy', 'medium', 'hard')),
  total_time_minutes int not null check (total_time_minutes > 0),
  servings int not null check (servings > 0),
  recipe_data jsonb not null,
  schema_version int not null default 1,
  content_hash text not null,
  source_ingredients jsonb,
  preferences_snapshot jsonb,
  ai_model text,
  is_favorite boolean not null default false,
  rating smallint check (rating is null or (rating between 1 and 5)),
  memo text check (memo is null or char_length(memo) <= 1000),
  tags text[] not null default '{}' check (coalesce(array_length(tags, 1), 0) <= 10),
  cook_count int not null default 0 check (cook_count >= 0),
  last_cooked_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. scan_histories (재료 텍스트만 저장, 원본 이미지 미저장)
create table if not exists public.scan_histories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  ingredients jsonb not null,
  created_at timestamptz not null default now()
);

-- Indexes
create unique index if not exists saved_recipes_user_hash_uq
  on public.saved_recipes (user_id, content_hash) where deleted_at is null;

create index if not exists saved_recipes_user_created_idx
  on public.saved_recipes (user_id, created_at desc) where deleted_at is null;

create index if not exists saved_recipes_user_fav_idx
  on public.saved_recipes (user_id, is_favorite) where deleted_at is null;

create index if not exists saved_recipes_tags_gin
  on public.saved_recipes using gin (tags);

create index if not exists saved_recipes_search_idx
  on public.saved_recipes using gin (to_tsvector('simple', title || ' ' || summary));

create index if not exists scan_histories_user_created_idx
  on public.scan_histories (user_id, created_at desc);

-- updated_at trigger
create or replace function public.set_updated_at() returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists saved_recipes_set_updated_at on public.saved_recipes;
create trigger saved_recipes_set_updated_at
  before update on public.saved_recipes
  for each row execute function public.set_updated_at();

-- Row Level Security
alter table public.profiles       enable row level security;
alter table public.saved_recipes  enable row level security;
alter table public.scan_histories enable row level security;

create policy "profiles_select_own" on public.profiles
  for select using (auth.uid() = id);
create policy "profiles_update_own" on public.profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);

create policy "recipes_select_own" on public.saved_recipes
  for select using (auth.uid() = user_id);
create policy "recipes_insert_own" on public.saved_recipes
  for insert with check (auth.uid() = user_id);
create policy "recipes_update_own" on public.saved_recipes
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "recipes_delete_own" on public.saved_recipes
  for delete using (auth.uid() = user_id);

create policy "scan_all_own" on public.scan_histories
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Auto-create profile on signup
create or replace function public.handle_new_user() returns trigger as $$
declare
  base_nick text;
begin
  base_nick := left(split_part(coalesce(new.email, 'user'), '@', 1), 20);
  if char_length(base_nick) < 2 then
    base_nick := '요리사';
  end if;
  insert into public.profiles (id, nickname)
  values (new.id, base_nick);
  return new;
end;
$$ language plpgsql security definer;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
