-- =====================================================================
-- Papelera de 24 horas (v11.98)
-- Todo lo que un entrenador borra (equipos, jugadores, partidos, entrenos,
-- directos, circuitos, «Mis ejercicios» y «Mis jugadas») se guarda una copia
-- aquí durante 24 horas. Desde la app puede «Restablecer» o «Borrar ya».
-- Pasadas 24 h, un cron lo borra para siempre.
-- Si se borra la CUENTA entera, no se guarda nada (borrado real e inmediato).
-- Se puede ejecutar varias veces sin problema.
-- =====================================================================

create table if not exists public.papelera (
  id bigint generated always as identity primary key,
  owner_id uuid not null,
  grupo uuid not null,
  tabla text not null,
  fila jsonb not null,
  borrado_en timestamptz not null default now()
);
create index if not exists papelera_owner on public.papelera (owner_id, borrado_en);
create index if not exists papelera_grupo on public.papelera (grupo);

alter table public.papelera enable row level security;
revoke all on public.papelera from anon;
revoke insert, update on public.papelera from authenticated;
grant select, delete on public.papelera to authenticated;
drop policy if exists "Mi papelera" on public.papelera;
create policy "Mi papelera" on public.papelera
  for select to authenticated using (owner_id = (select auth.uid()));
drop policy if exists "Vaciar mi papelera" on public.papelera;
create policy "Vaciar mi papelera" on public.papelera
  for delete to authenticated using (owner_id = (select auth.uid()));

-- 1) Antes de borrar una fila, se guarda una copia.
--    Lo que se borra en unos segundos (p. ej. un equipo con sus jugadores y
--    partidos) va junto en el mismo «grupo» y se restablece de una vez.
create or replace function public.papelera_guarda()
returns trigger language plpgsql security definer set search_path = public as $$
declare g uuid;
begin
  if old.owner_id is null then return old; end if;
  -- Cuenta borrada: no se guarda nada.
  if not exists (select 1 from auth.users where id = old.owner_id) then return old; end if;
  select grupo into g from public.papelera
   where owner_id = old.owner_id and borrado_en > now() - interval '15 seconds'
   order by id desc limit 1;
  insert into public.papelera (owner_id, grupo, tabla, fila)
  values (old.owner_id, coalesce(g, gen_random_uuid()), tg_table_name, to_jsonb(old));
  return old;
end $$;
revoke all on function public.papelera_guarda() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['equipos','futbol_personal_jugadores','futbol_personal_partidos',
    'entrenamientos','directos','circuitos','ejercicios_guardados','jugadas_guardadas'] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop trigger if exists papelera on public.%I', t);
      execute format('create trigger papelera before delete on public.%I
        for each row execute function public.papelera_guarda()', t);
    end if;
  end loop;
end $$;

-- 2) Volver a meter una fila guardada (solo en las tablas de la lista).
create or replace function public.papelera_inserta(t text, f jsonb)
returns int language plpgsql security definer set search_path = public as $$
declare k int;
begin
  if t <> all (array['equipos','futbol_personal_jugadores','futbol_personal_partidos',
    'entrenamientos','directos','circuitos','ejercicios_guardados','jugadas_guardadas']) then
    raise exception 'TABLA_NO_VALIDA';
  end if;
  execute format('insert into public.%I select * from jsonb_populate_record(null::public.%I, $1) on conflict do nothing', t, t)
    using f;
  get diagnostics k = row_count;
  return k;
end $$;
revoke all on function public.papelera_inserta(text, jsonb) from public, anon, authenticated;

-- 3) «Restablecer»: devuelve todo el grupo (y los directos de sus partidos).
--    Si el equipo de un jugador/partido ya no existe, vuelve al primer equipo.
--    Lo que no se puede restablecer (p. ej. límite del plan gratis) se queda en la papelera.
create or replace function public.restaurar_papelera(g uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r record; uid uuid := auth.uid(); ok int := 0; mal int := 0; k int;
begin
  if uid is null then raise exception 'NO_AUTH'; end if;
  for r in
    select p.* from public.papelera p
     where p.owner_id = uid
       and (p.grupo = g
            or (p.tabla = 'directos' and p.fila->>'partido_id' in
                (select q.fila->>'id' from public.papelera q
                  where q.owner_id = uid and q.grupo = g and q.tabla = 'futbol_personal_partidos')))
     order by array_position(array['equipos','futbol_personal_jugadores','futbol_personal_partidos',
       'entrenamientos','directos','circuitos','ejercicios_guardados','jugadas_guardadas'], p.tabla), p.id
  loop
    begin
      k := public.papelera_inserta(r.tabla, r.fila);
    exception
      when foreign_key_violation then
        begin
          k := public.papelera_inserta(r.tabla, r.fila || '{"equipo_id": null}'::jsonb);
        exception when others then k := -1;
        end;
      when others then k := -1;
    end;
    if k < 0 then
      mal := mal + 1;
    else
      ok := ok + k;
      delete from public.papelera where id = r.id;
    end if;
  end loop;
  return jsonb_build_object('ok', ok, 'mal', mal);
end $$;
revoke all on function public.restaurar_papelera(uuid) from public, anon;
grant execute on function public.restaurar_papelera(uuid) to authenticated;

-- 4) A las 24 horas se borra para siempre (cada 15 minutos se revisa).
create or replace function public.vaciar_papelera()
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  delete from public.papelera where borrado_en < now() - interval '24 hours';
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.vaciar_papelera() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'cron') then
    if exists (select 1 from cron.job where jobname = 'papelera-24h') then
      perform cron.unschedule('papelera-24h');
    end if;
    perform cron.schedule('papelera-24h', '*/15 * * * *', 'select public.vaciar_papelera()');
  end if;
end $$;

-- Comprobar: debe salir 8 triggers «papelera» y el cron «papelera-24h».
select event_object_table as tabla from information_schema.triggers
 where trigger_name = 'papelera' and event_manipulation = 'DELETE' order by 1;
select jobname, schedule from cron.job where jobname = 'papelera-24h';
