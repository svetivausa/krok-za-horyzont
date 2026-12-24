-- «Одна ціль до 31 березня» (/tsil). Виконати одним скриптом у Supabase → SQL Editor.
-- Доступ лише через service role (api/tsil.js): RLS увімкнено, політик немає.

-- 1. Цілі
create table public.tsil_goals (
  id          uuid primary key default gen_random_uuid(),
  token       text not null unique,            -- випадковий, для посилань у листах
  created_at  timestamptz not null default now(),
  src         text,                            -- мітка ?src=
  email       text not null,
  goal        text not null,                   -- питання 1
  proof       text not null,                   -- питання 2
  self_p      smallint not null check (self_p between 0 and 100),  -- питання 3
  answers     jsonb not null,                  -- питання 4–14: вибраний варіант, його текст і бал
  weeks       double precision not null,       -- дні до 31.03.2027 / 7 на момент запису
  hold        double precision not null,
  reach       double precision not null,
  formula_p   double precision not null,
  base_p      double precision not null,       -- 0.43
  model       text not null,                   -- 'v0.5'
  is_test     boolean not null default false,  -- ціль починається з «ТЕСТ»
  consent_at  timestamptz not null,            -- галочка «Мені є 18. Згода…»
  final_done  boolean,                         -- «Це сталося?»: так / ні / null = без відповіді
  final_at    timestamptz
);

-- одна ціль на одну пошту (тестові записи не рахуються)
create unique index tsil_goals_email_uniq on public.tsil_goals (lower(email)) where not is_test;

-- 2. Звірки 31 січня і 28 лютого
create table public.tsil_checkins (
  id          bigint generated always as identity primary key,
  goal_id     uuid not null references public.tsil_goals(id) on delete cascade,
  created_at  timestamptz not null default now(),
  stage       text not null check (stage in ('jan', 'feb')),
  answers     jsonb not null,                  -- ще йде / частота / що інакше
  unique (goal_id, stage)                      -- одна відповідь на етап
);

-- 3. Записане не перезаписується: відповіді й прогноз ніколи, фінал лише один раз
create function public.tsil_goals_guard() returns trigger
language plpgsql as $$
begin
  if (new.token, new.created_at, new.src, new.email, new.goal, new.proof, new.self_p, new.answers,
      new.weeks, new.hold, new.reach, new.formula_p, new.base_p, new.model, new.is_test, new.consent_at)
     is distinct from
     (old.token, old.created_at, old.src, old.email, old.goal, old.proof, old.self_p, old.answers,
      old.weeks, old.hold, old.reach, old.formula_p, old.base_p, old.model, old.is_test, old.consent_at) then
    raise exception 'tsil_goals: відповіді й прогноз не змінюються';
  end if;
  if old.final_done is not null
     and (new.final_done is distinct from old.final_done or new.final_at is distinct from old.final_at) then
    raise exception 'tsil_goals: фінальну відповідь уже записано';
  end if;
  return new;
end $$;

create trigger tsil_goals_guard before update on public.tsil_goals
  for each row execute function public.tsil_goals_guard();

create function public.tsil_checkins_guard() returns trigger
language plpgsql as $$
begin
  raise exception 'tsil_checkins: записану звірку не змінюють';
end $$;

create trigger tsil_checkins_guard before update on public.tsil_checkins
  for each row execute function public.tsil_checkins_guard();

-- 4. Безпека: тільки service role
alter table public.tsil_goals    enable row level security;
alter table public.tsil_checkins enable row level security;
revoke all on public.tsil_goals, public.tsil_checkins from anon, authenticated;
revoke all on sequence public.tsil_checkins_id_seq from anon, authenticated;

-- 5. Права серверній ролі. Нові таблиці Supabase більше не відкриває API-ролям сам,
-- тому service role (api/tsil.js) отримує їх явно; anon і authenticated лишаються без доступу.
-- (Запущено окремо 24.12.2026 після першого запуску кроків 1–4.)
grant select, insert, update, delete on public.tsil_goals, public.tsil_checkins to service_role;
grant usage, select on sequence public.tsil_checkins_id_seq to service_role;
notify pgrst, 'reload schema';
