-- Make public enquiry rate limiting concurrency-safe.
-- Serialize submissions per gym using a transaction-level advisory lock.
-- Preserve existing validation and enquiry business logic.

create or replace function public.submit_enquiry(
  p_slug text,
  p_name text,
  p_phone text,
  p_email text default null,
  p_message text default null,
  p_plan_id uuid default null,
  p_honeypot text default null
) returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_gym uuid;
  v_plan_id uuid;
  v_name text := btrim(coalesce(p_name, ''));
  v_phone text := regexp_replace(
    coalesce(p_phone, ''), '[\s().-]', '', 'g'
  );
  v_email text := nullif(btrim(coalesce(p_email, '')), '');
  v_message text := nullif(btrim(coalesce(p_message, '')), '');
begin
  -- Honeypot: pretend success without creating an enquiry.
  if p_honeypot is not null
     and btrim(p_honeypot) <> '' then
    return true;
  end if;

  -- Resolve the active gym from its public slug.
  select id into v_gym
  from public.gyms
  where slug = lower(p_slug)
    and status = 'active';

  if v_gym is null then
    raise exception 'gym_not_found';
  end if;

  -- Validate name, phone and message.
  if char_length(v_name) not between 2 and 100
     or v_phone !~ '^\+?[0-9]{7,15}$'
     or char_length(coalesce(p_message, '')) > 1000 then
    raise exception 'invalid_input';
  end if;

  -- Validate optional email.
  if v_email is not null and (
    char_length(v_email) > 254
    or v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'
  ) then
    raise exception 'invalid_input';
  end if;

  -- Serialize valid enquiry submissions for this gym.
  -- The lock is automatically released on commit or rollback.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(
      'gymos:enquiry:' || v_gym::text,
      0
    )
  );

  -- Enforce rolling hourly rate limits while holding the lock.
  if (
    select count(*)
    from public.enquiries
    where gym_id = v_gym
      and phone = v_phone
      and created_at > now() - interval '1 hour'
  ) >= 3
  or (
    select count(*)
    from public.enquiries
    where gym_id = v_gym
      and created_at > now() - interval '1 hour'
  ) >= 100 then
    raise exception 'rate_limited';
  end if;

  -- Only associate active, publicly visible plans
  -- belonging to the selected gym.
  if p_plan_id is not null then
    select id into v_plan_id
    from public.membership_plans
    where id = p_plan_id
      and gym_id = v_gym
      and is_active = true
      and show_on_website = true;
  end if;

  -- Preserve the enquiry even if the selected plan is unavailable.
  insert into public.enquiries (
    gym_id,
    name,
    phone,
    email,
    message,
    interested_plan_id
  )
  values (
    v_gym,
    v_name,
    v_phone,
    v_email,
    v_message,
    v_plan_id
  );

  return true;
end;
$$;
-- Support phone-level rolling hourly rate-limit queries.
create index enquiries_gym_phone_created_idx
on public.enquiries (gym_id, phone, created_at desc);

-- Support gym-level rolling hourly rate-limit queries.
create index enquiries_gym_created_idx
on public.enquiries (gym_id, created_at desc);