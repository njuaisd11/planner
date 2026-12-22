-- Planner 2027. Run once in the Supabase SQL editor. Safe to run again.
create sequence if not exists public.records_seq;

create table if not exists public.records (
  user_id   uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id        text not null check (length(id) between 1 and 200),
  type      text not null check (length(type) between 1 and 40),
  data      jsonb not null default '{}'::jsonb,
  client_ts bigint not null,
  deleted   boolean not null default false,
  seq       bigint not null default 0,
  primary key (user_id, id)
);
create index if not exists records_user_seq on public.records (user_id, seq);

-- Every replaced version is kept, so a sync conflict never destroys data.
create table if not exists public.record_history (
  hid       bigint generated always as identity primary key,
  user_id   uuid not null references auth.users(id) on delete cascade,
  id        text not null,
  type      text not null,
  data      jsonb not null,
  client_ts bigint not null,
  reason    text not null,
  saved_at  timestamptz not null default now()
);
create index if not exists history_user on public.record_history (user_id, id, saved_at);

create or replace function public.records_before_write() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- One writer at a time per user, so seq order equals commit order.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.user_id::text, 0));
  if tg_op = 'UPDATE' then
    if new.client_ts = old.client_ts then return null; end if;
    if new.client_ts < old.client_ts then
      insert into public.record_history(user_id, id, type, data, client_ts, reason)
        values (new.user_id, new.id, new.type, new.data - 'img', new.client_ts, 'older edit arrived late');
      return null;
    end if;
    insert into public.record_history(user_id, id, type, data, client_ts, reason)
      values (old.user_id, old.id, old.type, old.data - 'img', old.client_ts, 'replaced');
  end if;
  new.seq := pg_catalog.nextval('public.records_seq');
  return new;
end $$;
revoke all on function public.records_before_write() from public;

drop trigger if exists records_bw on public.records;
create trigger records_bw before insert or update on public.records
  for each row execute function public.records_before_write();

-- Each account can reach only its own rows.
alter table public.records enable row level security;
alter table public.record_history enable row level security;
drop policy if exists own_select on public.records;
drop policy if exists own_insert on public.records;
drop policy if exists own_update on public.records;
drop policy if exists own_history on public.record_history;
create policy own_select on public.records for select to authenticated using (user_id = (select auth.uid()));
create policy own_insert on public.records for insert to authenticated with check (user_id = (select auth.uid()));
create policy own_update on public.records for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy own_history on public.record_history for select to authenticated using (user_id = (select auth.uid()));

revoke all on public.records, public.record_history from anon, authenticated;
grant select, insert, update on public.records to authenticated;
grant select on public.record_history to authenticated;

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'records') then
    alter publication supabase_realtime add table public.records;
  end if;
end $$;
