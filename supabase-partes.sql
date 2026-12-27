-- Mi Fútbol JV32 · v11.128 · Partidos de torneo: partido a una sola parte (p. ej. 30 minutos seguidos)
-- Pega todo esto en Supabase › SQL Editor y pulsa «Run». Se puede ejecutar más de una vez.
-- Añade una columna (directos.partes: 2 = normal, 1 = a una parte), la enseña en el enlace de la
-- familia y en el del anotador, y deja que el anotador termine el partido sin descanso si es a una parte.
-- No borra ni cambia datos. Sin esto la app funciona igual para el entrenador, pero el anotador
-- sigue viendo «Descanso» en los partidos a una parte.

-- 1) Partes del partido
alter table public.directos add column if not exists partes smallint not null default 2;
alter table public.directos drop constraint if exists directos_partes_check;
alter table public.directos add constraint directos_partes_check check (partes in (1, 2));

-- 2) Lo que ve la familia (igual que antes + partes).
create or replace function public.ver_directo(codigo uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'equipo', equipo, 'rival', rival, 'modalidad', modalidad,
    'gf', gf, 'gc', gc, 'estado', estado, 'parte_min', parte_min,
    'acum_ms', acum_ms, 'desde', desde, 'eventos', eventos,
    'actualizado', actualizado, 'ahora', now(), 'video_desde', video_desde,
    'jornada', jornada, 'lugar', lugar, 'video_ext', video_ext, 'saque', saque, 'partes', partes)
  from public.directos where id = codigo;
$$;
revoke all on function public.ver_directo(uuid) from public;
grant execute on function public.ver_directo(uuid) to anon, authenticated;

-- 3) Lo que ve el anotador (igual que antes + partes).
create or replace function public.ver_anotador(codigo uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'equipo', equipo, 'rival', rival, 'modalidad', modalidad,
    'gf', gf, 'gc', gc, 'estado', estado, 'parte_min', parte_min,
    'acum_ms', acum_ms, 'desde', desde, 'eventos', eventos,
    'jugadores', coalesce(anot_jug, '[]'::jsonb), 'tiros', coalesce(an_tiros, false),
    'cam', coalesce(cam_est, ''), 'cam_ord', cam_ord, 'sig', coalesce(cam_sig, false),
    'emi', coalesce(cam_emi, false), 'enc', coalesce(cam_enc, 'a'), 'len', coalesce(cam_len, '1'),
    'actualizado', actualizado, 'ahora', now(), 'saque', saque, 'partes', partes)
  from public.directos where anotador = codigo;
$$;
revoke all on function public.ver_anotador(uuid) from public;
grant execute on function public.ver_anotador(uuid) to anon, authenticated;

-- 4) Reloj del anotador: igual que antes y, si el partido es a una parte, «Terminar» desde la 1.ª parte.
create or replace function public.anotar_reloj(codigo uuid, accion text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  d public.directos;
  ms bigint;
begin
  if accion is null or accion not in ('start','pause','resume','half','start2','end') then raise exception 'DATOS'; end if;
  select * into d from public.directos where anotador = codigo for update;
  if not found then raise exception 'NO_EXISTE'; end if;
  ms := least(36000000, d.acum_ms + case when d.desde is not null
          then greatest(0, (extract(epoch from now() - d.desde) * 1000)::bigint) else 0 end);
  if accion = 'start' and d.estado = 'pre' then
    update public.directos set estado = '1T', acum_ms = 0, desde = now() where id = d.id;
  elsif accion = 'pause' and d.estado in ('1T','2T') and d.desde is not null then
    update public.directos set acum_ms = ms, desde = null where id = d.id;
  elsif accion = 'resume' and d.estado in ('1T','2T') and d.desde is null then
    update public.directos set desde = now() where id = d.id;
  elsif accion = 'half' and d.estado = '1T' and d.partes = 2 then
    update public.directos set estado = 'DES', acum_ms = ms, desde = null where id = d.id;
  elsif accion = 'start2' and d.estado = 'DES' then
    update public.directos set estado = '2T', acum_ms = 0, desde = now() where id = d.id;
  elsif accion = 'end' and (d.estado = '2T' or (d.estado = '1T' and d.partes = 1)) then
    update public.directos set estado = 'FIN', acum_ms = ms, desde = null where id = d.id;
  end if;
  return public.ver_anotador(codigo);
end $$;
revoke all on function public.anotar_reloj(uuid, text) from public;
grant execute on function public.anotar_reloj(uuid, text) to anon, authenticated;
