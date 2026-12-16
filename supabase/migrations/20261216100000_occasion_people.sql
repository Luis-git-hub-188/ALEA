-- Manual assignment of people to custom occasions.
-- The composite foreign keys require the occasion and the person to share one account.

create table public.occasion_people (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.profiles (id) on delete cascade,
  occasion_id uuid not null,
  person_id uuid not null,
  created_at timestamptz not null default now(),
  constraint occasion_people_occasion_fk foreign key (account_id, occasion_id)
    references public.occasions (account_id, id) on delete cascade,
  constraint occasion_people_person_fk foreign key (account_id, person_id)
    references public.people (account_id, id) on delete cascade,
  constraint occasion_people_unique unique (account_id, occasion_id, person_id)
);

create index occasion_people_occasion_idx
  on public.occasion_people (occasion_id);
create index occasion_people_person_idx
  on public.occasion_people (person_id);

create or replace function private.guard_occasion_person()
returns trigger
language plpgsql
as $$
declare
  v_kind text;
begin
  if auth.uid() is null then
    raise exception 'Nicht angemeldet';
  end if;
  new.account_id := auth.uid();
  select kind into v_kind
  from public.occasions
  where id = new.occasion_id and account_id = new.account_id;
  if not found then
    raise exception 'Der Anlass gehört nicht zu diesem Konto.';
  end if;
  if v_kind <> 'custom' then
    raise exception 'Nur eigene Anlässe können Personen zugeordnet werden.';
  end if;
  if not exists (
    select 1 from public.people
    where id = new.person_id and account_id = new.account_id
  ) then
    raise exception 'Die Person gehört nicht zu diesem Konto.';
  end if;
  return new;
end;
$$;

create trigger occasion_people_guard
  before insert or update on public.occasion_people
  for each row execute function private.guard_occasion_person();

alter table public.occasion_people enable row level security;

create policy occasion_people_all on public.occasion_people
  for all to authenticated
  using (account_id = auth.uid())
  with check (account_id = auth.uid());

revoke all on public.occasion_people from public, anon;
grant select, insert, update, delete on public.occasion_people to authenticated;
grant select, insert, update, delete on public.occasion_people to service_role;
