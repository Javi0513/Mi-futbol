-- =====================================================================
-- Resumen semanal por correo (v11.114). Mejora 6 de la lista de Javi.
-- Cada lunes por la mañana, cada entrenador que ha usado la app esa semana
-- recibe un correo con el resumen de SU equipo: partidos de la semana con
-- resultado y goleadores, entrenos y asistencia, la temporada (ganados,
-- empatados, perdidos, máximos goleadores), quién lleva menos minutos y el
-- próximo partido. Solo a quien tiene actividad (nadie recibe un correo vacío).
-- Baja con un toque (enlace en cada correo) o en Mi cuenta › 📬 Resumen semanal.
-- NO se guarda nada nuevo salvo 2 datos pequeños en perfiles:
--   resumen_no (no lo quiere) y resumen_ultimo (cuándo se le mandó el último).
-- Resend gratis = 100 correos/día: como mucho 50 resúmenes al día (lunes, y si
-- hay más gente sigue el martes y el miércoles). Las copias van el domingo.
-- Sale todo de la base de datos (pg_net → Resend, envío por lotes): no hay
-- edge function nueva. Se puede ejecutar varias veces sin problema.
-- =====================================================================

alter table public.perfiles add column if not exists resumen_no boolean not null default false;
alter table public.perfiles add column if not exists resumen_ultimo timestamptz;

-- Clave interna para firmar el enlace de baja (nadie puede dar de baja a otro)
insert into public.ajustes_privados (clave, valor)
values ('resumen_clave', encode(gen_random_bytes(24), 'hex'))
on conflict (clave) do nothing;

create or replace function public.resumen_esc(t text)
returns text language sql immutable as $$
  select replace(replace(replace(replace(coalesce(t, ''), '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;')
$$;

-- JSON guardado como texto en partidos (si alguno está mal, no rompe nada)
create or replace function public.resumen_json(t text, def jsonb)
returns jsonb language plpgsql immutable as $$
begin
  if t is null or t = '' then return def; end if;
  return t::jsonb;
exception when others then return def;
end $$;

-- Número guardado en JSON (si no es un número, 0)
create or replace function public.resumen_int(t text)
returns int language sql immutable as $$
  select case when coalesce(t, '') ~ '^[0-9]{1,6}(\.[0-9]+)?$' then round(t::numeric)::int else 0 end
$$;

create or replace function public.resumen_token(u uuid)
returns text language sql stable security definer set search_path = public, extensions as $$
  select u::text || '.' || left(encode(hmac(u::text, (select valor from public.ajustes_privados where clave = 'resumen_clave'), 'sha256'), 'hex'), 32)
$$;
revoke all on function public.resumen_token(uuid) from public, anon, authenticated;

-- Fecha corta: «sáb 13/12»
create or replace function public.resumen_dia(d date)
returns text language sql immutable as $$
  select (array['dom','lun','mar','mié','jue','vie','sáb'])[extract(dow from d)::int + 1] || ' ' || to_char(d, 'DD/MM')
$$;

-- El correo de un usuario: {asunto, html} o null si no ha tenido actividad (salvo p_forzar)
create or replace function public.resumen_de(u uuid, p_forzar boolean default false)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  hoy date := (now() at time zone 'Europe/Madrid')::date;
  ini date := hoy - 7;
  pf record; eq record; m record; r record;
  cuerpo text := ''; bloque text; lin text; asunto text := null;
  nom text; al jsonb; parts jsonb; gf int; gc int; n int; g int; e int; p int; tgf int; tgc int;
  nEq int := 0; jugados int; asis numeric; marc numeric;
  token text; mods text;
  verde text := '#0f3d2e';
begin
  select pr.*, au.email::text as email into pf
    from auth.users au left join public.perfiles pr on pr.id = au.id where au.id = u;
  if not found then return null; end if;

  for eq in
    -- Cada equipo (o modalidad sin equipo) con algo esta semana o un partido en los próximos 7 días
    select x.modalidad, x.equipo_id,
           coalesce(nullif(trim(q.nombre), ''), 'Mi equipo') as nombre
      from (
        select modalidad, equipo_id from public.futbol_personal_partidos
         where owner_id = u and fecha between ini and hoy + 7
        union
        select modalidad, equipo_id from public.entrenamientos
         where owner_id = u and fecha between ini and hoy
      ) x left join public.equipos q on q.id = x.equipo_id
     order by 3
  loop
    nEq := nEq + 1;
    bloque := '';

    -- Partidos de esta semana
    lin := '';
    for m in
      select * from public.futbol_personal_partidos
       where owner_id = u and modalidad = eq.modalidad and equipo_id is not distinct from eq.equipo_id
         and fecha between ini and hoy
       order by fecha
    loop
      al := public.resumen_json(m.alineacion, '{}'::jsonb);
      parts := public.resumen_json(m.participaciones, '[]'::jsonb);
      if jsonb_typeof(parts) <> 'array' then parts := '[]'::jsonb; end if;
      if jsonb_typeof(al -> 'resultado') = 'object' then
        gf := public.resumen_int(al -> 'resultado' ->> 'gf');
        gc := public.resumen_int(al -> 'resultado' ->> 'gc');
      else gf := null; gc := null; end if;
      select string_agg(public.resumen_esc(coalesce(j.nombre, z ->> 'nombre', 'Jugador'))
                        || case when public.resumen_int(z ->> 'goals') > 1 then ' ' || (z ->> 'goals') else '' end, ', '
                        order by public.resumen_int(z ->> 'goals') desc)
        into nom
        from jsonb_array_elements(parts) z
        left join public.futbol_personal_jugadores j on j.id::text = z ->> 'id'
       where jsonb_typeof(z) = 'object' and public.resumen_int(z ->> 'goals') > 0;
      lin := lin || '<div style="padding:6px 0;border-bottom:1px solid #e3ece6">'
        || '<b>' || public.resumen_dia(m.fecha) || '</b> · ' || public.resumen_esc(coalesce(nullif(m.rival, ''), 'Partido'))
        || case when gf is null then ' <span style="color:#5b6b78">(sin resultado)</span>'
                else ' · <b style="font-size:16px">' || gf || '-' || gc || '</b> '
                     || case when gf > gc then '✅' when gf = gc then '🟰' else '❌' end end
        || case when nom is not null then '<br><span style="color:#4a5a68;font-size:14px">⚽ ' || nom || '</span>' else '' end
        || '</div>';
      if asunto is null and gf is not null then
        asunto := '⚽ Tu semana: ' || eq.nombre || ' ' || gf || '-' || gc || ' ' || coalesce(nullif(m.rival, ''), 'rival');
      end if;
    end loop;
    if lin <> '' then
      bloque := bloque || '<div style="font-size:12px;color:#4a5a68;letter-spacing:1px;font-weight:bold;margin:12px 0 4px">PARTIDOS DE ESTA SEMANA</div>' || lin;
    end if;

    -- Entrenos de esta semana y asistencia
    select count(*),
           sum((select count(*) from jsonb_each_text(case when jsonb_typeof(t.asistencia) = 'object' then t.asistencia else '{}'::jsonb end) a where a.value in ('si', 'tarde'))),
           sum((select count(*) from jsonb_each_text(case when jsonb_typeof(t.asistencia) = 'object' then t.asistencia else '{}'::jsonb end) a where a.value <> ''))
      into n, asis, marc
      from public.entrenamientos t
     where t.owner_id = u and t.modalidad = eq.modalidad and t.equipo_id is not distinct from eq.equipo_id
       and t.fecha between ini and hoy;
    if n > 0 then
      bloque := bloque || '<div style="font-size:12px;color:#4a5a68;letter-spacing:1px;font-weight:bold;margin:14px 0 4px">ENTRENOS</div>'
        || '<div>🏃 <b>' || n || '</b> ' || case when n = 1 then 'entreno' else 'entrenos' end || ' esta semana'
        || case when coalesce(marc, 0) > 0 then ' · asistencia media <b>' || round(asis * 100 / marc) || '%</b>' else '' end
        || '</div>';
    end if;

    -- La temporada: partidos con resultado
    select count(*),
           count(*) filter (where public.resumen_int(a -> 'resultado' ->> 'gf') > public.resumen_int(a -> 'resultado' ->> 'gc')),
           count(*) filter (where public.resumen_int(a -> 'resultado' ->> 'gf') = public.resumen_int(a -> 'resultado' ->> 'gc')),
           coalesce(sum(public.resumen_int(a -> 'resultado' ->> 'gf')), 0), coalesce(sum(public.resumen_int(a -> 'resultado' ->> 'gc')), 0)
      into jugados, g, e, tgf, tgc
      from (select public.resumen_json(x.alineacion, '{}'::jsonb) a from public.futbol_personal_partidos x
             where x.owner_id = u and x.modalidad = eq.modalidad and x.equipo_id is not distinct from eq.equipo_id
               and x.fecha <= hoy) s
     where jsonb_typeof(a -> 'resultado') = 'object';
    if jugados > 0 then
      p := jugados - g - e;
      bloque := bloque || '<div style="font-size:12px;color:#4a5a68;letter-spacing:1px;font-weight:bold;margin:14px 0 4px">LA TEMPORADA</div>'
        || '<div>' || jugados || ' ' || case when jugados = 1 then 'partido' else 'partidos' end
        || ': <b style="color:#1f9d55">' || g || ' G</b> · <b style="color:#b7791f">' || e || ' E</b> · <b style="color:#c53030">' || p || ' P</b>'
        || ' · goles ' || tgf || '-' || tgc || '</div>';
    end if;

    -- Máximos goleadores y quién lleva menos minutos (toda la temporada)
    select string_agg(public.resumen_esc(nm) || ' <b>' || gl || '</b>', ' · ' order by gl desc, nm) into nom
      from (
        select coalesce(j.nombre, max(z ->> 'nombre'), 'Jugador') nm, sum(public.resumen_int(z ->> 'goals')) gl
          from public.futbol_personal_partidos x
          cross join lateral jsonb_array_elements(case when jsonb_typeof(public.resumen_json(x.participaciones, '[]'::jsonb)) = 'array'
                                                       then public.resumen_json(x.participaciones, '[]'::jsonb) else '[]'::jsonb end) z
          left join public.futbol_personal_jugadores j on j.id::text = z ->> 'id'
         where x.owner_id = u and x.modalidad = eq.modalidad and x.equipo_id is not distinct from eq.equipo_id and x.fecha <= hoy
           and jsonb_typeof(z) = 'object'
         group by z ->> 'id', j.nombre
        having sum(public.resumen_int(z ->> 'goals')) > 0
         order by 2 desc, 1 limit 3) t;
    if nom is not null then
      bloque := bloque || '<div style="margin-top:6px">🥇 Máximos goleadores: ' || nom || '</div>';
    end if;

    if jugados >= 3 then
      select string_agg(public.resumen_esc(nm) || ' <b>' || mi || '''</b>', ' · ' order by mi, nm) into nom
        from (
          select j.nombre nm, coalesce(sum(public.resumen_int(z ->> 'minutes')), 0)::int mi
            from public.futbol_personal_jugadores j
            left join public.futbol_personal_partidos x
              on x.owner_id = u and x.modalidad = eq.modalidad and x.equipo_id is not distinct from eq.equipo_id and x.fecha <= hoy
            left join lateral jsonb_array_elements(case when jsonb_typeof(public.resumen_json(x.participaciones, '[]'::jsonb)) = 'array'
                                                        then public.resumen_json(x.participaciones, '[]'::jsonb) else '[]'::jsonb end) z
              on jsonb_typeof(z) = 'object' and z ->> 'id' = j.id::text
           where j.owner_id = u and j.modalidad = eq.modalidad
             and (eq.equipo_id is null or j.equipo_id is null or j.equipo_id = eq.equipo_id)
           group by j.id, j.nombre
           order by 2, 1 limit 3) t;
      if nom is not null then
        bloque := bloque || '<div style="margin-top:6px">⏱️ Menos minutos: ' || nom
          || ' <span style="color:#5b6b78;font-size:13px">(por si quieres repartir más)</span></div>';
      end if;
    end if;

    -- Próximo partido
    select * into r from public.futbol_personal_partidos
     where owner_id = u and modalidad = eq.modalidad and equipo_id is not distinct from eq.equipo_id and fecha > hoy
     order by fecha limit 1;
    if found then
      bloque := bloque || '<div style="margin-top:12px;background:#eaf6ef;border-radius:10px;padding:10px 12px">📅 <b>Próximo partido:</b> '
        || public.resumen_dia(r.fecha) || ' · ' || public.resumen_esc(coalesce(nullif(r.rival, ''), 'rival')) || '</div>';
    end if;

    if bloque <> '' then
      cuerpo := cuerpo || '<table role="presentation" cellpadding="0" cellspacing="0" style="background:#f3fbf6;border:1px solid #cfe9d9;border-radius:14px;width:100%;margin:0 0 14px"><tr><td style="padding:14px 16px;font-size:15px;line-height:1.5">'
        || '<div style="font-size:17px;font-weight:bold;color:' || verde || '">' || public.resumen_esc(eq.nombre)
        || ' <span style="font-size:13px;color:#4a5a68;font-weight:normal">· ' || case eq.modalidad when '7' then 'Fútbol 7' when '11' then 'Fútbol 11' when 'fs' then 'Fútbol sala' else '' end || '</span></div>'
        || bloque || '</td></tr></table>';
    end if;
  end loop;

  if cuerpo = '' then
    if not p_forzar then return null; end if;
    cuerpo := '<p style="font-size:15px;line-height:1.55">Esta semana no has apuntado partidos ni entrenos. Cuando los lleves en la app (mejor en <b>Directo</b>), aquí te llegará cada lunes el resumen con resultados, goleadores, asistencia y minutos.</p>';
  end if;

  -- Plan gratis: cuántos partidos lleva de los 5 (solo si va por 3 o más)
  mods := '';
  if coalesce(pf.plan, 'gratis') <> 'pro' then
    select string_agg(c || ' de 5 partidos en ' || case modalidad when '7' then 'Fútbol 7' when '11' then 'Fútbol 11' else 'Fútbol sala' end, ' y ')
      into mods
      from (select modalidad, count(*) c from public.futbol_personal_partidos where owner_id = u group by modalidad having count(*) >= 3) t;
    mods := '<tr><td style="padding:0 24px 8px"><p style="font-size:14px;color:#4a5a68;margin:0">'
      || case when mods is not null then 'Plan gratuito: llevas ' || mods || '. ' else '' end
      || 'Con el <b>plan Pro</b> (39,99 €/año) tienes partidos, entrenos y jugadores ilimitados y varios equipos.</p></td></tr>';
  end if;

  token := public.resumen_token(u);
  return jsonb_build_object(
    'email', pf.email,
    'asunto', coalesce(asunto, '⚽ Tu semana en Mi Fútbol JV32'),
    'baja', 'https://app.monetizaplus.com/?resumenbaja=' || token,
    'html',
'<div style="margin:0;padding:0;background:#eef2f6">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef2f6;padding:20px 10px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden;font-family:Arial,Helvetica,sans-serif;color:#1d2733">
<tr><td style="background:#0f3d2e;padding:22px 24px" align="left">
<img src="https://app.monetizaplus.com/icon-192.png" width="52" height="52" alt="" style="border-radius:12px;vertical-align:middle">
<span style="color:#ffffff;font-size:20px;font-weight:bold;vertical-align:middle;margin-left:10px">Tu semana · Mi Fútbol JV32</span>
</td></tr>
<tr><td style="padding:22px 24px 4px">
<p style="font-size:17px;margin:0 0 6px">' || case when nullif(trim(split_part(coalesce(pf.nombre, ''), ' ', 1)), '') is null then '¡Hola!' else '¡Hola, ' || public.resumen_esc(trim(split_part(pf.nombre, ' ', 1))) || '!' end || ' 👋</p>
<p style="font-size:15px;line-height:1.5;margin:0 0 14px;color:#4a5a68">Esto es lo que ha pasado en tu equipo del ' || to_char(ini, 'DD/MM') || ' al ' || to_char(hoy, 'DD/MM') || '.</p>
</td></tr>
<tr><td style="padding:0 24px 4px">' || cuerpo || '</td></tr>
<tr><td style="padding:8px 24px 16px" align="center">
<a href="https://app.monetizaplus.com/" style="display:inline-block;background:#1f9d55;color:#ffffff;text-decoration:none;font-weight:bold;font-size:16px;padding:13px 26px;border-radius:30px">Abrir la app</a>
</td></tr>' || mods || '
<tr><td style="background:#f5f7f9;padding:14px 24px;font-size:13px;color:#5b6b78;line-height:1.5">
Te llega cada lunes porque usas Mi Fútbol JV32 y solo si has tenido partidos o entrenos. ¿No lo quieres? <a href="https://app.monetizaplus.com/?resumenbaja=' || token || '" style="color:#1f7a45">Darme de baja</a> (un toque) o en Mi cuenta › 📬 Resumen semanal.<br>
📞 670 495 859 · ✉️ <a href="mailto:mifutboljv32@gmail.com" style="color:#1f7a45">mifutboljv32@gmail.com</a> · <a href="https://app.monetizaplus.com" style="color:#1f7a45">app.monetizaplus.com</a>
</td></tr>
</table></td></tr></table></div>');
end $$;
revoke all on function public.resumen_de(uuid, boolean) from public, anon, authenticated;

-- Manda el resumen a esos usuarios en UN solo envío por lotes de Resend (hasta 100). Devuelve cuántos.
create or replace function public.resumen_enviar(p_ids uuid[], p_forzar boolean default false)
returns int language plpgsql security definer set search_path = public as $$
declare k text; de text; lote jsonb := '[]'::jsonb; hechos uuid[] := '{}'; x jsonb; i uuid;
begin
  select valor into k from public.ajustes_privados where clave = 'resend_key';
  if k is null then return 0; end if;
  de := coalesce((select valor from public.ajustes_privados where clave = 'remitente'),
                 'Mi Fútbol JV32 <mifutboljv32@mail.monetizaplus.com>');
  foreach i in array p_ids loop
    x := public.resumen_de(i, p_forzar);
    if x is null or coalesce(x ->> 'email', '') = '' then continue; end if;
    lote := lote || jsonb_build_array(jsonb_build_object(
      'from', de, 'to', jsonb_build_array(x ->> 'email'), 'reply_to', 'mifutboljv32@gmail.com',
      'subject', x ->> 'asunto', 'html', x ->> 'html',
      'headers', jsonb_build_object('List-Unsubscribe', '<' || (x ->> 'baja') || '>, <mailto:mifutboljv32@gmail.com?subject=Baja%20resumen%20semanal>')));
    hechos := hechos || i;
    exit when jsonb_array_length(lote) >= 100;
  end loop;
  if jsonb_array_length(lote) = 0 then return 0; end if;
  perform net.http_post(
    url := 'https://api.resend.com/emails/batch',
    headers := jsonb_build_object('Authorization', 'Bearer ' || k, 'Content-Type', 'application/json'),
    body := lote,
    timeout_milliseconds := 30000);
  update public.perfiles set resumen_ultimo = now() where id = any (hechos);
  return jsonb_array_length(lote);
end $$;
revoke all on function public.resumen_enviar(uuid[], boolean) from public, anon, authenticated;

-- El lunes (y martes/miércoles si quedan): como mucho 50 al día, a quien tenga actividad esta semana
create or replace function public.resumen_semanal(p_max int default 50)
returns int language plpgsql security definer set search_path = public as $$
declare hoy date := (now() at time zone 'Europe/Madrid')::date; ya int; ids uuid[];
begin
  select count(*) into ya from public.perfiles where resumen_ultimo >= date_trunc('day', now());
  select coalesce(array_agg(id), '{}') into ids from (
    select au.id from auth.users au join public.perfiles pr on pr.id = au.id
     where au.email_confirmed_at is not null and au.email is not null
       and not pr.resumen_no
       and (pr.resumen_ultimo is null or pr.resumen_ultimo < now() - interval '60 hours')
       and (exists (select 1 from public.futbol_personal_partidos x where x.owner_id = au.id and x.fecha between hoy - 7 and hoy)
            or exists (select 1 from public.entrenamientos t where t.owner_id = au.id and t.fecha between hoy - 7 and hoy))
     order by au.last_sign_in_at desc nulls last
     limit greatest(0, least(p_max, 50) - ya)) t;
  if cardinality(ids) = 0 then return 0; end if;
  return public.resumen_enviar(ids, false);
end $$;
revoke all on function public.resumen_semanal(int) from public, anon, authenticated;

-- En la app: Mi cuenta › 📬 Resumen semanal (sí / no)
create or replace function public.resumen_config(p_si boolean)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'SIN_SESION'; end if;
  update public.perfiles set resumen_no = not coalesce(p_si, true) where id = auth.uid();
  return p_si;
end $$;
revoke all on function public.resumen_config(boolean) from public, anon;
grant execute on function public.resumen_config(boolean) to authenticated;

-- «Mandármelo ahora» (para verlo): una vez cada 12 horas y sin pasar del tope del día
create or replace function public.resumen_ahora()
returns int language plpgsql security definer set search_path = public as $$
declare ul timestamptz;
begin
  if auth.uid() is null then raise exception 'SIN_SESION'; end if;
  select resumen_ultimo into ul from public.perfiles where id = auth.uid();
  if ul is not null and ul > now() - interval '12 hours' then raise exception 'RESUMEN_ESPERA'; end if;
  if (select count(*) from public.perfiles where resumen_ultimo >= date_trunc('day', now())) >= 60 then raise exception 'RESUMEN_TOPE'; end if;
  return public.resumen_enviar(array[auth.uid()], true);
end $$;
revoke all on function public.resumen_ahora() from public, anon;
grant execute on function public.resumen_ahora() to authenticated;

-- Baja con un toque desde el enlace del correo (sin entrar en la cuenta)
create or replace function public.resumen_baja(p_token text)
returns text language plpgsql security definer set search_path = public as $$
declare u uuid;
begin
  if coalesce(p_token, '') !~ '^[0-9a-f-]{36}\.[0-9a-f]{32}$' then return 'mal'; end if;
  u := split_part(p_token, '.', 1)::uuid;
  if public.resumen_token(u) <> p_token then return 'mal'; end if;
  update public.perfiles set resumen_no = true where id = u;
  return 'ok';
end $$;
revoke all on function public.resumen_baja(text) from public;
grant execute on function public.resumen_baja(text) to anon, authenticated;

create extension if not exists pg_cron with schema pg_catalog;
select cron.unschedule('resumen-semanal') where exists (select 1 from cron.job where jobname = 'resumen-semanal');
-- Lunes, martes y miércoles a las 07:00 UTC (8:00 en España en invierno, 9:00 en verano)
select cron.schedule('resumen-semanal', '0 7 * * 1,2,3', 'select public.resumen_semanal(50)');

notify pgrst, 'reload schema';

-- Comprobación: debe salir «resumen listo»
select 'resumen listo' as estado
 where exists (select 1 from cron.job where jobname = 'resumen-semanal')
   and exists (select 1 from information_schema.columns where table_name = 'perfiles' and column_name = 'resumen_no');

-- Ver el correo de muestra de alguien sin mandarlo:  select public.resumen_de('<id>', true) ->> 'html';
-- Ver los envíos del lunes:  select status_code, left(content::text, 200) from net._http_response order by id desc limit 5;
