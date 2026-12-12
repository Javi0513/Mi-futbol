-- Mi Fútbol JV32 · v11.110 · Saque inicial: quién saca de centro al empezar el partido
-- Pega todo esto en Supabase › SQL Editor y pulsa «Run». Se puede ejecutar más de una vez.
-- Añade una columna (directos.saque: 'n' = saca mi equipo, 'r' = saca el rival), la enseña
-- en el enlace de la familia y en el del anotador, y deja que el anotador la elija.
-- No borra ni cambia datos. Sin esto la app funciona igual, pero no sale el saque inicial.

-- 1) Quién hace el saque inicial (1.ª parte). La 2.ª parte la saca el otro equipo.
alter table public.directos add column if not exists saque text;
alter table public.directos drop constraint if exists directos_saque_check;
alter table public.directos add constraint directos_saque_check check (saque is null or saque in ('n','r'));

-- 2) Lo que ve la familia (igual que antes + saque).
create or replace function public.ver_directo(codigo uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'equipo', equipo, 'rival', rival, 'modalidad', modalidad,
    'gf', gf, 'gc', gc, 'estado', estado, 'parte_min', parte_min,
    'acum_ms', acum_ms, 'desde', desde, 'eventos', eventos,
    'actualizado', actualizado, 'ahora', now(), 'video_desde', video_desde,
    'jornada', jornada, 'lugar', lugar, 'video_ext', video_ext, 'saque', saque)
  from public.directos where id = codigo;
$$;
revoke all on function public.ver_directo(uuid) from public;
grant execute on function public.ver_directo(uuid) to anon, authenticated;

-- 3) Lo que ve el anotador (igual que antes + saque).
create or replace function public.ver_anotador(codigo uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'equipo', equipo, 'rival', rival, 'modalidad', modalidad,
    'gf', gf, 'gc', gc, 'estado', estado, 'parte_min', parte_min,
    'acum_ms', acum_ms, 'desde', desde, 'eventos', eventos,
    'jugadores', coalesce(anot_jug, '[]'::jsonb), 'tiros', coalesce(an_tiros, false),
    'cam', coalesce(cam_est, ''), 'cam_ord', cam_ord, 'sig', coalesce(cam_sig, false),
    'emi', coalesce(cam_emi, false), 'enc', coalesce(cam_enc, 'a'), 'len', coalesce(cam_len, '1'),
    'actualizado', actualizado, 'ahora', now(), 'saque', saque)
  from public.directos where anotador = codigo;
$$;
revoke all on function public.ver_anotador(uuid) from public;
grant execute on function public.ver_anotador(uuid) to anon, authenticated;

-- 4) El anotador elige quién saca ('n', 'r' o '' para quitarlo).
create or replace function public.anotar_saque(codigo uuid, q text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  d public.directos;
begin
  if q is null or q not in ('n','r','') then raise exception 'DATOS'; end if;
  select * into d from public.directos where anotador = codigo for update;
  if not found then raise exception 'NO_EXISTE'; end if;
  update public.directos set saque = nullif(q, '') where id = d.id;
  return public.ver_anotador(codigo);
end $$;
revoke all on function public.anotar_saque(uuid, text) from public;
grant execute on function public.anotar_saque(uuid, text) to anon, authenticated;
