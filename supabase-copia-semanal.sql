-- =====================================================================
-- Copias de seguridad (v11.113). NO SE GUARDA NINGUNA COPIA EN SUPABASE.
-- A) Cada usuario elige en la app (Mi cuenta › 💾 Copia de seguridad) cómo
--    quiere su copia: «A mi correo» (le llega sola cada domingo, con sus datos
--    en un archivo .json), «En este móvil» o «En Google Drive» (el domingo la
--    app se lo recuerda y la hace con un toque). Con «Recuperar desde una
--    copia» vuelve a meter lo que le falte, sin pisar nada.
--    En perfiles solo se apuntan 3 datos pequeños: la opción, cuándo hizo la
--    última copia y si ha pedido una por correo ahora.
-- B) Copia general para Javi: cada domingo a las 03:00 UTC llega a
--    mifutboljv32@gmail.com la copia de todo (.json.gz). Solo en el correo.
-- La función «copia-semanal» (edge function) hace los envíos.
-- Se puede ejecutar varias veces sin problema.
-- =====================================================================

-- Si se pegó la versión anterior (v11.112, que guardaba 6 copias dentro), se quita
select cron.unschedule('copia-semanal') where exists (select 1 from cron.job where jobname = 'copia-semanal');
drop schema if exists copias cascade;
drop function if exists public.copia_para_enviar();

-- Tablas que se copian (los datos de los entrenadores, clubes y planes).
-- auth.users no se puede restaurar (contraseñas): solo va id y email de referencia.
-- 1) Para la función «copia-semanal»: lee los datos al momento (no guarda nada)
create or replace function public.copia_datos()
returns jsonb language plpgsql security definer set search_path = public as $$
declare t text; d jsonb := '{}'::jsonb; r jsonb := '{}'::jsonb; x jsonb;
begin
  foreach t in array array['perfiles','equipos','futbol_personal_jugadores','futbol_personal_partidos',
    'entrenamientos','directos','espacios','espacio_respuestas','espacio_esfuerzos',
    'circuitos','ejercicios_guardados','jugadas_guardadas','jugadas_publicas',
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
end $$;
revoke all on function public.copia_datos() from public, anon, authenticated;
grant execute on function public.copia_datos() to service_role;

-- Solo la clave y el correo (para comprobar quién llama antes de leer nada)
create or replace function public.copia_datos_clave()
returns jsonb language sql security definer set search_path = public as $$
  select jsonb_build_object(
    'clave', (select valor from public.ajustes_privados where clave = 'copia_clave'),
    'resend', (select valor from public.ajustes_privados where clave = 'resend_key'))
$$;
revoke all on function public.copia_datos_clave() from public, anon, authenticated;
grant execute on function public.copia_datos_clave() to service_role;

-- Clave interna para que solo la base de datos pueda pedir el envío
insert into public.ajustes_privados (clave, valor)
values ('copia_clave', encode(gen_random_bytes(24), 'hex'))
on conflict (clave) do nothing;

-- 2) Pedir la copia por email
create or replace function public.copia_pedir()
returns bigint language plpgsql security definer set search_path = public as $$
declare k text;
begin
  select valor into k from public.ajustes_privados where clave = 'copia_clave';
  return net.http_post(
    url := 'https://zsbygyahqtgxfvofplbl.supabase.co/functions/v1/copia-semanal',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-copia-clave', k),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000);
end $$;
revoke all on function public.copia_pedir() from public, anon, authenticated;

create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule('copia-semanal', '0 3 * * 0', 'select public.copia_pedir()');

-- Primera copia ahora mismo (llega por email en 1-2 minutos)
select public.copia_pedir();


-- =====================================================================
-- A) Copia de cada usuario
-- =====================================================================
alter table public.perfiles add column if not exists copia_modo text;      -- correo / movil / drive
alter table public.perfiles add column if not exists copia_ultima timestamptz;
alter table public.perfiles add column if not exists copia_pedida timestamptz;

-- Los datos de un usuario, en el mismo formato que la copia que hace la app
create or replace function public.copia_de(u uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare t text; d jsonb := '{}'::jsonb; x jsonb;
begin
  foreach t in array array['equipos','futbol_personal_jugadores','futbol_personal_partidos','entrenamientos',
    'directos','espacios','circuitos','ejercicios_guardados','jugadas_guardadas'] loop
    if to_regclass('public.' || t) is null then continue; end if;
    execute format('select coalesce(jsonb_agg(to_jsonb(z)), ''[]''::jsonb) from public.%I z where owner_id = $1', t)
      into x using u;
    d := d || jsonb_build_object(t, x);
  end loop;
  return jsonb_build_object('app', 'Mi Fútbol JV32', 'tipo', 'copia-usuario', 'formato', 1, 'uid', u,
    'email', (select email from auth.users where id = u), 'fecha', now(), 'datos', d);
end $$;
revoke all on function public.copia_de(uuid) from public, anon, authenticated;

-- El usuario elige su opción (o '' para ninguna)
create or replace function public.copia_config(p_modo text)
returns text language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'SIN_SESION'; end if;
  if coalesce(p_modo, '') not in ('', 'correo', 'movil', 'drive') then raise exception 'MODO_NO_VALIDO'; end if;
  update public.perfiles set copia_modo = nullif(p_modo, '') where id = auth.uid();
  return p_modo;
end $$;
revoke all on function public.copia_config(text) from public, anon;
grant execute on function public.copia_config(text) to authenticated;

-- El usuario ha hecho su copia en el móvil o en Drive (para no recordárselo en otro dispositivo)
create or replace function public.copia_hecha()
returns timestamptz language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'SIN_SESION'; end if;
  update public.perfiles set copia_ultima = now() where id = auth.uid();
  return now();
end $$;
revoke all on function public.copia_hecha() from public, anon;
grant execute on function public.copia_hecha() to authenticated;

-- «Mandármela al correo ahora» (como mucho una vez cada hora)
create or replace function public.copia_correo_ya()
returns timestamptz language plpgsql security definer set search_path = public as $$
declare p timestamptz;
begin
  if auth.uid() is null then raise exception 'SIN_SESION'; end if;
  select copia_pedida into p from public.perfiles where id = auth.uid();
  if p is not null and p > now() - interval '1 hour' then raise exception 'COPIA_ESPERA'; end if;
  update public.perfiles set copia_pedida = now() where id = auth.uid();
  perform public.copia_tick();
  return now();
end $$;

-- Quién tiene que recibir su copia por correo ahora. Tope de 70 al día por el plan gratis de Resend (100/día).
create or replace function public.copia_pendientes(p_max int)
returns jsonb language plpgsql security definer set search_path = public as $$
declare hoy int; r jsonb;
begin
  select count(*) into hoy from public.perfiles
   where copia_ultima >= date_trunc('day', now()) and copia_modo = 'correo';
  with q as (
    select p.id, u.email from public.perfiles p join auth.users u on u.id = p.id
     where u.email is not null and (
       (p.copia_pedida is not null and p.copia_pedida > now() - interval '1 day' and (p.copia_ultima is null or p.copia_ultima < p.copia_pedida))
       or (p.copia_modo = 'correo' and extract(dow from now() at time zone 'Europe/Madrid') = 0
           and (p.copia_ultima is null or p.copia_ultima < now() - interval '5 days')))
     order by p.copia_pedida nulls last, p.copia_ultima nulls first
     limit greatest(0, least(p_max, 70 - hoy)))
  select coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'email', q.email, 'copia', public.copia_de(q.id))), '[]'::jsonb)
    into r from q;
  return r;
end $$;
revoke all on function public.copia_pendientes(int) from public, anon, authenticated;
grant execute on function public.copia_pendientes(int) to service_role;

create or replace function public.copia_enviada(p_ids uuid[])
returns void language sql security definer set search_path = public as $$
  update public.perfiles set copia_ultima = now(), copia_pedida = null where id = any (p_ids)
$$;
revoke all on function public.copia_enviada(uuid[]) from public, anon, authenticated;
grant execute on function public.copia_enviada(uuid[]) to service_role;

-- Cada 10 minutos: si hay alguien esperando su copia, se avisa a la función (si no, no hace nada)
create or replace function public.copia_tick()
returns void language plpgsql security definer set search_path = public as $$
declare k text;
begin
  if not exists (select 1 from public.perfiles p
     where (p.copia_pedida is not null and p.copia_pedida > now() - interval '1 day' and (p.copia_ultima is null or p.copia_ultima < p.copia_pedida))
        or (p.copia_modo = 'correo' and extract(dow from now() at time zone 'Europe/Madrid') = 0
            and (p.copia_ultima is null or p.copia_ultima < now() - interval '5 days'))) then
    return;
  end if;
  select valor into k from public.ajustes_privados where clave = 'copia_clave';
  perform net.http_post(
    url := 'https://zsbygyahqtgxfvofplbl.supabase.co/functions/v1/copia-semanal',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-copia-clave', k),
    body := '{"modo":"usuarios"}'::jsonb,
    timeout_milliseconds := 60000);
end $$;
revoke all on function public.copia_tick() from public, anon, authenticated;
revoke all on function public.copia_correo_ya() from public, anon;
grant execute on function public.copia_correo_ya() to authenticated;

select cron.unschedule('copia-usuarios') where exists (select 1 from cron.job where jobname = 'copia-usuarios');
select cron.schedule('copia-usuarios', '*/10 * * * *', 'select public.copia_tick()');

-- Comprobación: debe salir «copias listas»
select 'copias listas' as estado
 where exists (select 1 from cron.job where jobname = 'copia-semanal')
   and exists (select 1 from cron.job where jobname = 'copia-usuarios')
   and exists (select 1 from information_schema.columns where table_name = 'perfiles' and column_name = 'copia_modo');
