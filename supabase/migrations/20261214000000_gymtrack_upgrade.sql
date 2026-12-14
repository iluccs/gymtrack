-- Instalações existentes. A renomeação preserva registros, grants e RLS.
do $$
begin
  if to_regclass('public.replog_records') is null then return; end if;
  if to_regclass('public.gymtrack_records') is not null then
    raise exception 'As duas tabelas existem. Confira os dados antes de migrar.';
  end if;
  alter table public.replog_records rename to gymtrack_records;
  alter table public.gymtrack_records rename constraint replog_records_pkey to gymtrack_records_pkey;
  alter table public.gymtrack_records rename constraint replog_records_user_id_fkey to gymtrack_records_user_id_fkey;
  alter table public.gymtrack_records rename constraint replog_records_collection_check to gymtrack_records_collection_check;
  alter index public.replog_records_user_ts_idx rename to gymtrack_records_user_ts_idx;
  alter index public.replog_records_user_coll_idx rename to gymtrack_records_user_coll_idx;
  alter function public.replog_touch() rename to gymtrack_touch;
  alter trigger replog_records_touch on public.gymtrack_records rename to gymtrack_records_touch;
  alter policy replog_select_own on public.gymtrack_records rename to gymtrack_select_own;
  alter policy replog_insert_own on public.gymtrack_records rename to gymtrack_insert_own;
  alter policy replog_update_own on public.gymtrack_records rename to gymtrack_update_own;
  alter policy replog_delete_own on public.gymtrack_records rename to gymtrack_delete_own;
end $$;
notify pgrst, 'reload schema';
