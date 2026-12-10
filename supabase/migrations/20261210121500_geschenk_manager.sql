-- Geschenk-Manager: accounts, planning data, private images, shares and reminder logs.
-- Cron is intentionally not scheduled here. See supabase/snippets/schedule_reminders.sql.

create schema if not exists private;

revoke all on schema private from public;
grant usage on schema private to postgres;
grant usage on schema private to service_role;

create or replace function public.is_http_url(value text)
returns boolean
language sql
immutable
parallel safe
as $$
  select value is null
    or (
      char_length(value) between 1 and 2000
      and value ~* '^https?://[^[:space:]]+$'
    );
$$;

create or replace function private.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Profiles follow auth.users. Reminder delivery is opt-in.
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  reminder_enabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.people (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.profiles (id) on delete cascade,
  name text not null,
  birth_date date,
  interests text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint people_account_id_key unique (account_id, id),
  constraint people_name_len check (char_length(name) between 1 and 120),
  constraint people_interests_len check (interests is null or char_length(interests) <= 500),
  constraint people_notes_len check (notes is null or char_length(notes) <= 4000),
  constraint people_birth_range check (
    birth_date is null
    or (birth_date >= date '1900-01-01' and birth_date <= (current_date + 1))
  )
);

create table public.occasions (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.profiles (id) on delete cascade,
  name text not null,
  kind text not null,
  occasion_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint occasions_account_id_key unique (account_id, id),
  constraint occasions_kind_check check (kind in ('birthday', 'christmas', 'custom')),
  constraint occasions_name_len check (char_length(name) between 1 and 80)
);

create unique index occasions_one_fixed_kind
  on public.occasions (account_id, kind)
  where kind in ('birthday', 'christmas');

create unique index occasions_unique_name
  on public.occasions (account_id, lower(name));

create table public.ideas (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.profiles (id) on delete cascade,
  person_id uuid not null,
  occasion_id uuid not null,
  title text not null,
  note text,
  link text,
  planned_date date,
  procurement_status text not null default 'open',
  target_year integer,
  catalog_id text,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ideas_account_id_key unique (account_id, id),
  constraint ideas_person_fk foreign key (account_id, person_id)
    references public.people (account_id, id) on delete cascade,
  constraint ideas_occasion_fk foreign key (account_id, occasion_id)
    references public.occasions (account_id, id),
  constraint ideas_title_len check (char_length(title) between 1 and 200),
  constraint ideas_note_len check (note is null or char_length(note) <= 4000),
  constraint ideas_link_http check (public.is_http_url(link)),
  constraint ideas_status_check check (procurement_status in ('open', 'acquired')),
  constraint ideas_year_check check (target_year is null or target_year between 2000 and 2100),
  constraint ideas_catalog_check check (
    catalog_id is null or catalog_id ~ '^[a-z0-9-]{1,80}$'
  ),
  constraint ideas_planned_range check (
    planned_date is null or planned_date between date '2000-01-01' and date '2100-12-31'
  )
);

create table public.idea_images (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.profiles (id) on delete cascade,
  idea_id uuid not null,
  storage_path text not null unique,
  content_type text not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  constraint idea_images_account_id_key unique (account_id, id),
  constraint idea_images_idea_fk foreign key (account_id, idea_id)
    references public.ideas (account_id, id) on delete cascade,
  constraint idea_images_type_check check (content_type in ('image/jpeg', 'image/png', 'image/webp')),
  constraint idea_images_sort_check check (sort_order >= 0),
  constraint idea_images_path_check check (
    storage_path = account_id::text || '/' || idea_id::text || '/' || id::text || '.' ||
      case content_type
        when 'image/jpeg' then 'jpg'
        when 'image/png' then 'png'
        else 'webp'
      end
  )
);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.profiles (id) on delete cascade,
  idea_id uuid not null,
  body text not null,
  due_date date,
  status text not null default 'open',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint tasks_idea_fk foreign key (account_id, idea_id)
    references public.ideas (account_id, id) on delete cascade,
  constraint tasks_body_len check (char_length(body) between 1 and 200),
  constraint tasks_status_check check (status in ('open', 'done')),
  constraint tasks_due_range check (
    due_date is null or due_date between date '2000-01-01' and date '2100-12-31'
  )
);

create table public.gifts (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.profiles (id) on delete cascade,
  person_id uuid not null,
  occasion_id uuid not null,
  gift_date date not null,
  title text not null,
  note text,
  link text,
  source_idea_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint gifts_person_fk foreign key (account_id, person_id)
    references public.people (account_id, id) on delete cascade,
  constraint gifts_occasion_fk foreign key (account_id, occasion_id)
    references public.occasions (account_id, id),
  constraint gifts_source_idea_fk foreign key (account_id, source_idea_id)
    references public.ideas (account_id, id) on delete restrict,
  constraint gifts_one_source_idea unique (source_idea_id),
  constraint gifts_title_len check (char_length(title) between 1 and 200),
  constraint gifts_note_len check (note is null or char_length(note) <= 4000),
  constraint gifts_link_http check (public.is_http_url(link)),
  constraint gifts_date_range check (
    gift_date >= date '1900-01-01' and gift_date <= (current_date + 1)
  )
);

create table public.christmas_recipients (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.profiles (id) on delete cascade,
  person_id uuid not null,
  year integer not null,
  created_at timestamptz not null default now(),
  constraint christmas_recipients_person_fk foreign key (account_id, person_id)
    references public.people (account_id, id) on delete cascade,
  constraint christmas_recipients_unique unique (account_id, person_id, year),
  constraint christmas_recipients_year_check check (year between 2000 and 2100)
);

create table public.shares (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.profiles (id) on delete cascade,
  token_hash text not null,
  expires_at timestamptz not null default (now() + interval '7 days'),
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  constraint shares_account_id_key unique (account_id, id),
  constraint shares_token_hash_unique unique (token_hash),
  constraint shares_token_hash_check check (token_hash ~ '^[0-9a-f]{64}$')
);

create table public.share_items (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.profiles (id) on delete cascade,
  share_id uuid not null,
  idea_id uuid not null,
  person_id uuid not null,
  created_at timestamptz not null default now(),
  constraint share_items_share_fk foreign key (account_id, share_id)
    references public.shares (account_id, id) on delete cascade,
  constraint share_items_idea_fk foreign key (account_id, idea_id)
    references public.ideas (account_id, id) on delete cascade,
  constraint share_items_person_fk foreign key (account_id, person_id)
    references public.people (account_id, id) on delete cascade,
  constraint share_items_unique unique (share_id, idea_id)
);

create table public.email_logs (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.profiles (id) on delete cascade,
  reminder_kind text not null,
  scheduled_for date not null,
  status text not null default 'reserved',
  brevo_message_id text,
  result_detail text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint email_logs_kind_check check (reminder_kind in ('birthdays_next_month', 'christmas')),
  constraint email_logs_status_check check (status in ('reserved', 'sent', 'failed', 'review')),
  constraint email_logs_once unique (account_id, reminder_kind, scheduled_for)
);

create index people_account_name_idx on public.people (account_id, name);
create index ideas_account_created_idx on public.ideas (account_id, created_at desc);
create index ideas_person_idx on public.ideas (person_id);
create index ideas_occasion_idx on public.ideas (occasion_id);
create index idea_images_idea_idx on public.idea_images (idea_id);
create index tasks_idea_idx on public.tasks (idea_id);
create index tasks_account_due_idx on public.tasks (account_id, status, due_date);
create index gifts_account_date_idx on public.gifts (account_id, gift_date desc);
create index gifts_person_idx on public.gifts (person_id);
create index gifts_occasion_idx on public.gifts (occasion_id);
create index christmas_account_year_idx on public.christmas_recipients (account_id, year);
create index shares_account_idx on public.shares (account_id, created_at desc);
create index share_items_share_idx on public.share_items (share_id);
create index email_logs_account_idx on public.email_logs (account_id, scheduled_for);

-- Guards -------------------------------------------------------------------

create or replace function private.guard_profile()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'UPDATE' then
    new.id := old.id;
    new.created_at := old.created_at;
    new.updated_at := now();
  end if;
  return new;
end;
$$;

create or replace function private.guard_person()
returns trigger
language plpgsql
as $$
begin
  if auth.uid() is null then
    raise exception 'Nicht angemeldet';
  end if;
  if tg_op = 'INSERT' then
    new.account_id := auth.uid();
  else
    new.id := old.id;
    new.account_id := old.account_id;
    new.created_at := old.created_at;
    new.updated_at := now();
  end if;
  new.name := btrim(new.name);
  if new.name is null or char_length(new.name) < 1 or char_length(new.name) > 120 then
    raise exception 'Der Name muss zwischen 1 und 120 Zeichen lang sein.';
  end if;
  new.interests := nullif(btrim(coalesce(new.interests, '')), '');
  new.notes := nullif(btrim(coalesce(new.notes, '')), '');
  if new.interests is not null and char_length(new.interests) > 500 then
    raise exception 'Die Interessen sind zu lang.';
  end if;
  if new.notes is not null and char_length(new.notes) > 4000 then
    raise exception 'Die Notiz ist zu lang.';
  end if;
  if new.birth_date is not null and (
    new.birth_date < date '1900-01-01' or new.birth_date > (current_date + 1)
  ) then
    raise exception 'Das Geburtsdatum liegt außerhalb des zulässigen Bereichs.';
  end if;
  return new;
end;
$$;

create or replace function private.guard_occasion()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'INSERT' and current_setting('giftmgr.seeding', true) = 'on' then
    return new;
  end if;
  if auth.uid() is null then
    raise exception 'Nicht angemeldet';
  end if;
  if tg_op = 'INSERT' then
    if new.kind is distinct from 'custom' then
      raise exception 'Geburtstag und Weihnachten werden automatisch angelegt.';
    end if;
    new.account_id := auth.uid();
    new.kind := 'custom';
  else
    new.id := old.id;
    new.account_id := old.account_id;
    new.created_at := old.created_at;
    new.updated_at := now();
    if old.kind in ('birthday', 'christmas') then
      raise exception 'Geburtstag und Weihnachten bleiben unverändert.';
    end if;
    new.kind := 'custom';
  end if;
  new.name := btrim(new.name);
  if new.name is null or char_length(new.name) < 1 or char_length(new.name) > 80 then
    raise exception 'Der Anlassname muss zwischen 1 und 80 Zeichen lang sein.';
  end if;
  return new;
end;
$$;

create or replace function private.guard_occasion_delete()
returns trigger
language plpgsql
as $$
begin
  if old.kind in ('birthday', 'christmas')
     and current_setting('giftmgr.account_delete', true) is distinct from 'on' then
    raise exception 'Geburtstag und Weihnachten können nicht gelöscht werden.';
  end if;
  if exists (select 1 from public.ideas where occasion_id = old.id)
     or exists (select 1 from public.gifts where occasion_id = old.id) then
    raise exception 'Dieser Anlass wird noch verwendet. Hänge die Einträge zuerst um.';
  end if;
  return old;
end;
$$;

create or replace function private.guard_idea()
returns trigger
language plpgsql
as $$
declare
  v_kind text;
begin
  if auth.uid() is null
     and current_setting('giftmgr.account_delete', true) is distinct from 'on' then
    raise exception 'Nicht angemeldet';
  end if;
  if tg_op = 'INSERT' then
    if auth.uid() is null then
      raise exception 'Nicht angemeldet';
    end if;
    new.account_id := auth.uid();
    new.archived_at := null;
  else
    new.id := old.id;
    new.account_id := old.account_id;
    new.created_at := old.created_at;
    new.updated_at := now();
    if new.archived_at is distinct from old.archived_at
       and current_setting('giftmgr.archive', true) is distinct from 'on' then
      raise exception 'Die Idee kann so nicht aus der Planung genommen werden.';
    end if;
  end if;

  new.title := btrim(new.title);
  if new.title is null or char_length(new.title) < 1 or char_length(new.title) > 200 then
    raise exception 'Der Titel muss zwischen 1 und 200 Zeichen lang sein.';
  end if;
  new.note := nullif(btrim(coalesce(new.note, '')), '');
  new.link := nullif(btrim(coalesce(new.link, '')), '');
  if new.note is not null and char_length(new.note) > 4000 then
    raise exception 'Die Notiz ist zu lang.';
  end if;
  if new.link is not null and not public.is_http_url(new.link) then
    raise exception 'Der Link muss mit http:// oder https:// beginnen.';
  end if;
  if new.catalog_id is not null and new.catalog_id !~ '^[a-z0-9-]{1,80}$' then
    raise exception 'Die Katalogkennung ist ungültig.';
  end if;
  if new.procurement_status not in ('open', 'acquired') then
    raise exception 'Unbekannter Beschaffungsstatus.';
  end if;

  select kind into v_kind
  from public.occasions
  where id = new.occasion_id and account_id = new.account_id;
  if v_kind is null then
    raise exception 'Der Anlass gehört nicht zu diesem Konto.';
  end if;
  if v_kind = 'christmas' then
    if new.target_year is null or new.target_year < 2000 or new.target_year > 2100 then
      raise exception 'Weihnachtsideen brauchen ein Zieljahr.';
    end if;
  else
    new.target_year := null;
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

create or replace function private.guard_idea_delete()
returns trigger
language plpgsql
as $$
begin
  if exists (select 1 from public.gifts where source_idea_id = old.id) then
    raise exception 'Diese Idee bleibt erhalten, weil ein Geschenk darauf verweist.';
  end if;
  return old;
end;
$$;

create or replace function private.guard_task()
returns trigger
language plpgsql
as $$
declare
  v_account uuid;
begin
  if auth.uid() is null then
    raise exception 'Nicht angemeldet';
  end if;
  select account_id into v_account
  from public.ideas
  where id = new.idea_id and account_id = auth.uid();
  if v_account is null then
    raise exception 'Die Idee gehört nicht zu diesem Konto.';
  end if;
  new.account_id := v_account;
  if tg_op = 'UPDATE' then
    new.id := old.id;
    new.idea_id := old.idea_id;
    new.created_at := old.created_at;
    new.updated_at := now();
  end if;
  new.body := btrim(new.body);
  if new.body is null or char_length(new.body) < 1 or char_length(new.body) > 200 then
    raise exception 'Die Aufgabe muss zwischen 1 und 200 Zeichen lang sein.';
  end if;
  if new.status not in ('open', 'done') then
    raise exception 'Unbekannter Aufgabenstatus.';
  end if;
  return new;
end;
$$;

create or replace function private.guard_gift()
returns trigger
language plpgsql
as $$
begin
  if auth.uid() is null then
    raise exception 'Nicht angemeldet';
  end if;
  if tg_op = 'INSERT' then
    new.account_id := auth.uid();
  else
    new.id := old.id;
    new.account_id := old.account_id;
    new.source_idea_id := old.source_idea_id;
    new.created_at := old.created_at;
    new.updated_at := now();
  end if;
  if new.source_idea_id is not null
     and current_setting('giftmgr.archive', true) is distinct from 'on' then
    raise exception 'Als Geschenk eintragen läuft über die vorgesehene Funktion.';
  end if;
  new.title := btrim(new.title);
  new.note := nullif(btrim(coalesce(new.note, '')), '');
  new.link := nullif(btrim(coalesce(new.link, '')), '');
  if new.title is null or char_length(new.title) < 1 or char_length(new.title) > 200 then
    raise exception 'Der Titel muss zwischen 1 und 200 Zeichen lang sein.';
  end if;
  if new.link is not null and not public.is_http_url(new.link) then
    raise exception 'Der Link muss mit http:// oder https:// beginnen.';
  end if;
  if new.gift_date is null or new.gift_date > (current_date + 1) then
    raise exception 'Das Geschenkdatum darf nicht in der Zukunft liegen.';
  end if;
  if not exists (
    select 1 from public.people
    where id = new.person_id and account_id = new.account_id
  ) then
    raise exception 'Die Person gehört nicht zu diesem Konto.';
  end if;
  if not exists (
    select 1 from public.occasions
    where id = new.occasion_id and account_id = new.account_id
  ) then
    raise exception 'Der Anlass gehört nicht zu diesem Konto.';
  end if;
  return new;
end;
$$;

create or replace function private.restore_idea_on_gift_delete()
returns trigger
language plpgsql
as $$
begin
  if old.source_idea_id is not null then
    perform set_config('giftmgr.archive', 'on', true);
    update public.ideas
    set archived_at = null
    where id = old.source_idea_id
      and account_id = old.account_id;
  end if;
  return old;
end;
$$;

create or replace function private.delete_person_children()
returns trigger
language plpgsql
as $$
begin
  delete from public.gifts where person_id = old.id;
  delete from public.ideas where person_id = old.id;
  return old;
end;
$$;

create or replace function private.guard_christmas()
returns trigger
language plpgsql
as $$
begin
  if auth.uid() is null then
    raise exception 'Nicht angemeldet';
  end if;
  new.account_id := auth.uid();
  if new.year < 2000 or new.year > 2100 then
    raise exception 'Das Weihnachtsjahr ist ungültig.';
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

create or replace function private.guard_share()
returns trigger
language plpgsql
as $$
begin
  if auth.uid() is null then
    raise exception 'Nicht angemeldet';
  end if;
  if tg_op = 'INSERT' then
    new.account_id := auth.uid();
    new.expires_at := now() + interval '7 days';
    new.revoked_at := null;
    if new.token_hash !~ '^[0-9a-f]{64}$' then
      raise exception 'Der Freigabewert ist ungültig.';
    end if;
  else
    new.id := old.id;
    new.account_id := old.account_id;
    new.token_hash := old.token_hash;
    new.expires_at := old.expires_at;
    new.created_at := old.created_at;
    if old.revoked_at is not null then
      new.revoked_at := old.revoked_at;
    end if;
  end if;
  return new;
end;
$$;

create or replace function private.guard_share_item()
returns trigger
language plpgsql
as $$
declare
  v_share public.shares%rowtype;
  v_idea public.ideas%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Nicht angemeldet';
  end if;
  select * into v_share
  from public.shares
  where id = new.share_id and account_id = auth.uid();
  if not found then
    raise exception 'Freigabe nicht gefunden';
  end if;
  if v_share.revoked_at is not null or v_share.expires_at <= now() then
    raise exception 'Diese Freigabe kann nicht mehr ergänzt werden.';
  end if;
  select * into v_idea
  from public.ideas
  where id = new.idea_id and account_id = auth.uid();
  if not found then
    raise exception 'Idee nicht gefunden';
  end if;
  if v_idea.archived_at is not null then
    raise exception 'Erledigte Ideen können nicht freigegeben werden.';
  end if;
  new.account_id := auth.uid();
  new.person_id := v_idea.person_id;
  return new;
end;
$$;

create trigger profiles_guard
  before update on public.profiles
  for each row execute function private.guard_profile();

create trigger people_guard
  before insert or update on public.people
  for each row execute function private.guard_person();

create trigger people_delete_children
  before delete on public.people
  for each row execute function private.delete_person_children();

create trigger occasions_guard
  before insert or update on public.occasions
  for each row execute function private.guard_occasion();

create trigger occasions_delete_guard
  before delete on public.occasions
  for each row execute function private.guard_occasion_delete();

create trigger ideas_guard
  before insert or update on public.ideas
  for each row execute function private.guard_idea();

create trigger ideas_delete_guard
  before delete on public.ideas
  for each row execute function private.guard_idea_delete();

create trigger tasks_guard
  before insert or update on public.tasks
  for each row execute function private.guard_task();

create trigger gifts_guard
  before insert or update on public.gifts
  for each row execute function private.guard_gift();

create trigger gifts_restore_idea
  before delete on public.gifts
  for each row execute function private.restore_idea_on_gift_delete();

create trigger christmas_guard
  before insert or update on public.christmas_recipients
  for each row execute function private.guard_christmas();

create trigger shares_guard
  before insert or update on public.shares
  for each row execute function private.guard_share();

create trigger share_items_guard
  before insert on public.share_items
  for each row execute function private.guard_share_item();

-- Account removal deletes planning data before the profile row disappears.
-- The flag lets fixed occasions and archived ideas be cleaned up without a user JWT,
-- which is the case when Auth deletes the user from the Edge Function.
create or replace function private.delete_account_data()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform set_config('giftmgr.account_delete', 'on', true);
  delete from public.shares where account_id = old.id;
  delete from public.email_logs where account_id = old.id;
  delete from public.people where account_id = old.id;
  delete from public.occasions where account_id = old.id;
  return old;
end;
$$;

create trigger profiles_delete_data
  before delete on public.profiles
  for each row execute function private.delete_account_data();

-- Account bootstrap: profile plus the two fixed occasions.
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform set_config('giftmgr.seeding', 'on', true);
  insert into public.profiles (id) values (new.id);
  insert into public.occasions (account_id, name, kind) values
    (new.id, 'Geburtstag', 'birthday'),
    (new.id, 'Weihnachten', 'christmas');
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- Image paths are derived from the account and the idea. At most three images.
create or replace function public.prepare_idea_image(p_idea_id uuid, p_content_type text)
returns table (image_id uuid, storage_path text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_account uuid := auth.uid();
  v_ext text;
  v_id uuid;
  v_path text;
  v_count integer;
begin
  if v_account is null then
    raise exception 'Nicht angemeldet';
  end if;
  if p_content_type not in ('image/jpeg', 'image/png', 'image/webp') then
    raise exception 'Nur JPEG, PNG oder WebP sind erlaubt.';
  end if;
  if not exists (
    select 1 from public.ideas
    where id = p_idea_id and account_id = v_account
  ) then
    raise exception 'Idee nicht gefunden';
  end if;
  perform 1
  from public.ideas
  where id = p_idea_id and account_id = v_account
  for update;
  select count(*) into v_count
  from public.idea_images
  where idea_id = p_idea_id;
  if v_count >= 3 then
    raise exception 'Höchstens drei Bilder je Idee.';
  end if;
  v_ext := case p_content_type
    when 'image/jpeg' then 'jpg'
    when 'image/png' then 'png'
    else 'webp'
  end;
  v_id := gen_random_uuid();
  v_path := v_account::text || '/' || p_idea_id::text || '/' || v_id::text || '.' || v_ext;
  insert into public.idea_images (id, account_id, idea_id, storage_path, content_type, sort_order)
  values (v_id, v_account, p_idea_id, v_path, p_content_type, v_count);
  image_id := v_id;
  storage_path := v_path;
  return next;
end;
$$;

create or replace function public.discard_idea_image(p_image_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_account uuid := auth.uid();
  v_idea uuid;
begin
  if v_account is null then
    raise exception 'Nicht angemeldet';
  end if;
  select idea_id into v_idea
  from public.idea_images
  where id = p_image_id and account_id = v_account;
  if not found then
    return;
  end if;
  if exists (select 1 from public.gifts where source_idea_id = v_idea) then
    raise exception 'Dieses Bild bleibt erhalten, weil ein Geschenk darauf verweist.';
  end if;
  delete from public.idea_images
  where id = p_image_id and account_id = v_account;
end;
$$;

-- One idea produces at most one history row, including repeated requests.
create or replace function public.convert_idea_to_gift(
  p_idea_id uuid,
  p_person_id uuid,
  p_occasion_id uuid,
  p_gift_date date,
  p_title text,
  p_note text,
  p_link text
)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_account uuid := auth.uid();
  v_idea public.ideas%rowtype;
  v_gift_id uuid;
  v_constraint text;
begin
  if v_account is null then
    raise exception 'Nicht angemeldet';
  end if;

  select * into v_idea
  from public.ideas
  where id = p_idea_id and account_id = v_account
  for update;

  if not found then
    raise exception 'Idee nicht gefunden';
  end if;

  select id into v_gift_id
  from public.gifts
  where source_idea_id = p_idea_id;
  if v_gift_id is not null then
    return v_gift_id;
  end if;

  perform set_config('giftmgr.archive', 'on', true);

  insert into public.gifts (
    account_id, person_id, occasion_id, gift_date, title, note, link, source_idea_id
  ) values (
    v_account,
    p_person_id,
    p_occasion_id,
    p_gift_date,
    p_title,
    p_note,
    p_link,
    p_idea_id
  )
  returning id into v_gift_id;

  update public.ideas
  set archived_at = now(),
      procurement_status = 'acquired'
  where id = p_idea_id
    and account_id = v_account;

  return v_gift_id;
exception
  when unique_violation then
    get stacked diagnostics v_constraint = constraint_name;
    if v_constraint is distinct from 'gifts_one_source_idea' then
      raise;
    end if;
    select id into v_gift_id
    from public.gifts
    where source_idea_id = p_idea_id;
    if v_gift_id is null then
      raise;
    end if;
    return v_gift_id;
end;
$$;

create or replace function public.list_reminder_accounts()
returns table (account_id uuid, email text)
language sql
stable
security definer
set search_path = public, auth
as $$
  select u.id, u.email::text
  from auth.users as u
  join public.profiles as p on p.id = u.id
  where p.reminder_enabled = true
    and u.email_confirmed_at is not null
    and nullif(btrim(u.email::text), '') is not null;
$$;

revoke all on function public.is_http_url(text) from public;
grant execute on function public.is_http_url(text) to anon, authenticated, service_role;

revoke all on function public.prepare_idea_image(uuid, text) from public;
revoke all on function public.discard_idea_image(uuid) from public;
revoke all on function public.convert_idea_to_gift(uuid, uuid, uuid, date, text, text, text) from public;
revoke all on function public.list_reminder_accounts() from public;

grant execute on function public.prepare_idea_image(uuid, text) to authenticated, service_role;
grant execute on function public.discard_idea_image(uuid) to authenticated, service_role;
grant execute on function public.convert_idea_to_gift(uuid, uuid, uuid, date, text, text, text) to authenticated, service_role;
grant execute on function public.list_reminder_accounts() to service_role;

-- Row level security -------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.people enable row level security;
alter table public.occasions enable row level security;
alter table public.ideas enable row level security;
alter table public.idea_images enable row level security;
alter table public.tasks enable row level security;
alter table public.gifts enable row level security;
alter table public.christmas_recipients enable row level security;
alter table public.shares enable row level security;
alter table public.share_items enable row level security;
alter table public.email_logs enable row level security;

create policy profiles_select on public.profiles
  for select to authenticated using (id = auth.uid());
create policy profiles_update on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

create policy people_all on public.people
  for all to authenticated
  using (account_id = auth.uid())
  with check (account_id = auth.uid());

create policy occasions_all on public.occasions
  for all to authenticated
  using (account_id = auth.uid())
  with check (account_id = auth.uid());

create policy ideas_all on public.ideas
  for all to authenticated
  using (account_id = auth.uid())
  with check (account_id = auth.uid());

create policy idea_images_select on public.idea_images
  for select to authenticated using (account_id = auth.uid());

create policy tasks_all on public.tasks
  for all to authenticated
  using (account_id = auth.uid())
  with check (account_id = auth.uid());

create policy gifts_all on public.gifts
  for all to authenticated
  using (account_id = auth.uid())
  with check (account_id = auth.uid());

create policy christmas_all on public.christmas_recipients
  for all to authenticated
  using (account_id = auth.uid())
  with check (account_id = auth.uid());

create policy shares_all on public.shares
  for all to authenticated
  using (account_id = auth.uid())
  with check (account_id = auth.uid());

create policy share_items_select on public.share_items
  for select to authenticated using (account_id = auth.uid());
create policy share_items_insert on public.share_items
  for insert to authenticated with check (account_id = auth.uid());
create policy share_items_delete on public.share_items
  for delete to authenticated using (account_id = auth.uid());

revoke all on public.idea_images from anon, authenticated;
grant select on public.idea_images to authenticated;
grant select, insert, update, delete on public.idea_images to service_role;

revoke all on all tables in schema public from anon;
revoke all on public.email_logs from anon, authenticated;
grant select, insert, update, delete on public.email_logs to service_role;

grant select, update on public.profiles to authenticated;
grant select, insert, update, delete on public.people to authenticated;
grant select, insert, update, delete on public.occasions to authenticated;
grant select, insert, update, delete on public.ideas to authenticated;
grant select, insert, update, delete on public.tasks to authenticated;
grant select, insert, update, delete on public.gifts to authenticated;
grant select, insert, update, delete on public.christmas_recipients to authenticated;
grant select, insert, update, delete on public.shares to authenticated;
grant select, insert, delete on public.share_items to authenticated;

grant select, insert, update, delete on public.profiles to service_role;
grant select, insert, update, delete on public.people to service_role;
grant select, insert, update, delete on public.occasions to service_role;
grant select, insert, update, delete on public.ideas to service_role;
grant select, insert, update, delete on public.tasks to service_role;
grant select, insert, update, delete on public.gifts to service_role;
grant select, insert, update, delete on public.christmas_recipients to service_role;
grant select, insert, update, delete on public.shares to service_role;
grant select, insert, update, delete on public.share_items to service_role;

-- Private image bucket: 5 MB, JPEG / PNG / WebP, paths owned by the account.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'idea-images',
  'idea-images',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy idea_images_storage_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'idea-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy idea_images_storage_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'idea-images'
    and (storage.foldername(name))[1] = auth.uid()::text
    and exists (
      select 1 from public.idea_images as img
      where img.storage_path = name
        and img.account_id = auth.uid()
    )
  );

create policy idea_images_storage_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'idea-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'supabase_auth_admin') then
    grant usage on schema private to supabase_auth_admin;
    grant execute on function private.handle_new_user() to supabase_auth_admin;
  end if;
end $$;
