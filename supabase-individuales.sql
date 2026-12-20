-- =====================================================================
-- Mi Fútbol JV32 · JUGADORES INDIVIDUALES (v11.117)
-- Para escuelas de tecnificación y entrenadores personales: jugadores sueltos
-- (cada uno de su club) con sus partidos y su análisis individual.
-- Ejecutar en Supabase → SQL Editor. Se puede repetir sin riesgo.
-- No toca tus equipos, jugadores ni partidos: solo añade cosas nuevas.
-- =====================================================================

-- 1) Los jugadores individuales (club, categoría, posición… van en «datos»)
create table if not exists public.ind_jugadores (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  nombre text not null check (char_length(nombre) between 1 and 90),
  datos jsonb not null default '{}'::jsonb
    check (jsonb_typeof(datos) = 'object' and pg_column_size(datos) < 300000),
  created_at timestamptz not null default now()
);
create index if not exists ind_jugadores_owner on public.ind_jugadores (owner_id, created_at);

-- 2) Sus partidos analizados (rival, minutos, goles, asistencias, pérdidas, valoración, notas… en «datos»)
create table if not exists public.ind_partidos (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  jugador_id uuid not null references public.ind_jugadores(id) on delete cascade,
  fecha date not null default current_date,
  datos jsonb not null default '{}'::jsonb
    check (jsonb_typeof(datos) = 'object' and pg_column_size(datos) < 32000),
  created_at timestamptz not null default now()
);
create index if not exists ind_partidos_jug on public.ind_partidos (jugador_id, fecha);
create index if not exists ind_partidos_owner on public.ind_partidos (owner_id);

-- 3) Seguridad: cada entrenador solo ve y toca lo suyo
alter table public.ind_jugadores enable row level security;
alter table public.ind_partidos enable row level security;
revoke all on public.ind_jugadores from anon, authenticated;
revoke all on public.ind_partidos from anon, authenticated;
grant select, insert, update, delete on public.ind_jugadores to authenticated;
grant select, insert, update, delete on public.ind_partidos to authenticated;
drop policy if exists "Mis jugadores individuales" on public.ind_jugadores;
create policy "Mis jugadores individuales" on public.ind_jugadores
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));
drop policy if exists "Mis partidos individuales" on public.ind_partidos;
create policy "Mis partidos individuales" on public.ind_partidos
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid())
    and exists (select 1 from public.ind_jugadores j
                 where j.id = jugador_id and j.owner_id = (select auth.uid())));

-- 4) Plan gratuito: hasta 2 jugadores individuales (partidos sin límite). Plan Pro: sin límite.
--    (El mismo número está en IND_MAX de app.js.)
create or replace function public.limite_ind_jugadores()
returns trigger language plpgsql security definer set search_path = public as $$
declare p text; n int;
begin
  select plan into p from public.perfiles where id = new.owner_id;
  if coalesce(p, 'gratis') = 'pro' then return new; end if;
  select count(*) into n from public.ind_jugadores where owner_id = new.owner_id and id <> new.id;
  if n >= 2 then raise exception 'LIMITE_PLAN'; end if;
  return new;
end $$;
revoke all on function public.limite_ind_jugadores() from public, anon, authenticated;
drop trigger if exists limite_ind_jugadores on public.ind_jugadores;
create trigger limite_ind_jugadores
  before insert on public.ind_jugadores
  for each row execute function public.limite_ind_jugadores();

-- 5) Papelera de 24 h: lo que se borre aquí también se puede «Restablecer»
do $$
begin
  if to_regproc('public.papelera_guarda') is not null then
    drop trigger if exists papelera on public.ind_jugadores;
    create trigger papelera before delete on public.ind_jugadores
      for each row execute function public.papelera_guarda();
    drop trigger if exists papelera on public.ind_partidos;
    create trigger papelera before delete on public.ind_partidos
      for each row execute function public.papelera_guarda();
  end if;
end $$;

create or replace function public.papelera_inserta(t text, f jsonb)
returns int language plpgsql security definer set search_path = public as $$
declare k int;
begin
  if t <> all (array['equipos','futbol_personal_jugadores','futbol_personal_partidos',
    'entrenamientos','directos','circuitos','ejercicios_guardados','jugadas_guardadas',
    'ind_jugadores','ind_partidos']) then
    raise exception 'TABLA_NO_VALIDA';
  end if;
  execute format('insert into public.%I select * from jsonb_populate_record(null::public.%I, $1) on conflict do nothing', t, t)
    using f;
  get diagnostics k = row_count;
  return k;
end $$;
revoke all on function public.papelera_inserta(text, jsonb) from public, anon, authenticated;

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
       'entrenamientos','directos','circuitos','ejercicios_guardados','jugadas_guardadas',
       'ind_jugadores','ind_partidos'], p.tabla), p.id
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

-- 6) Copias de seguridad: también van los jugadores individuales
do $$
begin
  if to_regproc('public.copia_de') is not null then
    execute $f$
create or replace function public.copia_de(u uuid)
returns jsonb language plpgsql security definer set search_path = public as $b$
declare t text; d jsonb := '{}'::jsonb; x jsonb;
begin
  foreach t in array array['equipos','futbol_personal_jugadores','futbol_personal_partidos','entrenamientos',
    'directos','espacios','circuitos','ejercicios_guardados','jugadas_guardadas',
    'ind_jugadores','ind_partidos'] loop
    if to_regclass('public.' || t) is null then continue; end if;
    execute format('select coalesce(jsonb_agg(to_jsonb(z)), ''[]''::jsonb) from public.%I z where owner_id = $1', t)
      into x using u;
    d := d || jsonb_build_object(t, x);
  end loop;
  return jsonb_build_object('app', 'Mi Fútbol JV32', 'tipo', 'copia-usuario', 'formato', 1, 'uid', u,
    'email', (select email from auth.users where id = u), 'fecha', now(), 'datos', d);
end $b$;
$f$;
    revoke all on function public.copia_de(uuid) from public, anon, authenticated;
  end if;
  if to_regproc('public.copia_datos') is not null then
    execute $f$
create or replace function public.copia_datos()
returns jsonb language plpgsql security definer set search_path = public as $b$
declare t text; d jsonb := '{}'::jsonb; r jsonb := '{}'::jsonb; x jsonb;
begin
  foreach t in array array['perfiles','equipos','futbol_personal_jugadores','futbol_personal_partidos',
    'entrenamientos','directos','espacios','espacio_respuestas','espacio_esfuerzos',
    'circuitos','ejercicios_guardados','jugadas_guardadas','jugadas_publicas',
    'ind_jugadores','ind_partidos',
    'clubes','club_miembros','codigos_promo','codigos_canjeados','testers_pro','dispositivos'] loop
    if to_regclass('public.' || t) is null then continue; end if;
    execute format('select coalesce(jsonb_agg(to_jsonb(z)), ''[]''::jsonb) from public.%I z', t) into x;
    d := d || jsonb_build_object(t, x);
    r := r || jsonb_build_object(t, jsonb_array_length(x));
  end loop;
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'email', email, 'created_at', created_at)), '[]'::jsonb)
    into x from auth.users;
  d := d || jsonb_build_object('auth_users_referencia', x);
  r := r || jsonb_build_object('usuarios', jsonb_array_length(x));
  return jsonb_build_object(
    'clave', (select valor from public.ajustes_privados where clave = 'copia_clave'),
    'resend', (select valor from public.ajustes_privados where clave = 'resend_key'),
    'para', coalesce((select valor from public.ajustes_privados where clave = 'copia_email'), 'mifutboljv32@gmail.com'),
    'fecha', now(), 'resumen', r, 'datos', d);
end $b$;
$f$;
    revoke all on function public.copia_datos() from public, anon, authenticated;
    grant execute on function public.copia_datos() to service_role;
  end if;
end $$;

-- Comprobación: debe salir «ind_jugadores» y «ind_partidos», cada uno con su trigger papelera.
select t.table_name as listo,
       exists (select 1 from information_schema.triggers g
                where g.event_object_table = t.table_name and g.trigger_name = 'papelera') as papelera
  from information_schema.tables t
 where t.table_schema = 'public' and t.table_name in ('ind_jugadores', 'ind_partidos')
 order by 1;
