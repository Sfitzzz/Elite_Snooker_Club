create table players(id text primary key,name text not null,phone text,total_udhaar numeric not null default 0,created_at timestamptz default now());
create table tables(id int primary key,name text,status text check(status in('free','running','paused')),rate_type text check(rate_type in('hourly','frame')),hourly_rate numeric default 120,frame_rate numeric default 40,start_time timestamptz,total_paused_ms bigint default 0,last_paused_at timestamptz,frame_count int default 0,active_players jsonb default '[]');
create table sessions(id text primary key,table_id int references tables,table_name text,start_time timestamptz,end_time timestamptz,duration_minutes int,total_amount numeric,created_at timestamptz default now());
create table session_splits(id text primary key,session_id text references sessions,player_id text references players,player_name text,amount_due numeric,previous_udhaar_added numeric,payment_mode text check(payment_mode in('cash','upi','udhaar')),status text check(status in('paid','unpaid')),created_at timestamptz default now());
-- Only signed-in users may access. Turn OFF public sign-ups in Supabase Auth.
do $$ declare t text; begin foreach t in array array['players','tables','sessions','session_splits'] loop
execute format('alter table %I enable row level security',t);
execute format('create policy staff on %I for all to authenticated using(true) with check(true)',t);
end loop; end $$;
