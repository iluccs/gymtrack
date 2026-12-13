-- RepLog — esquema de sincronização/backup.
-- Execute no Supabase: SQL Editor > New query > colar > Run (ou `supabase db push`).

create table if not exists public.replog_records (
  user_id     uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  id          text        not null,
  collection  text        not null check (collection in ('profile', 'programs', 'workouts', 'sessions', 'measurements')),
  data        jsonb       not null default '{}'::jsonb,
  updated_at  bigint      not null default 0,   -- epoch ms definido pelo cliente (last-write-wins)
  deleted     boolean     not null default false,
  server_ts   timestamptz not null default clock_timestamp(), -- cursor de sincronização
  primary key (user_id, id)
);

create index if not exists replog_records_user_ts_idx on public.replog_records (user_id, server_ts);
create index if not exists replog_records_user_coll_idx on public.replog_records (user_id, collection);

-- Atualiza server_ts em toda gravação e impede que um update antigo sobrescreva um mais novo.
create or replace function public.replog_touch()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.updated_at < old.updated_at then
    -- gravação mais antiga que a existente: mantém a versão atual
    return old;
  end if;
  new.server_ts := clock_timestamp();
  return new;
end;
$$;

drop trigger if exists replog_records_touch on public.replog_records;
create trigger replog_records_touch
before insert or update on public.replog_records
for each row execute function public.replog_touch();

-- Row Level Security: cada usuário só acessa as próprias linhas.
alter table public.replog_records enable row level security;
alter table public.replog_records force row level security;

drop policy if exists "replog_select_own" on public.replog_records;
drop policy if exists "replog_insert_own" on public.replog_records;
drop policy if exists "replog_update_own" on public.replog_records;
drop policy if exists "replog_delete_own" on public.replog_records;

create policy "replog_select_own" on public.replog_records
  for select to authenticated using (user_id = (select auth.uid()));
create policy "replog_insert_own" on public.replog_records
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "replog_update_own" on public.replog_records
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "replog_delete_own" on public.replog_records
  for delete to authenticated using (user_id = (select auth.uid()));

revoke all on public.replog_records from anon;
revoke truncate, references, trigger on public.replog_records from authenticated;
grant select, insert, update, delete on public.replog_records to authenticated;
