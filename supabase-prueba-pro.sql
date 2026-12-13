-- =====================================================================
-- Mi Fútbol JV32 · PRUEBA DEL PLAN PRO A UN TOQUE (v11.111) · ejecutar en SQL Editor
-- Desde el 1 de enero de 2027 (cuando caduca JV32PLAY) la app ofrece
-- «Probar Pro gratis 7 días» sin código: un toque y tienes 7 días de Pro,
-- sin tarjeta. Al acabar vuelve sola al plan gratuito (la misma «prueba» de
-- siempre: perfiles.prueba_hasta + revisar_prueba_pro() + avisos de fin).
-- UNA sola prueba por cuenta: no la tiene quien ya probó el Pro antes
-- (con JV32PLAY u otro código, como tester o pagando alguna vez).
-- Necesita antes supabase-codigos.sql y supabase-testers.sql (ya aplicados).
-- Es seguro volver a ejecutarlo (idempotente).
-- =====================================================================

-- La prueba queda apuntada como un «código» interno PRUEBA7 que nadie puede
-- escribir (activo = false), para que valga una vez por cuenta y para que el
-- email a Javi diga «prueba gratis con el código promocional PRUEBA7».
insert into public.codigos_promo (codigo, dias, activo) values ('PRUEBA7', 7, false)
on conflict (codigo) do nothing;

-- La app la llama al pulsar «Probar Pro gratis 7 días». Devuelve un json:
--   {"r":"ok","hasta":"...","dias":7}  o  {"r":"ya_pro" | "ya_probado" | "no"}
create or replace function public.empezar_prueba_pro()
returns jsonb language plpgsql security definer set search_path = public, auth as $$
declare uid uuid := auth.uid(); p record; correo text; d int; hasta timestamptz;
begin
  if uid is null then return jsonb_build_object('r', 'no'); end if;
  select plan, prueba_hasta, stripe_customer into p from public.perfiles where id = uid for update;
  if not found then return jsonb_build_object('r', 'no'); end if;
  if p.plan = 'pro' then return jsonb_build_object('r', 'ya_pro'); end if;
  select email into correo from auth.users where id = uid;
  if p.prueba_hasta is not null
     or p.stripe_customer is not null
     or exists (select 1 from public.codigos_canjeados where user_id = uid)
     or exists (select 1 from public.testers_pro where email = lower(coalesce(correo, '')) and activado_at is not null)
  then
    return jsonb_build_object('r', 'ya_probado');
  end if;
  select dias into d from public.codigos_promo where codigo = 'PRUEBA7';
  d := coalesce(d, 7);
  hasta := now() + make_interval(days => d);
  insert into public.codigos_canjeados (codigo, user_id) values ('PRUEBA7', uid)
  on conflict do nothing;
  update public.codigos_promo set usos = usos + 1 where codigo = 'PRUEBA7';
  update public.perfiles set plan = 'pro', prueba_hasta = hasta where id = uid;
  return jsonb_build_object('r', 'ok', 'hasta', hasta, 'dias', d);
end $$;
revoke all on function public.empezar_prueba_pro() from public, anon;
grant execute on function public.empezar_prueba_pro() to authenticated;

-- ---------------------------------------------------------------------
-- CAMBIAR LOS DÍAS DE LA PRUEBA (ejemplo: 14):
--   update public.codigos_promo set dias = 14 where codigo = 'PRUEBA7';
--   (y en app.js, PRUEBA.dias, para que el botón diga los mismos días)
-- VER QUIÉN LA HA EMPEZADO:
--   select u.email, k.canjeado_at, p.plan, p.prueba_hasta
--     from public.codigos_canjeados k
--     join auth.users u on u.id = k.user_id
--     left join public.perfiles p on p.id = k.user_id
--    where k.codigo = 'PRUEBA7' order by k.canjeado_at desc;
-- COMPROBAR QUE ESTÁ APLICADO (debe salir 1 fila):
--   select proname from pg_proc where proname = 'empezar_prueba_pro';
-- ---------------------------------------------------------------------
