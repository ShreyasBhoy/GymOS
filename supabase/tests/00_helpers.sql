-- Tiny test helpers (plain SQL; works with `psql` on any PostgreSQL)
drop schema if exists tests cascade;
create schema tests;
grant usage on schema tests to public;

create table tests.vars (k text primary key, v text);
grant all on tests.vars to public;

create function tests.set(p_k text, p_v text) returns void language sql as
  $$ insert into tests.vars values (p_k, p_v) on conflict (k) do update set v = excluded.v $$;
create function tests.get(p_k text) returns text language sql as $$ select v from tests.vars where k = p_k $$;
create function tests.uid(p_k text) returns uuid language sql as $$ select v::uuid from tests.vars where k = p_k $$;

create function tests.ok(c boolean, msg text) returns void language plpgsql as $$
begin
  if c is not true then raise exception 'TEST FAILED: %', msg; end if;
  raise notice 'ok - %', msg;
end $$;

create function tests.throws(q text, expected text, msg text) returns void language plpgsql as $$
declare m text;
begin
  begin execute q; exception when others then m := sqlerrm; end;
  if m is null then raise exception 'TEST FAILED (no error raised): %', msg; end if;
  if position(expected in m) = 0 then
    raise exception 'TEST FAILED (%): expected error containing "%" but got "%"', msg, expected, m;
  end if;
  raise notice 'ok - % [%]', msg, expected;
end $$;

-- become a logged-in user / the public / the database owner
create function tests.as_user(p_name text) returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', tests.get(p_name), false);
  execute 'set role authenticated';
end $$;
create function tests.as_anon() returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', '', false);
  execute 'set role anon';
end $$;
create function tests.as_admin() returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', '', false);
end $$;

create function tests.affected(q text) returns int language plpgsql as $$
declare n int;
begin execute q; get diagnostics n = row_count; return n; end $$;
