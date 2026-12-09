-- =====================================================================
-- GymOS V1  |  Migration 1 of 4  |  Core tables
-- 13 tables: gyms, profiles, gym_users, gym_settings, website_content,
-- members, gym_counters, membership_plans, memberships, payments,
-- attendance, enquiries, audit_logs
--
-- Conventions
--   * Every gym-owned row carries gym_id (multi-tenancy).
--   * Money is stored in paise (integer). Never decimals.
--   * "Which day" is always decided in the gym's own timezone.
--   * Row Level Security is enabled in migration 3.
-- =====================================================================

create extension if not exists btree_gist;   -- needed for the "no overlapping memberships" rule

-- ---------------------------------------------------------------------
-- Generic helpers
-- ---------------------------------------------------------------------
create or replace function public.set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- Indian financial year label for a date: 2026-04-01 .. 2027-03-31 => '2026-27'
create or replace function public.fy_label(p_date date) returns text
language sql immutable as $$
  select case
    when extract(month from p_date) >= 4
      then extract(year from p_date)::int::text || '-' || lpad(((extract(year from p_date)::int + 1) % 100)::text, 2, '0')
    else (extract(year from p_date)::int - 1)::text || '-' || lpad((extract(year from p_date)::int % 100)::text, 2, '0')
  end
$$;

-- ---------------------------------------------------------------------
-- gyms  (one row per customer gym = one "tenant")
-- ---------------------------------------------------------------------
create table public.gyms (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(btrim(name)) between 2 and 100),
  slug        text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$'),
  status      text not null default 'active' check (status in ('active','suspended')),
  timezone    text not null default 'Asia/Kolkata',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create trigger trg_gyms_updated before update on public.gyms
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- profiles  (name / phone for each login)
-- ---------------------------------------------------------------------
create table public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  full_name   text,
  phone       text,
  email       text,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- gym_users  (which login belongs to which gym, and in which role)
-- V1: exactly one gym per login; roles are owner or staff.
-- Later releases extend the role list through a migration.
-- ---------------------------------------------------------------------
create table public.gym_users (
  id          uuid primary key default gen_random_uuid(),
  gym_id      uuid not null references public.gyms(id) on delete cascade,
  user_id     uuid not null unique references auth.users(id) on delete cascade,
  role        text not null check (role in ('owner','staff')),
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);
create index gym_users_gym_idx on public.gym_users (gym_id);

-- ---------------------------------------------------------------------
-- Helper functions used by RLS and by the business functions.
-- They look the gym up from the LOGIN, never from anything the browser sends.
-- ---------------------------------------------------------------------
create or replace function public.current_gym_id() returns uuid
language sql stable security definer set search_path = public as $$
  select gu.gym_id
  from public.gym_users gu
  join public.gyms g on g.id = gu.gym_id
  where gu.user_id = auth.uid() and gu.active and g.status = 'active'
  limit 1
$$;

create or replace function public.current_gym_role() returns text
language sql stable security definer set search_path = public as $$
  select gu.role
  from public.gym_users gu
  join public.gyms g on g.id = gu.gym_id
  where gu.user_id = auth.uid() and gu.active and g.status = 'active'
  limit 1
$$;

create or replace function public.is_owner() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.current_gym_role() = 'owner', false)
$$;

create or replace function public.gym_today(p_gym_id uuid) returns date
language sql stable security definer set search_path = public as $$
  select (now() at time zone g.timezone)::date from public.gyms g where g.id = p_gym_id
$$;

-- ---------------------------------------------------------------------
-- gym_settings  (branding, rules, GST, policies)
-- ---------------------------------------------------------------------
create table public.gym_settings (
  gym_id               uuid primary key references public.gyms(id) on delete cascade,
  tagline              text,
  logo_path            text,
  primary_color        text not null default '#39ff6e' check (primary_color ~ '^#[0-9a-fA-F]{6}$'),
  address              text,
  city                 text,
  phone                text,
  email                text,
  map_embed_url        text,
  whatsapp_number      text,
  upi_id               text,
  -- business rules -----------------------------------------------------
  reminder_days        int  not null default 7 check (reminder_days between 0 and 60),
  grace_days           int  not null default 0 check (grace_days between 0 and 30),
  -- CONFIGURABLE BUSINESS RULE: check-ins allowed per member per day.
  -- V1 enforces exactly 1 (unique index on attendance). To allow more in a
  -- future release: relax this CHECK, drop attendance_one_per_day_uq and
  -- make check_in() count today's rows against this value.
  max_checkins_per_day int  not null default 1 check (max_checkins_per_day = 1),
  -- numbering ----------------------------------------------------------
  member_prefix        text not null default 'GYM' check (member_prefix ~ '^[A-Z0-9]{2,6}$'),
  receipt_prefix       text not null default 'RCP' check (receipt_prefix ~ '^[A-Z0-9]{2,6}$'),
  -- GST ----------------------------------------------------------------
  gst_enabled          boolean not null default false,
  legal_name           text,
  gstin                text check (gstin is null or gstin ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$'),
  gst_rate_percent     numeric(5,2) not null default 18 check (gst_rate_percent between 0 and 28),
  receipt_footer       text,
  -- policies & support -------------------------------------------------
  policy_version       text not null default '1.0',
  privacy_policy_text  text,
  terms_text           text,
  support_contact      text,
  updated_at           timestamptz not null default now(),
  constraint gst_needs_gstin check (not gst_enabled or gstin is not null)
);
create trigger trg_gym_settings_updated before update on public.gym_settings
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- website_content  (public website sections the owner can edit)
-- ---------------------------------------------------------------------
create table public.website_content (
  id          uuid primary key default gen_random_uuid(),
  gym_id      uuid not null default public.current_gym_id() references public.gyms(id) on delete cascade,
  section     text not null check (section in ('hero','about','facilities','trainers','testimonials','gallery')),
  title       text check (char_length(title) <= 120),
  body        text check (char_length(body) <= 2000),
  image_path  text,
  sort_order  int  not null default 0,
  is_visible  boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index website_content_gym_idx on public.website_content (gym_id, section, sort_order);
create trigger trg_website_content_updated before update on public.website_content
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- gym_counters  (gap-free numbering: member IDs, receipt numbers)
-- Updated only inside transactions by SECURITY DEFINER functions, so a
-- failed save also rolls the number back (no gaps, no duplicates).
-- ---------------------------------------------------------------------
create table public.gym_counters (
  gym_id       uuid not null references public.gyms(id) on delete cascade,
  counter_key  text not null,
  last_value   bigint not null default 0,
  primary key (gym_id, counter_key)
);

create or replace function public.next_counter(p_gym_id uuid, p_key text) returns bigint
language plpgsql security definer set search_path = public as $$
declare v bigint;
begin
  insert into public.gym_counters (gym_id, counter_key, last_value)
  values (p_gym_id, p_key, 1)
  on conflict (gym_id, counter_key)
  do update set last_value = public.gym_counters.last_value + 1
  returning last_value into v;
  return v;
end $$;

-- ---------------------------------------------------------------------
-- members
-- ---------------------------------------------------------------------
create table public.members (
  id                       uuid primary key default gen_random_uuid(),
  gym_id                   uuid not null default public.current_gym_id() references public.gyms(id) on delete cascade,
  member_code              text not null,                -- GYM-0001, set by trigger
  full_name                text not null check (char_length(btrim(full_name)) between 2 and 100),
  phone                    text not null check (phone ~ '^\+?[0-9]{7,15}$'),
  email                    text check (email is null or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  address                  text check (char_length(address) <= 300),
  emergency_contact_name   text check (char_length(emergency_contact_name) <= 100),
  emergency_contact_phone  text check (emergency_contact_phone is null or emergency_contact_phone ~ '^\+?[0-9]{7,15}$'),
  photo_path               text,
  joined_on                date not null default public.gym_today(public.current_gym_id()),
  status                   text not null default 'active' check (status in ('active','inactive')),
  consent_at               timestamptz not null,         -- DPDP: when consent was recorded
  consent_version          text not null,                -- which policy version they agreed to
  created_by               uuid default auth.uid(),
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now(),
  unique (gym_id, member_code),
  unique (gym_id, id)
);
create index members_phone_idx  on public.members (gym_id, phone);
create index members_status_idx on public.members (gym_id, status);
create index members_name_idx   on public.members (gym_id, lower(full_name));
create trigger trg_members_updated before update on public.members
  for each row execute function public.set_updated_at();

create or replace function public.members_before_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_prefix text; v_n bigint;
begin
  if new.member_code is null or new.member_code = '' then
    select member_prefix into v_prefix from public.gym_settings where gym_id = new.gym_id;
    v_n := public.next_counter(new.gym_id, 'member');
    new.member_code := coalesce(v_prefix, 'GYM') || '-' || lpad(v_n::text, 4, '0');
  end if;
  return new;
end $$;
create trigger trg_members_before_insert before insert on public.members
  for each row execute function public.members_before_insert();

create or replace function public.members_before_update() returns trigger
language plpgsql as $$
begin
  if new.gym_id <> old.gym_id or new.member_code <> old.member_code then
    raise exception 'immutable_field';
  end if;
  -- staff may edit details, but only the owner may (de)activate or change consent records
  if auth.uid() is not null and not public.is_owner() and (
       new.status is distinct from old.status
    or new.consent_at is distinct from old.consent_at
    or new.consent_version is distinct from old.consent_version) then
    raise exception 'owner_only';
  end if;
  return new;
end $$;
create trigger trg_members_before_update before update on public.members
  for each row execute function public.members_before_update();

-- ---------------------------------------------------------------------
-- membership_plans  (prices come ONLY from here - never hardcoded)
-- ---------------------------------------------------------------------
create table public.membership_plans (
  id                  uuid primary key default gen_random_uuid(),
  gym_id              uuid not null default public.current_gym_id() references public.gyms(id) on delete cascade,
  name                text not null check (char_length(btrim(name)) between 2 and 80),
  description         text check (char_length(description) <= 300),
  duration_value      int  not null check (duration_value between 1 and 1200),
  duration_unit       text not null check (duration_unit in ('day','month')),
  price_paise         bigint not null check (price_paise >= 0),
  joining_fee_paise   bigint not null default 0 check (joining_fee_paise >= 0),
  is_active           boolean not null default true,
  show_on_website     boolean not null default true,
  sort_order          int not null default 0,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (gym_id, id)
);
create index membership_plans_gym_idx on public.membership_plans (gym_id, is_active, sort_order);
create trigger trg_plans_updated before update on public.membership_plans
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- memberships  (one row per purchased period; price is a SNAPSHOT)
-- Overlapping periods for one member are impossible (exclusion constraint).
-- Expiry rule: a 1-month plan starting 1 Jan ends 31 Jan (inclusive).
-- ---------------------------------------------------------------------
create table public.memberships (
  id                  uuid primary key default gen_random_uuid(),
  gym_id              uuid not null default public.current_gym_id() references public.gyms(id) on delete cascade,
  member_id           uuid not null,
  plan_id             uuid,
  plan_name           text not null,
  start_date          date not null,
  end_date            date not null,
  price_paise         bigint not null check (price_paise >= 0),
  joining_fee_paise   bigint not null default 0 check (joining_fee_paise >= 0),
  total_due_paise     bigint generated always as (price_paise + joining_fee_paise) stored,
  renewed_from        uuid references public.memberships(id),
  created_by          uuid default auth.uid(),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  check (end_date >= start_date),
  unique (gym_id, id),
  foreign key (gym_id, member_id) references public.members (gym_id, id),
  foreign key (gym_id, plan_id)   references public.membership_plans (gym_id, id),
  exclude using gist (member_id with =, daterange(start_date, end_date, '[]') with &&)
);
create index memberships_member_idx on public.memberships (member_id, end_date desc);
create index memberships_gym_end_idx on public.memberships (gym_id, end_date);
create trigger trg_memberships_updated before update on public.memberships
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- payments  (an APPEND-ONLY ledger: rows are never updated or deleted)
--   kind = payment   money received from a member
--   kind = refund    money returned (partial or full) - owner only
--   kind = reversal  cancels a payment recorded in error (full amount,
--                    no money returned) - owner only
-- amount_paise is always positive; kind gives it its sign in reports.
-- ---------------------------------------------------------------------
create table public.payments (
  id                uuid primary key default gen_random_uuid(),
  gym_id            uuid not null default public.current_gym_id() references public.gyms(id) on delete cascade,
  member_id         uuid not null,
  membership_id     uuid not null,
  kind              text not null default 'payment' check (kind in ('payment','refund','reversal')),
  refund_of         uuid,                                   -- the payment a refund / reversal points at
  amount_paise      bigint not null check (amount_paise > 0),
  method            text not null check (method in ('cash','upi','card','bank_transfer','other')),
  reference         text check (char_length(reference) <= 100),   -- UPI transaction id etc.
  note              text check (char_length(note) <= 300),
  reason            text check (char_length(reason) <= 300),
  receipt_number    text not null,                          -- RCP/2026-27/0001  or  CRN/2026-27/0001
  idempotency_key   uuid not null,                          -- stops double submits
  gst_rate_percent  numeric(5,2),                           -- snapshot at the time
  taxable_paise     bigint,
  tax_paise         bigint,
  gstin             text,
  occurred_at       timestamptz not null default now(),
  recorded_by       uuid default auth.uid(),
  unique (gym_id, id),
  unique (gym_id, receipt_number),
  unique (gym_id, idempotency_key),
  foreign key (gym_id, member_id)     references public.members (gym_id, id),
  foreign key (gym_id, membership_id) references public.memberships (gym_id, id),
  foreign key (gym_id, refund_of)     references public.payments (gym_id, id),
  constraint payment_kind_shape check (
    (kind = 'payment' and refund_of is null)
    or (kind in ('refund','reversal') and refund_of is not null and char_length(btrim(coalesce(reason,''))) >= 3)
  )
);
create index payments_membership_idx on public.payments (membership_id);
create index payments_gym_time_idx   on public.payments (gym_id, occurred_at desc);
create index payments_member_idx     on public.payments (member_id, occurred_at desc);
create index payments_refund_of_idx  on public.payments (refund_of) where refund_of is not null;

create or replace function public.block_ledger_changes() returns trigger
language plpgsql as $$
begin
  raise exception 'ledger_is_append_only'
    using detail = 'Financial records cannot be changed or deleted. Record a refund or a reversal instead.';
end $$;
create trigger trg_payments_no_update before update or delete on public.payments
  for each row execute function public.block_ledger_changes();
create trigger trg_payments_no_truncate before truncate on public.payments
  for each statement execute function public.block_ledger_changes();

-- ---------------------------------------------------------------------
-- attendance  (one check-in per member per gym-local day - see gym_settings)
-- method already allows 'qr' so V2 QR attendance needs no table change.
-- ---------------------------------------------------------------------
create table public.attendance (
  id              uuid primary key default gen_random_uuid(),
  gym_id          uuid not null default public.current_gym_id() references public.gyms(id) on delete cascade,
  member_id       uuid not null,
  check_in_at     timestamptz not null default now(),
  check_in_date   date not null,
  method          text not null default 'manual' check (method in ('manual','qr')),
  override        boolean not null default false,
  override_reason text check (char_length(override_reason) <= 300),
  recorded_by     uuid default auth.uid(),
  foreign key (gym_id, member_id) references public.members (gym_id, id),
  constraint override_needs_reason check (not override or char_length(btrim(coalesce(override_reason,''))) >= 3)
);
create unique index attendance_one_per_day_uq on public.attendance (member_id, check_in_date);
create index attendance_gym_date_idx on public.attendance (gym_id, check_in_date desc);

-- ---------------------------------------------------------------------
-- enquiries  (from the public website; inserted only by submit_enquiry())
-- ---------------------------------------------------------------------
create table public.enquiries (
  id                   uuid primary key default gen_random_uuid(),
  gym_id               uuid not null references public.gyms(id) on delete cascade,
  name                 text not null check (char_length(btrim(name)) between 2 and 100),
  phone                text not null check (phone ~ '^\+?[0-9]{7,15}$'),
  email                text check (email is null or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  message              text check (char_length(message) <= 1000),
  interested_plan_id   uuid,
  status               text not null default 'new' check (status in ('new','contacted','interested','not_interested','converted')),
  notes                text check (char_length(notes) <= 1000),
  converted_member_id  uuid,
  source               text not null default 'website',
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  foreign key (gym_id, converted_member_id) references public.members (gym_id, id)
);
create index enquiries_gym_idx on public.enquiries (gym_id, status, created_at desc);
create trigger trg_enquiries_updated before update on public.enquiries
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- audit_logs  (append-only: who changed what, with old and new values)
-- ---------------------------------------------------------------------
create table public.audit_logs (
  id          bigint generated always as identity primary key,
  gym_id      uuid not null,
  actor_id    uuid,
  table_name  text not null,
  record_id   text,
  action      text not null check (action in ('INSERT','UPDATE','DELETE')),
  old_data    jsonb,
  new_data    jsonb,
  created_at  timestamptz not null default now()
);
create index audit_logs_gym_idx on public.audit_logs (gym_id, created_at desc);
create trigger trg_audit_no_change before update or delete on public.audit_logs
  for each row execute function public.block_ledger_changes();

create or replace function public.audit_row() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_old jsonb; v_new jsonb; v_row jsonb; v_gym uuid;
begin
  if tg_op = 'INSERT' then v_new := to_jsonb(new); v_row := v_new;
  elsif tg_op = 'UPDATE' then
    v_old := to_jsonb(old); v_new := to_jsonb(new); v_row := v_new;
    if (v_old - 'updated_at') = (v_new - 'updated_at') then return new; end if;   -- no real change
  else v_old := to_jsonb(old); v_row := v_old;
  end if;

  v_gym := case when tg_table_name = 'gyms' then (v_row->>'id')::uuid else (v_row->>'gym_id')::uuid end;
  insert into public.audit_logs (gym_id, actor_id, table_name, record_id, action, old_data, new_data)
  values (v_gym, auth.uid(), tg_table_name, coalesce(v_row->>'id', v_row->>'gym_id'), tg_op, v_old, v_new);

  if tg_op = 'DELETE' then return old; else return new; end if;
end $$;

create trigger audit_gyms             after insert or update or delete on public.gyms             for each row execute function public.audit_row();
create trigger audit_gym_settings     after insert or update or delete on public.gym_settings     for each row execute function public.audit_row();
create trigger audit_gym_users        after insert or update or delete on public.gym_users        for each row execute function public.audit_row();
create trigger audit_members          after insert or update or delete on public.members          for each row execute function public.audit_row();
create trigger audit_membership_plans after insert or update or delete on public.membership_plans for each row execute function public.audit_row();
create trigger audit_memberships      after insert or update or delete on public.memberships      for each row execute function public.audit_row();
create trigger audit_payments         after insert                      on public.payments         for each row execute function public.audit_row();
create trigger audit_attendance       after insert or update or delete on public.attendance       for each row execute function public.audit_row();

-- ---------------------------------------------------------------------
-- gym_users safety rules
-- ---------------------------------------------------------------------
create or replace function public.gym_users_before_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then
    if new.role <> old.role or new.gym_id <> old.gym_id or new.user_id <> old.user_id then
      raise exception 'role_change_not_allowed';
    end if;
    if old.active and not new.active and old.user_id = auth.uid() then
      raise exception 'cannot_deactivate_self';
    end if;
  end if;
  if old.active and not new.active and old.role = 'owner'
     and not exists (select 1 from public.gym_users o
                     where o.gym_id = old.gym_id and o.role = 'owner' and o.active and o.id <> old.id) then
    raise exception 'last_owner';
  end if;
  return new;
end $$;
create trigger trg_gym_users_before_update before update on public.gym_users
  for each row execute function public.gym_users_before_update();
