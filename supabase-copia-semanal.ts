// Mi Fútbol JV32 · Copia de seguridad semanal · v11.113
// Edge function «copia-semanal» de Supabase (sin «Verify JWT»: la llama la base de datos
// con su clave interna, x-copia-clave, desde copia_pedir() en supabase-copia-semanal.sql).
// Dos trabajos, sin guardar ninguna copia en Supabase (solo quedan en el correo):
//  · {} (cron copia-semanal, domingos): copia de TODO para Javi (rpc copia_datos) en .json.gz.
//  · {"modo":"usuarios"} (cron copia-usuarios / «Mandármela al correo ahora»): a cada usuario que
//    eligió «A mi correo» (o que la ha pedido) le manda SUS datos en un .json que la app sabe
//    recuperar (rpc copia_pendientes → envío → rpc copia_enviada). Sin librerías de fuera.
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
    "una sesión de Claude puede restaurarlo desde este archivo. En Supabase no se guarda ninguna copia.",
    "No lo reenvíes: lleva datos personales de los usuarios.",
  ].join("\n");
}

const rpc = async (f: string, cuerpo: unknown = {}) => {
  const r = await fetch(URL_DB + "/rest/v1/rpc/" + f, {
    method: "POST",
    headers: { apikey: KEY, Authorization: "Bearer " + KEY, "Content-Type": "application/json" },
    body: JSON.stringify(cuerpo),
  });
  if (!r.ok) throw new Error(f + " " + r.status);
  const t = await r.text();
  return t ? JSON.parse(t) : null;
};

export function textoUsuario(c: any): string {
  const d = (c && c.datos) || {};
  const n = (k: string) => (Array.isArray(d[k]) ? d[k].length : 0);
  return [
    "Hola:",
    "",
    "Aquí tienes tu copia de seguridad de Mi Fútbol JV32, con todo lo que tienes guardado en la app:",
    n("equipos") + " equipos, " + n("futbol_personal_jugadores") + " jugadores, " + n("futbol_personal_partidos") + " partidos y " + n("entrenamientos") + " entrenos.",
    "",
    "Guarda este correo. Si algún día pierdes algo, abre la app › Mi cuenta › 💾 Copia de seguridad ›",
    "«Recuperar desde una copia» y elige el archivo adjunto: vuelve lo que falte, sin tocar lo que ya tienes.",
    "",
    "Te llega cada domingo porque elegiste «A mi correo». Para cambiarlo: Mi cuenta › 💾 Copia de seguridad.",
    "",
    "Mi Fútbol JV32 · mifutboljv32@gmail.com",
  ].join("\n");
}

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function usuarios(clave: string | null): Promise<Response> {
  const k = await rpc("copia_datos_clave");
  if (!k || !k.clave || clave !== k.clave) return json({ error: "No autorizado" }, 401);
  if (!k.resend) return json({ error: "Falta resend_key" }, 500);
  const L: any[] = (await rpc("copia_pendientes", { p_max: 20 })) || [];
  const ok: string[] = [];
  let fallos = 0;
  for (const u of L) {
    const dia = String(u.copia.fecha).slice(0, 10);
    const texto = JSON.stringify(u.copia);
    const b = new TextEncoder().encode(texto);
    const envio = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: "Bearer " + k.resend, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: DE,
        to: [u.email],
        reply_to: "mifutboljv32@gmail.com",
        subject: "💾 Tu copia de seguridad de Mi Fútbol JV32 · " + dia,
        text: textoUsuario(u.copia),
        attachments: [{ filename: "mi-futbol-copia-" + dia + ".json", content: base64(b) }],
      }),
    });
    if (envio.ok) ok.push(u.id);
    else fallos++;
    await espera(600);
  }
  if (ok.length) await rpc("copia_enviada", { p_ids: ok });
  return json({ ok: true, enviados: ok.length, fallos });
}

async function atiende(req: Request): Promise<Response> {
  if (req.method !== "POST") return json({ error: "Solo POST" }, 405);
  let cuerpo: any = {};
  try {
    cuerpo = await req.json();
  } catch (_) {}
  if (cuerpo && cuerpo.modo === "usuarios") return usuarios(req.headers.get("x-copia-clave"));
  const k = await rpc("copia_datos_clave");
  if (!k || !k.clave || req.headers.get("x-copia-clave") !== k.clave) return json({ error: "No autorizado" }, 401);
  const c = await rpc("copia_datos");
  if (!c.resend) return json({ error: "Falta resend_key" }, 500);
  const dia = String(c.fecha).slice(0, 10);
  const gz = await gzip(JSON.stringify({ app: "Mi Fútbol JV32", fecha: c.fecha, resumen: c.resumen, datos: c.datos }));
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
  return json({ ok: envio.ok, bytes: gz.length, resend: envio.status, detalle: envio.ok ? undefined : res.slice(0, 300) }, envio.ok ? 200 : 502);
}

(globalThis as any).Deno?.serve(atiende);
