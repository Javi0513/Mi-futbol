-- =====================================================================
-- Mi Fútbol JV32 · AVISOS AL MÓVIL (notificaciones push) · v11.88
-- Ejecutar en Supabase → SQL Editor. Se puede repetir sin riesgo.
--
-- Quién recibe qué:
--   · Jugadores y familias (desde el enlace del equipo, sin cuenta):
--       📋 convocatoria nueva o cambiada  · 🔴 empieza el partido en directo
--       ⏰ recordatorio la tarde antes: entreno o partido mañana (Pro)
--   · Familias con el enlace del directo: 🔴 empieza el partido
--   · Entrenador (Pro): quién dice «Voy» / «No puedo ir» + entreno/partido mañana
-- Plan gratis: 4 avisos al mes a jugadores y familias (convocatorias y directos).
-- Plan Pro: todo, sin límite.
--
-- Cómo funciona: los cambios dejan un aviso en la cola (push_cola). Cada minuto,
-- si hay alguno listo, se llama a la función «push-avisos», que lo manda a cada móvil.
-- Las claves para mandar avisos (VAPID) las crea la propia función la primera vez.
-- =====================================================================

-- 0) Clave interna entre la base de datos y la función (se crea sola, no hay que tocarla)
insert into public.ajustes_privados (clave, valor)
values ('push_clave', encode(gen_random_bytes(24), 'hex'))
on conflict (clave) do nothing;

-- 1) Móviles que quieren avisos. tipo: 'equipo' (ref = enlace del equipo),
--    'directo' (ref = enlace del directo) o 'entrenador' (ref = id del entrenador).
create table if not exists public.push_subs (
  id bigint generated always as identity primary key,
  endpoint text not null check (char_length(endpoint) between 10 and 1000 and endpoint like 'https://%'),
  p256dh text not null check (char_length(p256dh) between 20 and 200),
  auth text not null check (char_length(auth) between 8 and 100),
  tipo text not null check (tipo in ('equipo','directo','entrenador')),
  ref uuid not null,
  jugador_id text not null default '' check (char_length(jugador_id) <= 64),
  creado timestamptz not null default now(),
  unique (endpoint, tipo, ref)
);
create index if not exists push_subs_ref_idx on public.push_subs (tipo, ref);
alter table public.push_subs enable row level security;
revoke all on public.push_subs from anon, authenticated;

-- 2) Cola de avisos por mandar
create table if not exists public.push_cola (
  clave text primary key,
  tipo text not null check (tipo in ('conv','directo','resp','manana','entrenador')),
  owner_id uuid not null,
  ref uuid,
  extra jsonb not null default '{}'::jsonb,
  enviar_a timestamptz not null default now(),
  enviado timestamptz,
  creado timestamptz not null default now()
);
create index if not exists push_cola_listos_idx on public.push_cola (enviar_a) where enviado is null;
alter table public.push_cola enable row level security;
revoke all on public.push_cola from anon, authenticated;

-- 3) Avisos gastados cada mes (plan gratis: 4 a jugadores y familias)
create table if not exists public.push_uso (
  owner_id uuid not null references auth.users(id) on delete cascade,
  mes text not null,
  n int not null default 0,
  primary key (owner_id, mes)
);
alter table public.push_uso enable row level security;
revoke all on public.push_uso from anon, authenticated;

create or replace function public.push_limite_gratis() returns int language sql immutable as $$ select 4 $$;
create or replace function public.push_mes() returns text language sql stable as $$
  select to_char(now() at time zone 'Europe/Madrid', 'YYYY-MM') $$;

-- 4) Clave pública para suscribirse (la lee cualquiera, es pública)
create or replace function public.push_clave_publica()
returns text language sql stable security definer set search_path = public as $$
  select valor from public.ajustes_privados where clave = 'push_vapid_pub';
$$;
revoke all on function public.push_clave_publica() from public;
grant execute on function public.push_clave_publica() to anon, authenticated;

-- 5) Activar avisos en este móvil
create or replace function public.push_alta(p_tipo text, p_ref uuid, p_endpoint text, p_p256dh text, p_auth text, p_jugador text default '')
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare d jsonb; n int;
begin
  p_jugador := coalesce(p_jugador, '');
  if p_endpoint is null or p_endpoint not like 'https://%' then raise exception 'Suscripción no válida'; end if;
  if p_tipo = 'equipo' then
    select datos into d from public.espacios where id = p_ref;
    if d is null then raise exception 'Este enlace no existe'; end if;
    if p_jugador <> '' and not exists (select 1 from jsonb_array_elements(coalesce(d->'jugadores', '[]'::jsonb)) x where x->>'id' = p_jugador) then
      p_jugador := '';
    end if;
  elsif p_tipo = 'directo' then
    if not exists (select 1 from public.directos where id = p_ref) then raise exception 'Este directo no existe'; end if;
  elsif p_tipo = 'entrenador' then
    if auth.uid() is null or auth.uid() <> p_ref then raise exception 'Entra con tu cuenta'; end if;
  else
    raise exception 'Tipo no válido';
  end if;
  select count(*) into n from public.push_subs where tipo = p_tipo and ref = p_ref;
  if n >= 500 then raise exception 'Demasiados móviles con avisos en este enlace'; end if;
  insert into public.push_subs (endpoint, p256dh, auth, tipo, ref, jugador_id)
  values (p_endpoint, p_p256dh, p_auth, p_tipo, p_ref, p_jugador)
  on conflict (endpoint, tipo, ref) do update
    set p256dh = excluded.p256dh, auth = excluded.auth, jugador_id = excluded.jugador_id, creado = now();
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.push_alta(text, uuid, text, text, text, text) from public;
grant execute on function public.push_alta(text, uuid, text, text, text, text) to anon, authenticated;

-- 6) Quitar avisos (p_tipo null = todos los de este móvil)
create or replace function public.push_baja(p_endpoint text, p_tipo text default null, p_ref uuid default null)
returns jsonb language sql volatile security definer set search_path = public as $$
  delete from public.push_subs
   where endpoint = p_endpoint and (p_tipo is null or tipo = p_tipo) and (p_ref is null or ref = p_ref);
  select jsonb_build_object('ok', true);
$$;
revoke all on function public.push_baja(text, text, uuid) from public;
grant execute on function public.push_baja(text, text, uuid) to anon, authenticated;

-- 7) ¿Este móvil tiene avisos? (para pintar el botón)
create or replace function public.push_mios(p_endpoint text)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('tipo', tipo, 'ref', ref, 'j', jugador_id)), '[]'::jsonb)
    from public.push_subs where endpoint = p_endpoint;
$$;
revoke all on function public.push_mios(text) from public;
grant execute on function public.push_mios(text) to anon, authenticated;

-- 8) Para el entrenador: cuántos móviles tiene cada enlace y cuántos avisos lleva este mes
create or replace function public.push_resumen()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'usados', coalesce((select n from public.push_uso where owner_id = auth.uid() and mes = public.push_mes()), 0),
    'limite', public.push_limite_gratis(),
    'equipos', coalesce((select jsonb_object_agg(e.id, (select count(*) from public.push_subs s where s.tipo = 'equipo' and s.ref = e.id))
                           from public.espacios e where e.owner_id = auth.uid()), '{}'::jsonb),
    'yo', (select count(*) from public.push_subs where tipo = 'entrenador' and ref = auth.uid()));
$$;
revoke all on function public.push_resumen() from public, anon;
grant execute on function public.push_resumen() to authenticated;

-- 9) Llamar a la función que manda los avisos (si hay alguno listo)
create or replace function public.push_tick()
returns void language plpgsql security definer set search_path = public as $$
declare k text;
begin
  if not exists (select 1 from public.push_cola where enviado is null and enviar_a <= now()) then return; end if;
  select valor into k from public.ajustes_privados where clave = 'push_clave';
  perform net.http_post(
    url := 'https://zsbygyahqtgxfvofplbl.supabase.co/functions/v1/push-avisos',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-clave', k),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000);
end $$;
revoke all on function public.push_tick() from public, anon, authenticated;

-- 10) Convocatoria nueva o cambiada (el entrenador la sube al enlace del equipo).
--     Espera 2 minutos sin cambios antes de avisar, para no mandar un aviso por cada letra.
create or replace function public.push_conv_trigger()
returns trigger language plpgsql security definer set search_path = public as $$
declare p jsonb := new.datos->'partido'; o jsonb := old.datos->'partido'; nuevo boolean;
begin
  if p is null or jsonb_typeof(p) <> 'object' then return new; end if;
  if p is not distinct from o then return new; end if;
  if (new.datos->>'avisos') = 'false' then return new; end if;
  if not exists (select 1 from public.push_subs where tipo = 'equipo' and ref = new.id) then return new; end if;
  nuevo := o is null or jsonb_typeof(o) <> 'object' or (o->>'ref') is distinct from (p->>'ref');
  insert into public.push_cola (clave, tipo, owner_id, ref, extra, enviar_a)
  values ('conv:' || new.id, 'conv', new.owner_id, new.id, jsonb_build_object('nuevo', nuevo), now() + interval '2 minutes')
  on conflict (clave) do update
    set enviar_a = excluded.enviar_a,
        extra = jsonb_build_object('nuevo', coalesce((push_cola.extra->>'nuevo')::boolean, false) or nuevo)
    where push_cola.enviado is null;
  return new;
end $$;
revoke all on function public.push_conv_trigger() from public, anon, authenticated;
drop trigger if exists push_conv on public.espacios;
create trigger push_conv after update of datos on public.espacios
  for each row execute function public.push_conv_trigger();

-- 11) Empieza un partido en directo: aviso al momento (una vez por partido)
create or replace function public.push_directo_trigger()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.estado <> '1T' then return new; end if;
  if tg_op = 'UPDATE' and old.estado <> 'pre' then return new; end if;
  insert into public.push_cola (clave, tipo, owner_id, ref, enviar_a)
  values ('dir:' || new.id, 'directo', new.owner_id, new.id, now())
  on conflict (clave) do nothing;
  if found then
    begin
      perform public.push_tick();
    exception when others then null;  -- si falla, lo manda el reloj del minuto
    end;
  end if;
  return new;
end $$;
revoke all on function public.push_directo_trigger() from public, anon, authenticated;
drop trigger if exists push_directo on public.directos;
create trigger push_directo after insert or update of estado on public.directos
  for each row execute function public.push_directo_trigger();

-- 12) Un jugador contesta «Voy» / «No puedo ir»: aviso al entrenador (Pro), juntando
--     las respuestas de 3 minutos en un solo aviso.
create or replace function public.push_resp_trigger()
returns trigger language plpgsql security definer set search_path = public as $$
declare dueno uuid;
begin
  if tg_op = 'UPDATE' and old.estado = new.estado and old.motivo = new.motivo then return new; end if;
  select owner_id into dueno from public.espacios where id = new.espacio_id;
  if dueno is null or not exists (select 1 from public.push_subs where tipo = 'entrenador' and ref = dueno) then return new; end if;
  insert into public.push_cola (clave, tipo, owner_id, ref, extra, enviar_a)
  values ('resp:' || new.espacio_id, 'resp', dueno, new.espacio_id, jsonb_build_object('desde', now()), now() + interval '3 minutes')
  on conflict (clave) do update
    set enviar_a = least(now() + interval '3 minutes', push_cola.creado + interval '10 minutes')
    where push_cola.enviado is null;
  return new;
end $$;
revoke all on function public.push_resp_trigger() from public, anon, authenticated;
drop trigger if exists push_resp on public.espacio_respuestas;
create trigger push_resp after insert or update on public.espacio_respuestas
  for each row execute function public.push_resp_trigger();

-- 13) La tarde antes (18:00 en España): entreno o partido mañana.
create or replace function public.push_manana()
returns void language plpgsql security definer set search_path = public as $$
declare m date := (now() at time zone 'Europe/Madrid')::date + 1;
begin
  -- Jugadores y familias (enlace del equipo con móviles apuntados)
  insert into public.push_cola (clave, tipo, owner_id, ref, extra)
  select 'man:' || e.id || ':' || m, 'manana', e.owner_id, e.id, jsonb_build_object('fecha', m)
    from public.espacios e
   where (e.datos->>'avisos') is distinct from 'false'
     and exists (select 1 from public.push_subs s where s.tipo = 'equipo' and s.ref = e.id)
     and (e.datos->'partido'->>'fecha' = m::text
          or exists (select 1 from jsonb_array_elements(case when jsonb_typeof(e.datos->'entrenos') = 'array' then e.datos->'entrenos' else '[]'::jsonb end) t where t->>'fecha' = m::text))
  on conflict (clave) do nothing;
  -- Entrenadores con avisos
  insert into public.push_cola (clave, tipo, owner_id, ref, extra)
  select 'ent:' || u.ref || ':' || m, 'entrenador', u.ref, u.ref, jsonb_build_object('fecha', m)
    from (select distinct ref from public.push_subs where tipo = 'entrenador') u
   where exists (select 1 from public.entrenamientos t where t.owner_id = u.ref and t.fecha = m)
      or exists (select 1 from public.futbol_personal_partidos p where p.owner_id = u.ref and p.fecha = m)
  on conflict (clave) do nothing;
  -- Limpieza: avisos ya mandados y suscripciones de directos de hace más de 3 días
  delete from public.push_cola where enviado < now() - interval '3 days';
  delete from public.push_cola where enviado is null and creado < now() - interval '2 days';
  delete from public.push_subs s where s.tipo = 'directo'
     and not exists (select 1 from public.directos d where d.id = s.ref and d.actualizado > now() - interval '3 days');
  delete from public.push_subs s where s.tipo = 'equipo' and not exists (select 1 from public.espacios e where e.id = s.ref);
end $$;
revoke all on function public.push_manana() from public, anon, authenticated;

-- 14) Textos de los avisos
create or replace function public.push_dia(f date)
returns text language sql immutable as $$
  select (array['domingo','lunes','martes','miércoles','jueves','viernes','sábado'])[extract(dow from f)::int + 1]
         || ' ' || extract(day from f)::int || ' '
         || (array['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'])[extract(month from f)::int];
$$;
create or replace function public.push_une(variadic t text[])
returns text language sql immutable as $$
  select coalesce(string_agg(x, ' · '), '') from unnest(t) x where coalesce(x, '') <> '';
$$;

-- Móviles que reciben el aviso de un directo: los del enlace del directo y los del
-- enlace del equipo de ese partido (sin repetir móvil)
create or replace function public.push_dest_directo(p_dir uuid)
returns setof public.push_subs language sql stable security definer set search_path = public as $$
  select distinct on (ps.endpoint) ps.* from public.push_subs ps
   where (ps.tipo = 'directo' and ps.ref = p_dir)
      or (ps.tipo = 'equipo' and ps.ref in (
            select e.id from public.directos x
              join public.espacios e on e.owner_id = x.owner_id and e.modalidad = x.modalidad
              left join public.futbol_personal_partidos pp on pp.id::text = x.partido_id
             where x.id = p_dir and e.equipo_id = coalesce(pp.equipo_id::text, '')
               and (e.datos->>'avisos') is distinct from 'false'))
   order by ps.endpoint, ps.tipo;
$$;
revoke all on function public.push_dest_directo(uuid) from public, anon, authenticated;

-- 15) La función «push-avisos» pide los avisos listos. Devuelve un aviso por móvil.
--     Aquí se aplican el plan (gratis/Pro) y el límite del mes.
create or replace function public.push_preparar(p_max int default 30)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  c record; d jsonb; p jsonb; t jsonb; pro boolean; out jsonb := '[]'::jsonb; s record;
  eq text; tit text; cue text; url text; tag text; usados int; dest int; m date; txt text;
begin
  for c in select * from public.push_cola where enviado is null and enviar_a <= now()
            order by enviar_a limit greatest(1, least(p_max, 100)) for update skip locked loop
    update public.push_cola set enviado = now() where clave = c.clave;
    select coalesce(plan, 'gratis') = 'pro' into pro from public.perfiles where id = c.owner_id;
    pro := coalesce(pro, false);
    dest := 0;

    if c.tipo = 'conv' then
      select datos into d from public.espacios where id = c.ref;
      p := d->'partido';
      delete from public.push_cola where clave = c.clave;  -- si vuelve a cambiar, otro aviso
      continue when d is null or p is null or jsonb_typeof(p) <> 'object' or (d->>'avisos') = 'false';
      select count(*) into dest from public.push_subs where tipo = 'equipo' and ref = c.ref;
      continue when dest = 0;
      if not pro then
        select coalesce(max(n), 0) into usados from public.push_uso where owner_id = c.owner_id and mes = public.push_mes();
        continue when usados >= public.push_limite_gratis();
      end if;
      eq := coalesce(nullif(d->>'equipo', ''), 'Mi equipo');
      tit := case when (c.extra->>'nuevo')::boolean then '📋 Convocatoria · ' else '📋 Convocatoria cambiada · ' end || eq;
      txt := public.push_une(
        case when coalesce(p->>'rival', '') <> '' then 'vs ' || (p->>'rival') end,
        case when coalesce(p->>'fecha', '') ~ '^\d{4}-\d{2}-\d{2}$' then public.push_dia((p->>'fecha')::date) end,
        case when coalesce(p->>'hora', '') <> '' then (p->>'hora') || ' h' end,
        case when coalesce(p->>'cita', '') <> '' then 'citación ' || (p->>'cita') end,
        nullif(p->>'lugar', ''));
      url := '/?equipo=' || c.ref;
      for s in select * from public.push_subs where tipo = 'equipo' and ref = c.ref loop
        cue := case
          when s.jugador_id = '' then txt
          when exists (select 1 from jsonb_array_elements_text(case when jsonb_typeof(p->'conv') = 'array' then p->'conv' else '[]'::jsonb end) x where x = s.jugador_id)
            then '✅ Estás convocado. ' || txt
          else 'Esta vez no estás convocado. ' || txt end;
        out := out || jsonb_build_object('clave', c.clave, 'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth,
                 'titulo', tit, 'texto', left(cue, 240), 'url', url, 'tag', 'conv-' || c.ref);
      end loop;

    elsif c.tipo = 'directo' then
      -- Móviles del enlace del directo + del enlace del equipo de ese partido
      select count(*) into dest from public.push_dest_directo(c.ref);
      continue when dest = 0;
      if not pro then
        select coalesce(max(n), 0) into usados from public.push_uso where owner_id = c.owner_id and mes = public.push_mes();
        continue when usados >= public.push_limite_gratis();
      end if;
      select '🔴 ¡Empieza el partido!', x.equipo || ' vs ' || coalesce(nullif(x.rival, ''), 'rival') || '. Síguelo en directo: marcador, goles y minuto a minuto.'
        into tit, txt from public.directos x where x.id = c.ref;
      continue when tit is null;
      url := '/?directo=' || c.ref;
      for s in select * from public.push_dest_directo(c.ref) loop
        out := out || jsonb_build_object('clave', c.clave, 'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth,
                 'titulo', tit, 'texto', txt, 'url', url, 'tag', 'dir-' || c.ref);
      end loop;

    elsif c.tipo = 'manana' then
      continue when not pro;  -- recordatorios: Pro
      select datos into d from public.espacios where id = c.ref;
      continue when d is null or (d->>'avisos') = 'false';
      m := (c.extra->>'fecha')::date;
      eq := coalesce(nullif(d->>'equipo', ''), 'Mi equipo');
      url := '/?equipo=' || c.ref;
      p := d->'partido';
      for s in select * from public.push_subs where tipo = 'equipo' and ref = c.ref loop
        -- Partido mañana: a los convocados (y a quien no ha elegido nombre)
        if p is not null and jsonb_typeof(p) = 'object' and p->>'fecha' = m::text
           and (s.jugador_id = '' or exists (select 1 from jsonb_array_elements_text(case when jsonb_typeof(p->'conv') = 'array' then p->'conv' else '[]'::jsonb end) x where x = s.jugador_id)) then
          out := out || jsonb_build_object('clave', c.clave, 'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth,
                   'titulo', '⚽ Mañana hay partido · ' || eq,
                   'texto', left(public.push_une(case when coalesce(p->>'rival', '') <> '' then 'vs ' || (p->>'rival') end,
                                   case when coalesce(p->>'hora', '') <> '' then (p->>'hora') || ' h' end,
                                   case when coalesce(p->>'cita', '') <> '' then 'citación ' || (p->>'cita') end,
                                   nullif(p->>'lugar', '')), 240),
                   'url', url, 'tag', 'pmn-' || c.ref);
        end if;
        -- Entreno mañana: a todos menos a los que ya dijeron que no pueden ir
        for t in select x from jsonb_array_elements(case when jsonb_typeof(d->'entrenos') = 'array' then d->'entrenos' else '[]'::jsonb end) x
                  where x->>'fecha' = m::text loop
          continue when s.jugador_id <> '' and exists (select 1 from public.espacio_respuestas r
                     where r.espacio_id = c.ref and r.tipo = 'entreno' and r.ref = t->>'id' and r.jugador_id = s.jugador_id and r.estado = 'no');
          out := out || jsonb_build_object('clave', c.clave, 'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth,
                   'titulo', '🏃 Mañana hay entreno · ' || eq,
                   'texto', left(coalesce(nullif(public.push_une(case when coalesce(t->>'hora', '') <> '' then 'a las ' || (t->>'hora') end,
                                   nullif(t->'lugar'->>'n', ''),
                                   case when coalesce(t->>'nota', '') <> '' then 'vamos a trabajar: ' || (t->>'nota') end), ''), 'Mira los detalles en el enlace del equipo.'), 240),
                   'url', url, 'tag', 'emn-' || (t->>'id'));
        end loop;
      end loop;

    elsif c.tipo = 'entrenador' then
      continue when not pro;
      m := (c.extra->>'fecha')::date;
      select push_une(
               (select case when count(*) = 1 then 'entreno' || coalesce(' a las ' || max(hora), '') when count(*) > 1 then count(*) || ' entrenos' end
                  from public.entrenamientos where owner_id = c.owner_id and fecha = m),
               (select string_agg('partido vs ' || coalesce(nullif(rival, ''), 'rival'), ' · ')
                  from public.futbol_personal_partidos where owner_id = c.owner_id and fecha = m))
        into txt;
      continue when coalesce(txt, '') = '';
      for s in select * from public.push_subs where tipo = 'entrenador' and ref = c.owner_id loop
        out := out || jsonb_build_object('clave', c.clave, 'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth,
                 'titulo', '⏰ Mañana tienes ' || split_part(txt, ' · ', 1) || case when txt like '% · %' then ' y más' else '' end,
                 'texto', left('Mañana (' || public.push_dia(m) || '): ' || txt || '.', 240), 'url', '/', 'tag', 'ent-' || m);
      end loop;

    elsif c.tipo = 'resp' then
      delete from public.push_cola where clave = c.clave;
      continue when not pro;
      select datos into d from public.espacios where id = c.ref;
      continue when d is null;
      select string_agg(
               coalesce((select j->>'n' from jsonb_array_elements(case when jsonb_typeof(d->'jugadores') = 'array' then d->'jugadores' else '[]'::jsonb end) j where j->>'id' = r.jugador_id limit 1), 'Un jugador')
               || case when r.estado = 'voy' then ' va' else ' no puede ir' end
               || case when r.tipo = 'partido' then ' al partido' else ' al entreno' || coalesce(' del ' || (
                    select public.push_dia((x->>'fecha')::date) from jsonb_array_elements(case when jsonb_typeof(d->'entrenos') = 'array' then d->'entrenos' else '[]'::jsonb end) x
                     where x->>'id' = r.ref and x->>'fecha' ~ '^\d{4}-\d{2}-\d{2}$' limit 1), '') end
               || case when r.estado = 'no' and r.motivo <> '' then ' (' || r.motivo || ')' else '' end,
               ' · ' order by r.estado, r.creado)
        into txt
        from public.espacio_respuestas r
       where r.espacio_id = c.ref and r.creado >= coalesce((c.extra->>'desde')::timestamptz, c.creado) - interval '5 seconds';
      continue when coalesce(txt, '') = '';
      for s in select * from public.push_subs where tipo = 'entrenador' and ref = c.owner_id loop
        out := out || jsonb_build_object('clave', c.clave, 'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth,
                 'titulo', '📣 Respuestas · ' || coalesce(nullif(d->>'equipo', ''), 'Mi equipo'),
                 'texto', left(txt, 240), 'url', '/', 'tag', 'resp-' || c.ref);
      end loop;
    end if;

    -- Plan gratis: convocatorias y directos cuentan para el límite del mes
    if c.tipo in ('conv', 'directo') and not pro and dest > 0 then
      insert into public.push_uso (owner_id, mes, n) values (c.owner_id, public.push_mes(), 1)
      on conflict (owner_id, mes) do update set n = push_uso.n + 1;
    end if;
  end loop;
  return out;
end $$;
revoke all on function public.push_preparar(int) from public, anon, authenticated;
grant execute on function public.push_preparar(int) to service_role;

-- 16) Móviles que ya no existen (el navegador quitó el permiso): se borran
create or replace function public.push_muertos(p_endpoints text[])
returns void language sql volatile security definer set search_path = public as $$
  delete from public.push_subs where endpoint = any(p_endpoints);
$$;
revoke all on function public.push_muertos(text[]) from public, anon, authenticated;
grant execute on function public.push_muertos(text[]) to service_role;

-- 17) Claves VAPID: la función las crea la primera vez y las guarda aquí
create or replace function public.push_vapid()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'pub', (select valor from public.ajustes_privados where clave = 'push_vapid_pub'),
    'priv', (select valor from public.ajustes_privados where clave = 'push_vapid_priv'),
    'clave', (select valor from public.ajustes_privados where clave = 'push_clave'));
$$;
revoke all on function public.push_vapid() from public, anon, authenticated;
grant execute on function public.push_vapid() to service_role;

create or replace function public.push_vapid_guardar(p_pub text, p_priv text)
returns boolean language plpgsql volatile security definer set search_path = public as $$
begin
  if exists (select 1 from public.ajustes_privados where clave = 'push_vapid_pub') then return false; end if;
  insert into public.ajustes_privados (clave, valor) values ('push_vapid_pub', p_pub), ('push_vapid_priv', p_priv);
  return true;
end $$;
revoke all on function public.push_vapid_guardar(text, text) from public, anon, authenticated;
grant execute on function public.push_vapid_guardar(text, text) to service_role;

-- 18) Relojes: cada minuto mira la cola; cada día a las 17:00 UTC (18:00 en invierno) prepara los «mañana»
create extension if not exists pg_cron with schema pg_catalog;
select cron.unschedule('push-tick') where exists (select 1 from cron.job where jobname = 'push-tick');
select cron.schedule('push-tick', '* * * * *', 'select public.push_tick()');
select cron.unschedule('push-manana') where exists (select 1 from cron.job where jobname = 'push-manana');
select cron.schedule('push-manana', '0 17 * * *', 'select public.push_manana()');

-- 19) Primera llamada a la función: crea las claves de los avisos (si ya existen, no hace nada)
create or replace function public.push_iniciar()
returns bigint language plpgsql security definer set search_path = public as $$
declare k text;
begin
  select valor into k from public.ajustes_privados where clave = 'push_clave';
  return net.http_post(
    url := 'https://zsbygyahqtgxfvofplbl.supabase.co/functions/v1/push-avisos',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-clave', k),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000);
end $$;
revoke all on function public.push_iniciar() from public, anon, authenticated;
select public.push_iniciar();

-- Comprobación: debe salir «push listo»
select 'push listo' as estado
 where exists (select 1 from pg_tables where schemaname = 'public' and tablename = 'push_subs')
   and exists (select 1 from cron.job where jobname = 'push-tick');
