-- Mi Fútbol JV32 · v11.73 · Correo «primeros pasos» a los 3 días
-- A quien se registró hace 3 días o más y todavía no ha creado ningún partido le llega UN correo
-- (una sola vez por persona) con los pasos que le faltan y un botón que abre la app en ellos (?pasos=1).
-- Lo manda Supabase solo, cada día de 18:00 a 18:50 (hora de España), 2 correos cada 10 minutos.
-- Se puede pegar entero varias veces sin problema.

create table if not exists public.pasos_correos (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  jugadores int not null default 0,
  enviado_at timestamptz not null default now(),
  req_id bigint
);
alter table public.pasos_correos enable row level security;
revoke all on public.pasos_correos from anon, authenticated;

-- p_max: cuántos como mucho en esta vuelta · p_prueba: manda una muestra a ese correo (no cuenta como enviado)
create or replace function public.enviar_pasos_nuevos(p_max int default 2, p_prueba text default null)
returns int language plpgsql security definer set search_path = public, auth as $fn$
declare k text; de text; u record; n int := 0; rid bigint; h text; lista text; intro text; saludo text;
  plantilla text := $html$<div style="margin:0;padding:0;background:#eef2f6">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef2f6;padding:20px 10px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden;font-family:Arial,Helvetica,sans-serif;color:#1d2733">
<tr><td style="background:#0f3d2e;padding:22px 24px" align="left">
<img src="https://app.monetizaplus.com/icon-192.png" width="52" height="52" alt="" style="border-radius:12px;vertical-align:middle">
<span style="color:#ffffff;font-size:20px;font-weight:bold;vertical-align:middle;margin-left:10px">Mi Fútbol JV32</span>
</td></tr>
<tr><td style="padding:26px 24px 6px">
<p style="font-size:17px;margin:0 0 14px">__SALUDO__ 👋</p>
<p style="font-size:15px;line-height:1.55;margin:0 0 14px">__INTRO__</p>
</td></tr>
<tr><td style="padding:4px 24px 6px">
<table role="presentation" cellpadding="0" cellspacing="0" style="background:#f3fbf6;border:1px solid #cfe9d9;border-radius:14px;width:100%"><tr><td style="padding:16px 18px">
<div style="font-size:13px;color:#4a5a68;margin-bottom:8px;letter-spacing:1px;font-weight:bold">TUS PRIMEROS PASOS</div>
__LISTA__
</td></tr></table>
</td></tr>
<tr><td style="padding:20px 24px 6px" align="center">
<a href="https://app.monetizaplus.com/?pasos=1" style="display:inline-block;background:#1f9d55;color:#ffffff;text-decoration:none;font-weight:bold;font-size:16px;padding:13px 26px;border-radius:30px">Seguir donde lo dejé</a>
<p style="font-size:13px;color:#4a5a68;margin:10px 0 0">Android: abre la app de Google Play · iPhone, iPad u ordenador: <a href="https://app.monetizaplus.com/?pasos=1" style="color:#1f7a45">app.monetizaplus.com</a></p>
</td></tr>
<tr><td style="padding:16px 24px 4px">
<p style="font-size:16px;font-weight:bold;margin:0 0 8px;color:#0f3d2e">Lo que tendrás en tu primer partido</p>
<ul style="font-size:15px;line-height:1.6;margin:0;padding-left:20px">
<li>⚽ Goles, cambios, tarjetas y <b>minutos de cada jugador</b> con un toque.</li>
<li>📲 Un <b>enlace para las familias</b>: siguen el marcador en directo desde casa.</li>
<li>📊 El <b>resumen del partido</b> listo para mandar por WhatsApp.</li>
</ul>
<p style="font-size:14px;color:#4a5a68;margin:12px 0 0">¿Te atascas? En la app tienes «▶ Ver el tutorial» y la «Guía de uso» en Mi cuenta. O contesta a este correo y te ayudamos.</p>
</td></tr>
<tr><td style="padding:16px 24px 22px">
<p style="font-size:15px;margin:0">Un saludo,<br><b>Mi Fútbol JV32</b></p>
</td></tr>
<tr><td style="background:#f5f7f9;padding:14px 24px;font-size:13px;color:#5b6b78;line-height:1.5">
📞 670 495 859 · ✉️ <a href="mailto:mifutboljv32@gmail.com" style="color:#1f7a45">mifutboljv32@gmail.com</a><br>
<a href="https://app.monetizaplus.com" style="color:#1f7a45">app.monetizaplus.com</a> · Te escribimos una sola vez porque te registraste en la app.
</td></tr>
</table></td></tr></table></div>
$html$;
begin
  select valor into k from public.ajustes_privados where clave = 'resend_key';
  if k is null then return 0; end if;
  de := coalesce((select valor from public.ajustes_privados where clave = 'remitente'),
                 'Mi Fútbol JV32 <mifutboljv32@mail.monetizaplus.com>');
  for u in
    select * from (
      select au.id, au.email::text as email, nullif(trim(split_part(coalesce(pf.nombre, ''), ' ', 1)), '') as nombre,
             exists (select 1 from public.equipos e where e.owner_id = au.id and coalesce(trim(e.nombre), '') not in ('', 'Mi equipo')) as eq,
             coalesce((select max(c) from (select count(*) c from public.futbol_personal_jugadores j where j.owner_id = au.id group by j.modalidad) t), 0)::int as nj
        from auth.users au left join public.perfiles pf on pf.id = au.id
       where p_prueba is null
         and au.created_at >= '2026-11-20'
         and au.created_at <= now() - interval '3 days'
         and au.email_confirmed_at is not null
         and not exists (select 1 from public.futbol_personal_partidos x where x.owner_id = au.id)
         and not exists (select 1 from public.pasos_correos pc where pc.user_id = au.id)
       order by au.created_at
       limit greatest(p_max, 0)
    ) a
    union all
    select null::uuid, p_prueba, null::text, false, 2 where p_prueba is not null   -- muestra: como alguien con 2 jugadores
  loop
    saludo := case when u.nombre is null then '¡Hola!' else '¡Hola, ' || replace(replace(u.nombre, '<', ''), '>', '') || '!' end;
    intro := case when u.nj = 0
      then 'Hace unos días creaste tu cuenta en <b>Mi Fútbol JV32</b>, pero aún no has metido a tu equipo. Se hace en <b>2 minutos</b> desde el móvil y a partir de ahí la app te lleva los partidos, los minutos y las estadísticas.'
      else 'Ya tienes <b>' || u.nj || (case when u.nj = 1 then ' jugador' else ' jugadores' end) || '</b> en <b>Mi Fútbol JV32</b>. ¡Te falta muy poco! Crea tu primer partido y llévalo en Directo: es donde la app te ahorra más trabajo.' end;
    lista := '<div style="font-size:15px;line-height:1.9">'
      || (case when u.eq then '✅ <s style="color:#7a8a96">Pon nombre a tu equipo</s>' else '⬜ <b>Pon nombre a tu equipo</b> <span style="color:#4a5a68">(el lápiz junto a «Mi equipo»)</span>' end) || '<br>'
      || (case when u.nj >= 5 then '✅ <s style="color:#7a8a96">Añade al menos 5 jugadores</s>' else '⬜ <b>Añade al menos 5 jugadores</b> <span style="color:#4a5a68">(' || u.nj || '/5, en Plantilla › + Jugador)</span>' end) || '<br>'
      || '⬜ <b>Crea tu primer partido</b> <span style="color:#4a5a68">(Partidos › + Partido)</span><br>'
      || '⬜ <b>Llévalo en Directo</b> <span style="color:#4a5a68">(«Empezar el Directo» en el Inicio)</span></div>';
    h := replace(replace(replace(plantilla, '__SALUDO__', saludo), '__INTRO__', intro), '__LISTA__', lista);
    if n > 0 then perform pg_sleep(0.7); end if;   -- Resend: no más de 2 por segundo
    select net.http_post(
      url     := 'https://api.resend.com/emails',
      headers := jsonb_build_object('Authorization', 'Bearer ' || k, 'Content-Type', 'application/json'),
      body    := jsonb_build_object('from', de, 'to', jsonb_build_array(u.email),
                   'reply_to', 'mifutboljv32@gmail.com',
                   'subject', case when u.nj = 0 then '⚽ Tu equipo en Mi Fútbol JV32 en 2 minutos' else '⚽ Te falta poco: crea tu primer partido en Mi Fútbol JV32' end,
                   'html', h)) into rid;
    if p_prueba is null then
      insert into public.pasos_correos (user_id, email, jugadores, req_id) values (u.id, u.email, u.nj, rid)
      on conflict (user_id) do nothing;
    end if;
    n := n + 1;
  end loop;
  return n;
end $fn$;
revoke all on function public.enviar_pasos_nuevos(int, text) from public, anon, authenticated;

-- Programado: cada 10 min de 17:00 a 17:50 UTC (18:00-18:50 en España en invierno), 2 correos por vez.
select cron.unschedule('pasos-nuevos-usuarios') where exists (select 1 from cron.job where jobname = 'pasos-nuevos-usuarios');
select cron.schedule('pasos-nuevos-usuarios', '*/10 17 * * *', 'select public.enviar_pasos_nuevos(2)');

-- Ver a quién se ha enviado:   select pc.email, pc.jugadores, pc.enviado_at, r.status_code from pasos_correos pc left join net._http_response r on r.id = pc.req_id order by 3;
-- Quién lo recibirá:           select au.email, au.created_at from auth.users au where au.created_at >= '2026-11-20' and au.created_at <= now() - interval '3 days' and au.email_confirmed_at is not null and not exists (select 1 from futbol_personal_partidos x where x.owner_id = au.id) and not exists (select 1 from pasos_correos pc where pc.user_id = au.id);
-- Muestra a tu correo:         select public.enviar_pasos_nuevos(1, 'mifutboljv32@gmail.com');
-- Parar:                       select cron.unschedule('pasos-nuevos-usuarios');
