// Mi Fútbol JV32 · Copia de seguridad semanal · v11.112
// Edge function «copia-semanal» de Supabase (sin «Verify JWT»: la llama la base de datos
// con su clave interna, x-copia-clave, desde copias.semanal_completa() en supabase-copia-semanal.sql).
// Coge la última copia que ha hecho la base de datos, la comprime (.json.gz) y la manda por email
// con Resend, para tener los datos también fuera de Supabase. Sin librerías de fuera.
const URL_DB = (globalThis as any).Deno?.env.get("SUPABASE_URL") ?? "";
const KEY = (globalThis as any).Deno?.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const DE = "Mi Fútbol JV32 <mifutboljv32@mail.monetizaplus.com>";

const json = (o: unknown, s = 200) =>
  new Response(JSON.stringify(o), { status: s, headers: { "Content-Type": "application/json" } });

export async function gzip(texto: string): Promise<Uint8Array> {
  const flujo = new Blob([texto]).stream().pipeThrough(new CompressionStream("gzip"));
  return new Uint8Array(await new Response(flujo).arrayBuffer());
}

export function base64(b: Uint8Array): string {
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}

export function textoResumen(r: Record<string, number>, fecha: string, mb: string): string {
  const n = (k: string) => r[k] ?? 0;
  return [
    "Copia de seguridad semanal de Mi Fútbol JV32 hecha el " + fecha + ".",
    "",
    "Usuarios: " + n("usuarios") + " · Equipos: " + n("equipos") + " · Jugadores: " + n("futbol_personal_jugadores"),
    "Partidos: " + n("futbol_personal_partidos") + " · Entrenos: " + n("entrenamientos") + " · Directos: " + n("directos"),
    "Clubes: " + n("clubes") + " · Miembros de club: " + n("club_miembros"),
    "",
    "El archivo adjunto (" + mb + " MB) tiene todos los datos. Guárdalo: si algún día se pierde algo,",
    "una sesión de Claude puede restaurarlo desde aquí. Además, Supabase guarda dentro las 6 últimas copias.",
    "No lo reenvíes: lleva datos personales de los usuarios.",
  ].join("\n");
}

async function atiende(req: Request): Promise<Response> {
  if (req.method !== "POST") return json({ error: "Solo POST" }, 405);
  const r = await fetch(URL_DB + "/rest/v1/rpc/copia_para_enviar", {
    method: "POST",
    headers: { apikey: KEY, Authorization: "Bearer " + KEY, "Content-Type": "application/json" },
    body: "{}",
  });
  if (!r.ok) return json({ error: "No se pudo leer la copia", status: r.status }, 500);
  const c = await r.json();
  if (!c || !c.clave || req.headers.get("x-copia-clave") !== c.clave) return json({ error: "No autorizado" }, 401);
  if (!c.resend) return json({ error: "Falta resend_key" }, 500);
  const dia = String(c.fecha).slice(0, 10);
  const gz = await gzip(JSON.stringify({ app: "Mi Fútbol JV32", copia: c.copia, fecha: c.fecha, resumen: c.resumen, datos: c.datos }));
  const mb = (gz.length / 1048576).toFixed(1).replace(".", ",");
  const envio = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: "Bearer " + c.resend, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: DE,
      to: [c.para],
      subject: "💾 Copia de seguridad semanal · " + dia,
      text: textoResumen(c.resumen || {}, dia, mb),
      attachments: [{ filename: "copia-mi-futbol-" + dia + ".json.gz", content: base64(gz) }],
    }),
  });
  const res = await envio.text();
  return json({ ok: envio.ok, copia: c.copia, bytes: gz.length, resend: envio.status, detalle: envio.ok ? undefined : res.slice(0, 300) }, envio.ok ? 200 : 502);
}

(globalThis as any).Deno?.serve(atiende);
