-- Two gyms (A and B), each with an owner and a staff member.
do $$
declare
  oa uuid := gen_random_uuid(); sa uuid := gen_random_uuid();
  ob uuid := gen_random_uuid(); sb uuid := gen_random_uuid();
  ga uuid; gb uuid;
begin
  insert into auth.users (id, email) values (oa,'owner.a@test'), (sa,'staff.a@test'), (ob,'owner.b@test'), (sb,'staff.b@test');
  ga := public.admin_create_gym('Iron Pulse', 'ironpulse', oa, 'owner.a@test', 'Owner A');
  gb := public.admin_create_gym('Beast Mode', 'beastmode', ob, 'owner.b@test', 'Owner B');
  insert into public.profiles (id, full_name, email) values (sa,'Staff A','staff.a@test'), (sb,'Staff B','staff.b@test');
  insert into public.gym_users (gym_id, user_id, role) values (ga, sa, 'staff'), (gb, sb, 'staff');
  perform tests.set('ownerA', oa::text); perform tests.set('staffA', sa::text);
  perform tests.set('ownerB', ob::text); perform tests.set('staffB', sb::text);
  perform tests.set('gymA', ga::text);   perform tests.set('gymB', gb::text);
end $$;
