-- =====================================================================
-- Copia de seguridad semanal (v11.112)
-- Supabase en plan gratis NO hace copias. Esto hace una cada semana, gratis:
--   1) Cada domingo a las 03:00 UTC (04:00 en invierno, 05:00 en verano en
--      España) guarda una foto de todos los datos de los entrenadores dentro
--      de la propia base de datos (esquema «copias», que la app no ve).
--      Se guardan las 6 últimas semanas; las más viejas se borran solas.
--   2) Justo después, la función «copia-semanal» manda esa copia comprimida
--      por email (archivo .json.gz) a mifutboljv32@gmail.com, para tenerla
--      también FUERA de Supabase por si algún día se perdiera el proyecto.
-- Restaurar (lo hace Claude con SQL, la app no cambia):
--   select * from copias.lista();                                 -- qué copias hay
--   select copias.restaurar_equipo('<id del equipo>');            -- un equipo entero
--   select copias.restaurar_cuenta('<id del usuario>');           -- todo de un usuario
--   (con un 2.º dato, el nº de copia de copias.lista(); si no, la más reciente)
--   Solo vuelve a meter lo que falta: nunca pisa ni borra lo que ya existe.
-- Se puede ejecutar varias veces sin problema.
-- =====================================================================

create schema if not exists copias;
revoke all on schema copias from public, anon, authenticated;

create table if not exists copias.semanal (
  id bigint generated always as identity primary key,
  creada timestamptz not null default now(),
  resumen jsonb not null,
  datos jsonb not null
);
revoke all on copias.semanal from public, anon, authenticated;

-- Tablas que se copian (los datos de los entrenadores, clubes y planes).
-- auth.users no se puede restaurar desde aquí (contraseñas): solo se guarda id y email de referencia.
create or replace function copias.tablas()
returns text[] language sql immutable as $$
  select array['perfiles','equipos','futbol_personal_jugadores','futbol_personal_partidos',
    'entrenamientos','directos','espacios','espacio_respuestas','espacio_esfuerzos',
    'circuitos','ejercicios_guardados','jugadas_guardadas','jugadas_publicas',
    'clubes','club_miembros','codigos_promo','codigos_canjeados','testers_pro','dispositivos']
$$;

-- 1) Hacer la copia
create or replace function copias.hacer_copia()
returns bigint language plpgsql security definer set search_path = public, copias as $$
declare t text; d jsonb := '{}'::jsonb; r jsonb := '{}'::jsonb; x jsonb; n int; nid bigint;
begin
  foreach t in array copias.tablas() loop
    if to_regclass('public.' || t) is null then continue; end if;
    execute format('select coalesce(jsonb_agg(to_jsonb(z)), ''[]''::jsonb) from public.%I z', t) into x;
    n := jsonb_array_length(x);
    d := d || jsonb_build_object(t, x);
    r := r || jsonb_build_object(t, n);
  end loop;
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'email', email, 'created_at', created_at)), '[]'::jsonb)
    into x from auth.users;
  d := d || jsonb_build_object('auth_users_referencia', x);
  r := r || jsonb_build_object('usuarios', jsonb_array_length(x));
  insert into copias.semanal (resumen, datos) values (r, d) returning id into nid;
  -- Guardar solo las 6 últimas
  delete from copias.semanal where id not in (select id from copias.semanal order by id desc limit 6);
  return nid;
end $$;
revoke all on function copias.hacer_copia() from public, anon, authenticated;

-- 2) Ver las copias que hay
create or replace function copias.lista()
returns table (copia bigint, fecha timestamptz, resumen jsonb, tamano text)
language sql security definer set search_path = copias as $$
  select id, creada, resumen, pg_size_pretty(pg_column_size(datos)::bigint) from copias.semanal order by id desc
$$;
revoke all on function copias.lista() from public, anon, authenticated;

-- Mete de vuelta las filas de una tabla que cumplan el filtro (sin pisar nada)
create or replace function copias.mete(p_copia bigint, t text, filtro text)
returns int language plpgsql security definer set search_path = public, copias as $$
declare k int;
begin
  if not (t = any (copias.tablas())) then raise exception 'TABLA_NO_VALIDA'; end if;
  execute format(
    'insert into public.%I select (jsonb_populate_record(null::public.%I, f)).* '
    'from copias.semanal s, jsonb_array_elements(s.datos->%L) f where s.id = $1 and (%s) '
    'on conflict do nothing', t, t, t, filtro) using p_copia;
  get diagnostics k = row_count;
  return k;
end $$;
revoke all on function copias.mete(bigint, text, text) from public, anon, authenticated;

-- 3) Restaurar un equipo entero (equipo, jugadores, partidos, entrenos, directos, enlace del equipo)
create or replace function copias.restaurar_equipo(p_equipo uuid, p_copia bigint default null)
returns jsonb language plpgsql security definer set search_path = public, copias as $$
declare c bigint := coalesce(p_copia, (select max(id) from copias.semanal)); e text := quote_literal(p_equipo::text);
  r jsonb := '{}'::jsonb;
begin
  if c is null then raise exception 'NO_HAY_COPIAS'; end if;
  r := r || jsonb_build_object('equipos', copias.mete(c, 'equipos', 'f->>''id'' = ' || e));
  r := r || jsonb_build_object('jugadores', copias.mete(c, 'futbol_personal_jugadores', 'f->>''equipo_id'' = ' || e));
  r := r || jsonb_build_object('partidos', copias.mete(c, 'futbol_personal_partidos', 'f->>''equipo_id'' = ' || e));
  r := r || jsonb_build_object('entrenos', copias.mete(c, 'entrenamientos', 'f->>''equipo_id'' = ' || e));
  r := r || jsonb_build_object('directos', copias.mete(c, 'directos',
    'f->>''partido_id'' in (select p->>''id'' from jsonb_array_elements(s.datos->''futbol_personal_partidos'') p where p->>''equipo_id'' = ' || e || ')'));
  r := r || jsonb_build_object('espacios', copias.mete(c, 'espacios', 'f->>''equipo_id'' = ' || e));
  return r || jsonb_build_object('copia', c);
end $$;
revoke all on function copias.restaurar_equipo(uuid, bigint) from public, anon, authenticated;

-- 4) Restaurar todo lo de un usuario (si su cuenta sigue existiendo)
create or replace function copias.restaurar_cuenta(p_usuario uuid, p_copia bigint default null)
returns jsonb language plpgsql security definer set search_path = public, copias as $$
declare c bigint := coalesce(p_copia, (select max(id) from copias.semanal)); u text := quote_literal(p_usuario::text);
  r jsonb := '{}'::jsonb; t text;
begin
  if c is null then raise exception 'NO_HAY_COPIAS'; end if;
  if not exists (select 1 from auth.users where id = p_usuario) then raise exception 'LA_CUENTA_NO_EXISTE'; end if;
  r := r || jsonb_build_object('perfiles', copias.mete(c, 'perfiles', 'f->>''id'' = ' || u));
  -- Primero los equipos (los demás dependen de ellos)
  foreach t in array array['equipos','futbol_personal_jugadores','futbol_personal_partidos','entrenamientos',
    'directos','espacios','circuitos','ejercicios_guardados','jugadas_guardadas','jugadas_publicas'] loop
    r := r || jsonb_build_object(t, copias.mete(c, t, 'f->>''owner_id'' = ' || u));
  end loop;
  r := r || jsonb_build_object('espacio_respuestas', copias.mete(c, 'espacio_respuestas',
    'f->>''espacio_id'' in (select p->>''id'' from jsonb_array_elements(s.datos->''espacios'') p where p->>''owner_id'' = ' || u || ')'));
  r := r || jsonb_build_object('espacio_esfuerzos', copias.mete(c, 'espacio_esfuerzos',
    'f->>''espacio_id'' in (select p->>''id'' from jsonb_array_elements(s.datos->''espacios'') p where p->>''owner_id'' = ' || u || ')'));
  return r || jsonb_build_object('copia', c);
end $$;
revoke all on function copias.restaurar_cuenta(uuid, bigint) from public, anon, authenticated;

-- 5) Para la función «copia-semanal»: le da la última copia y lo necesario para mandarla
create or replace function public.copia_para_enviar()
returns jsonb language sql security definer set search_path = public, copias as $$
  select jsonb_build_object(
    'clave', (select valor from public.ajustes_privados where clave = 'copia_clave'),
    'resend', (select valor from public.ajustes_privados where clave = 'resend_key'),
    'para', coalesce((select valor from public.ajustes_privados where clave = 'copia_email'), 'mifutboljv32@gmail.com'),
    'copia', s.id, 'fecha', s.creada, 'resumen', s.resumen, 'datos', s.datos)
  from copias.semanal s order by s.id desc limit 1
$$;
revoke all on function public.copia_para_enviar() from public, anon, authenticated;
grant execute on function public.copia_para_enviar() to service_role;

-- Clave interna para que solo la base de datos pueda pedir el envío
insert into public.ajustes_privados (clave, valor)
values ('copia_clave', encode(gen_random_bytes(24), 'hex'))
on conflict (clave) do nothing;

-- 6) Hacer la copia y pedir que se mande por email
create or replace function copias.semanal_completa()
returns bigint language plpgsql security definer set search_path = public, copias as $$
declare k text;
begin
  perform copias.hacer_copia();
  select valor into k from public.ajustes_privados where clave = 'copia_clave';
  return net.http_post(
    url := 'https://zsbygyahqtgxfvofplbl.supabase.co/functions/v1/copia-semanal',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-copia-clave', k),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000);
end $$;
revoke all on function copias.semanal_completa() from public, anon, authenticated;

create extension if not exists pg_cron with schema pg_catalog;
select cron.unschedule('copia-semanal') where exists (select 1 from cron.job where jobname = 'copia-semanal');
select cron.schedule('copia-semanal', '0 3 * * 0', 'select copias.semanal_completa()');

-- Primera copia ahora mismo (y su email), para comprobar que todo va
select copias.semanal_completa();

-- Comprobación: debe salir «copia lista» con el número de filas de cada tabla
select 'copia lista' as estado, resumen from copias.semanal order by id desc limit 1;
