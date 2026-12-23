-- Safe to run on a new project or over the previous version. Settle running tables first.
create table if not exists players(id text primary key,name text not null,phone text,total_udhaar numeric not null default 0,created_at timestamptz default now());
create table if not exists tables(id int primary key,name text,status text check(status in('free','running','paused')),start_time timestamptz,total_paused_ms bigint default 0,last_paused_at timestamptz,active_players jsonb default '[]');
alter table tables drop column if exists rate_type, drop column if exists frame_rate, drop column if exists frame_count,
 add column if not exists hourly_rate numeric, add column if not exists per_minute_rate numeric,
 add column if not exists guest_name text, add column if not exists guest_phone text, add column if not exists pay_request jsonb;
create table if not exists sessions(id text primary key,table_id int references tables,table_name text,start_time timestamptz,end_time timestamptz,duration_minutes int,total_amount numeric,created_at timestamptz default now());
create table if not exists session_splits(id text primary key,session_id text references sessions,player_id text references players,player_name text,amount_due numeric,previous_udhaar_added numeric,payment_mode text check(payment_mode in('cash','upi','udhaar')),status text check(status in('paid','unpaid')),created_at timestamptz default now());
create table if not exists settings(id int primary key,club text,upi text,min int default 15);
insert into settings values(1,'My Snooker Club','',15) on conflict do nothing;
insert into tables(id,name,status,hourly_rate,per_minute_rate) values
(1,'Table 1','free',220,3.67),(2,'Table 2','free',170,2.84),(3,'Table 3','free',150,2.50),(4,'Pool Table','free',100,1.67)
on conflict(id) do update set name=excluded.name,hourly_rate=excluded.hourly_rate,per_minute_rate=excluded.per_minute_rate;

-- Staff: full access. Turn OFF public sign-ups in Supabase Auth.
do $$ declare t text; begin foreach t in array array['players','tables','sessions','session_splits','settings'] loop
 execute format('alter table %I enable row level security',t);
 execute format('drop policy if exists staff on %I',t);
 execute format('create policy staff on %I for all to authenticated using(true) with check(true)',t);
end loop; end $$;
-- QR visitors: read only (no names or phones)
drop policy if exists guest_read on tables; create policy guest_read on tables for select to anon using(true);
drop policy if exists guest_read on settings; create policy guest_read on settings for select to anon using(true);
revoke all on players,sessions,session_splits,tables,settings from anon;
grant select(id,name,status,hourly_rate,per_minute_rate,start_time,total_paused_ms,last_paused_at,pay_request) on tables to anon;
grant select on settings to anon;

-- QR visitors change a table only through these two actions
create or replace function start_session(p_table int,p_name text,p_phone text) returns void language plpgsql security definer set search_path=public as $$
begin
 update tables set status='running',start_time=now(),total_paused_ms=0,last_paused_at=null,active_players='[]',pay_request=null,
  guest_name=left(trim(p_name),40),guest_phone=left(p_phone,15) where id=p_table and status='free';
 if not found then raise exception 'This table is already in use'; end if;
end $$;
create or replace function finish_session(p_table int,p_method text) returns void language plpgsql security definer set search_path=public as $$
begin
 update tables set status='paused',last_paused_at=case when status='running' then now() else last_paused_at end,
  pay_request=jsonb_build_object('method',case when p_method='counter' then 'counter' else 'pending' end) where id=p_table and status<>'free';
end $$;
grant execute on function start_session(int,text,text), finish_session(int,text) to anon,authenticated;
do $$ begin alter publication supabase_realtime add table tables; exception when others then null; end $$;
