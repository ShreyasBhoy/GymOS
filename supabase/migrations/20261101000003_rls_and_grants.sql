-- =====================================================================
-- GymOS V1  |  Migration 3 of 4  |  Row Level Security + privileges
--
-- Layer 1: table privileges  - who may even try to touch a table
-- Layer 2: RLS policies      - which rows they may touch
-- Layer 3: triggers/functions - the business rules
--
-- RULE FOR EVERY FUTURE TABLE: enable RLS, add policies, and REVOKE the
-- default privileges (Supabase grants everything to anon/authenticated).
-- =====================================================================

alter table public.gyms               enable row level security;
alter table public.profiles           enable row level security;
alter table public.gym_users          enable row level security;
alter table public.gym_settings       enable row level security;
alter table public.website_content    enable row level security;
alter table public.gym_counters       enable row level security;   -- no policies = nobody
alter table public.members            enable row level security;
alter table public.membership_plans   enable row level security;
alter table public.memberships        enable row level security;
alter table public.payments           enable row level security;
alter table public.attendance         enable row level security;
alter table public.enquiries          enable row level security;
alter table public.audit_logs         enable row level security;

-- ---- gyms
create policy gyms_select on public.gyms for select to authenticated using (id = public.current_gym_id());
create policy gyms_update on public.gyms for update to authenticated
  using (id = public.current_gym_id() and public.is_owner()) with check (id = public.current_gym_id());

-- ---- profiles: own row, plus the owner can see their gym's staff
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or (public.is_owner() and id in (select user_id from public.gym_users where gym_id = public.current_gym_id())));
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- ---- gym_users: you see yourself; the owner sees and (de)activates the team
create policy gym_users_select on public.gym_users for select to authenticated
  using (user_id = auth.uid() or (gym_id = public.current_gym_id() and public.is_owner()));
create policy gym_users_update on public.gym_users for update to authenticated
  using (gym_id = public.current_gym_id() and public.is_owner())
  with check (gym_id = public.current_gym_id());

-- ---- gym_settings: both roles read (receipts need GST info); owner edits
create policy gym_settings_select on public.gym_settings for select to authenticated using (gym_id = public.current_gym_id());
create policy gym_settings_update on public.gym_settings for update to authenticated
  using (gym_id = public.current_gym_id() and public.is_owner()) with check (gym_id = public.current_gym_id());

-- ---- website_content
create policy wc_select on public.website_content for select to authenticated using (gym_id = public.current_gym_id());
create policy wc_insert on public.website_content for insert to authenticated
  with check (gym_id = public.current_gym_id() and public.is_owner());
create policy wc_update on public.website_content for update to authenticated
  using (gym_id = public.current_gym_id() and public.is_owner()) with check (gym_id = public.current_gym_id());
create policy wc_delete on public.website_content for delete to authenticated
  using (gym_id = public.current_gym_id() and public.is_owner());

-- ---- members: owner and staff register / edit; nobody deletes (deactivate instead)
create policy members_select on public.members for select to authenticated using (gym_id = public.current_gym_id());
create policy members_insert on public.members for insert to authenticated with check (gym_id = public.current_gym_id());
create policy members_update on public.members for update to authenticated
  using (gym_id = public.current_gym_id()) with check (gym_id = public.current_gym_id());

-- ---- membership_plans: both read, owner manages
create policy plans_select on public.membership_plans for select to authenticated using (gym_id = public.current_gym_id());
create policy plans_insert on public.membership_plans for insert to authenticated
  with check (gym_id = public.current_gym_id() and public.is_owner());
create policy plans_update on public.membership_plans for update to authenticated
  using (gym_id = public.current_gym_id() and public.is_owner()) with check (gym_id = public.current_gym_id());
create policy plans_delete on public.membership_plans for delete to authenticated
  using (gym_id = public.current_gym_id() and public.is_owner());

-- ---- read-only from the browser (changes go through functions)
create policy memberships_select on public.memberships for select to authenticated using (gym_id = public.current_gym_id());
create policy payments_select    on public.payments    for select to authenticated using (gym_id = public.current_gym_id());
create policy attendance_select  on public.attendance for select to authenticated using (gym_id = public.current_gym_id());
create policy attendance_delete  on public.attendance for delete to authenticated
  using (gym_id = public.current_gym_id() and public.is_owner());

-- ---- enquiries: team reads and updates; creation only via submit_enquiry()
create policy enquiries_select on public.enquiries for select to authenticated using (gym_id = public.current_gym_id());
create policy enquiries_update on public.enquiries for update to authenticated
  using (gym_id = public.current_gym_id()) with check (gym_id = public.current_gym_id());

-- ---- audit log: owner reads only
create policy audit_select on public.audit_logs for select to authenticated
  using (gym_id = public.current_gym_id() and public.is_owner());

-- =====================================================================
-- Table privileges: start from nothing, grant only what is needed.
-- =====================================================================
revoke all on all tables    in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;

grant select                         on public.gyms, public.gym_users, public.profiles to authenticated;
grant update (name)                  on public.gyms to authenticated;
grant update (active)                on public.gym_users to authenticated;
grant update (full_name, phone)      on public.profiles to authenticated;
grant select, update                 on public.gym_settings to authenticated;
grant select, insert, update, delete on public.website_content to authenticated;
grant select, insert, update         on public.members to authenticated;
grant select, insert, update, delete on public.membership_plans to authenticated;
grant select                         on public.memberships, public.payments to authenticated;
grant select, delete                 on public.attendance to authenticated;
grant select                         on public.enquiries to authenticated;
grant update (status, notes, converted_member_id) on public.enquiries to authenticated;
grant select                         on public.audit_logs to authenticated;
grant select                         on public.membership_summary_v, public.member_list_v to authenticated;

-- =====================================================================
-- Function privileges: functions are executable by PUBLIC by default.
-- Lock everything, then open only what each role needs.
-- =====================================================================
revoke all on function public.next_counter(uuid, text)                 from public, anon, authenticated;
revoke all on function public._record_credit(text, uuid, bigint, text, text, uuid, text) from public, anon, authenticated;
revoke all on function public.admin_create_gym(text, text, uuid, text, text, text)       from public, anon, authenticated;

revoke all on function public.assign_membership(uuid, uuid, date, boolean)   from public, anon;
revoke all on function public.adjust_membership_end(uuid, date, text)        from public, anon;
revoke all on function public.record_payment(uuid, bigint, text, uuid, text, text, boolean) from public, anon;
revoke all on function public.record_refund(uuid, bigint, text, text, uuid, text)           from public, anon;
revoke all on function public.reverse_payment(uuid, text, uuid)              from public, anon;
revoke all on function public.check_in(uuid, boolean, text)                  from public, anon;
revoke all on function public.dashboard_stats()                              from public, anon;
revoke all on function public.report_monthly_revenue(int)                    from public, anon;
revoke all on function public.current_gym_id()   from public, anon;
revoke all on function public.current_gym_role() from public, anon;
revoke all on function public.is_owner()         from public, anon;
revoke all on function public.gym_today(uuid)    from public, anon;

grant execute on function public.assign_membership(uuid, uuid, date, boolean)   to authenticated;
grant execute on function public.adjust_membership_end(uuid, date, text)        to authenticated;
grant execute on function public.record_payment(uuid, bigint, text, uuid, text, text, boolean) to authenticated;
grant execute on function public.record_refund(uuid, bigint, text, text, uuid, text)           to authenticated;
grant execute on function public.reverse_payment(uuid, text, uuid)              to authenticated;
grant execute on function public.check_in(uuid, boolean, text)                  to authenticated;
grant execute on function public.dashboard_stats()                              to authenticated;
grant execute on function public.report_monthly_revenue(int)                    to authenticated;
grant execute on function public.current_gym_id()   to authenticated;
grant execute on function public.current_gym_role() to authenticated;
grant execute on function public.is_owner()         to authenticated;
grant execute on function public.gym_today(uuid)    to authenticated;

-- the only things the public (not logged in) can call:
grant execute on function public.get_public_site(text) to anon, authenticated;
grant execute on function public.submit_enquiry(text, text, text, text, text, uuid, text) to anon, authenticated;

grant execute on function public.admin_create_gym(text, text, uuid, text, text, text) to service_role;
