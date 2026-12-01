-- =====================================================================
-- Mi Fútbol JV32 · JUGADAS COMPARTIDAS POR ENLACE (v11.80)
-- Ejecutar en Supabase → SQL Editor. Se puede repetir sin riesgo.
-- El entrenador crea desde «Enviar la jugada» un enlace ?jugada=<código>.
-- Cualquiera lo abre sin cuenta y ve la jugada moviéndose (solo mirar).
-- La copia NO lleva nombres de jugadores (solo dorsal o inicial).
-- Plan gratuito: 3 enlaces nuevos al mes. Pro: sin límite.
-- =====================================================================

-- 1) Tabla. Su "id" es el código secreto del enlace.
create table if not exists public.jugadas_publicas (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  modalidad text not null check (modalidad in ('7','11','fs')),
  nombre text not null check (char_length(nombre) between 1 and 60),
  firma text not null default '' check (char_length(firma) <= 40),
  datos jsonb not null check (jsonb_typeof(datos) = 'object' and pg_column_size(datos) <= 300000),
  vistas integer not null default 0,
  creado timestamptz not null default now()
);
create index if not exists jugadas_publicas_owner on public.jugadas_publicas (owner_id, creado desc);
alter table public.jugadas_publicas enable row level security;
revoke all on public.jugadas_publicas from anon, authenticated;
grant select, insert, delete on public.jugadas_publicas to authenticated;
drop policy if exists "Mis jugadas compartidas" on public.jugadas_publicas;
create policy "Mis jugadas compartidas" on public.jugadas_publicas
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

-- 2) Límite: gratis 3 enlaces nuevos al mes; Pro sin límite (tope de seguridad 1000/mes).
--    vistas y creado siempre empiezan de cero (no se pueden falsear al crear).
create or replace function public.limite_jugadas_publicas()
returns trigger language plpgsql security definer set search_path = public as $$
declare n int; p text;
begin
  new.vistas := 0;
  new.creado := now();
  select count(*) into n from public.jugadas_publicas
   where owner_id = new.owner_id and creado >= date_trunc('month', now());
  select plan into p from public.perfiles where id = new.owner_id;
  if n >= (case when coalesce(p, 'gratis') = 'pro' then 1000 else 3 end) then
    raise exception 'En el plan gratuito puedes crear 3 enlaces de jugadas al mes. Con el plan Pro, sin límite.';
  end if;
  return new;
end $$;
revoke all on function public.limite_jugadas_publicas() from public, anon, authenticated;
drop trigger if exists limite_jugadas_publicas on public.jugadas_publicas;
create trigger limite_jugadas_publicas before insert on public.jugadas_publicas
  for each row execute function public.limite_jugadas_publicas();

-- 3) Ver la jugada sin cuenta, solo con el código. contar = true suma una vista
--    (la página pública); false no (cuando el que la abrió la trae a su pizarra).
drop function if exists public.ver_jugada(uuid, boolean);
create or replace function public.ver_jugada(codigo uuid, contar boolean default true)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare r public.jugadas_publicas;
begin
  if contar then
    update public.jugadas_publicas set vistas = vistas + 1 where id = codigo returning * into r;
  else
    select * into r from public.jugadas_publicas where id = codigo;
  end if;
  if r.id is null then return null; end if;
  return jsonb_build_object('nombre', r.nombre, 'modalidad', r.modalidad, 'datos', r.datos,
                            'vistas', r.vistas, 'creado', r.creado);
end $$;
revoke all on function public.ver_jugada(uuid, boolean) from public;
grant execute on function public.ver_jugada(uuid, boolean) to anon, authenticated;

-- 4) Comprobación (debe salir: tabla true, rls true, función true, trigger true)
select
  to_regclass('public.jugadas_publicas') is not null as tabla,
  (select relrowsecurity from pg_class where oid = 'public.jugadas_publicas'::regclass) as rls,
  exists (select 1 from pg_proc where proname = 'ver_jugada') as funcion,
  exists (select 1 from pg_trigger where tgname = 'limite_jugadas_publicas') as trigger;
