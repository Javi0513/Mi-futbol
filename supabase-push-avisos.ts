// Mi Fútbol JV32 · Avisos al móvil (notificaciones push) · v11.88
// Edge function «push-avisos» de Supabase (sin «Verify JWT»: la llama la base de datos
// con su clave interna, x-push-clave). Manda a cada móvil los avisos que están listos
// en la cola (push_cola). Lo que se manda y a quién lo decide la base de datos
// (push_preparar en supabase-push.sql); aquí solo se cifra y se entrega (Web Push estándar,
// RFC 8291 + VAPID RFC 8292), sin librerías de fuera.
// La primera vez crea las claves VAPID y las guarda en ajustes_privados.
const URL_DB = (globalThis as any).Deno?.env.get("SUPABASE_URL") ?? "";
const KEY = (globalThis as any).Deno?.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const CONTACTO = "mailto:mifutboljv32@gmail.com";

const te = new TextEncoder();
export const b64u = (b: Uint8Array): string => {
  let s = "";
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
export const deB64u = (s: string): Uint8Array => {
  s = s.replace(/-/g, "+").replace(/_/g, "/");
  while (s.length % 4) s += "=";
  const t = atob(s);
  const b = new Uint8Array(t.length);
  for (let i = 0; i < t.length; i++) b[i] = t.charCodeAt(i);
  return b;
};
const une = (...p: Uint8Array[]): Uint8Array => {
  const o = new Uint8Array(p.reduce((n, x) => n + x.length, 0));
  let i = 0;
  for (const x of p) {
    o.set(x, i);
    i += x.length;
  }
  return o;
};
async function hkdf(salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, n: number): Promise<Uint8Array> {
  const k = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, k, n * 8));
}

/* Claves VAPID nuevas: pública (65 bytes, sin comprimir) y privada (JWK) */
export async function nuevasClaves(): Promise<{ pub: string; priv: string }> {
  const k = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
  const jwk = await crypto.subtle.exportKey("jwk", k.privateKey);
  const pub = new Uint8Array(await crypto.subtle.exportKey("raw", k.publicKey));
  return { pub: b64u(pub), priv: JSON.stringify({ kty: "EC", crv: "P-256", x: jwk.x, y: jwk.y, d: jwk.d }) };
}

/* Cabecera Authorization de VAPID para el servidor de avisos del móvil */
export async function vapid(endpoint: string, pub: string, priv: string): Promise<string> {
  const aud = new URL(endpoint).origin;
  const cab = b64u(te.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const dat = b64u(te.encode(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: CONTACTO })));
  const k = await crypto.subtle.importKey("jwk", { ...JSON.parse(priv), ext: true }, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const firma = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, k, te.encode(cab + "." + dat)));
  return `vapid t=${cab}.${dat}.${b64u(firma)}, k=${pub}`;
}

/* Cifra el aviso para un móvil (aes128gcm, RFC 8291) */
export async function cifra(texto: string, p256dh: string, auth: string): Promise<Uint8Array> {
  const uaPub = deB64u(p256dh),
    secreto = deB64u(auth);
  const as = (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"])) as CryptoKeyPair;
  const asPub = new Uint8Array(await crypto.subtle.exportKey("raw", as.publicKey));
  const ua = await crypto.subtle.importKey("raw", uaPub, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const comun = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: ua }, as.privateKey, 256));
  const ikm = await hkdf(secreto, comun, une(te.encode("WebPush: info\0"), uaPub, asPub), 32);
  const sal = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(sal, ikm, te.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(sal, ikm, te.encode("Content-Encoding: nonce\0"), 12);
  const k = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const claro = une(te.encode(texto), new Uint8Array([2]));
  const cif = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, k, claro));
  const rs = new Uint8Array([0, 0, 16, 0]); // 4096
  return une(sal, rs, new Uint8Array([asPub.length]), asPub, cif);
}

type Aviso = { clave: string; endpoint: string; p256dh: string; auth: string; titulo: string; texto: string; url: string; tag: string };

/* Manda un aviso. Devuelve el código HTTP del servidor de avisos (201 = entregado) */
export async function manda(a: Aviso, pub: string, priv: string): Promise<number> {
  const urgente = a.tag.startsWith("dir-");
  const cuerpo = await cifra(JSON.stringify({ t: a.titulo, b: a.texto, u: a.url, g: a.tag }), a.p256dh, a.auth);
  const r = await fetch(a.endpoint, {
    method: "POST",
    headers: {
      Authorization: await vapid(a.endpoint, pub, priv),
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      TTL: urgente ? "3600" : "86400",
      Urgency: urgente ? "high" : "normal",
      Topic: a.tag.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32),
    },
    body: cuerpo,
  });
  await r.body?.cancel();
  return r.status;
}

async function rpc(nombre: string, cuerpo: unknown = {}): Promise<any> {
  const r = await fetch(`${URL_DB}/rest/v1/rpc/${nombre}`, {
    method: "POST",
    headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify(cuerpo),
  });
  const t = await r.text();
  if (!r.ok) throw new Error(`${nombre}: ${r.status} ${t.slice(0, 200)}`);
  return t ? JSON.parse(t) : null;
}

async function claves(): Promise<{ pub: string; priv: string; clave: string }> {
  let v = await rpc("push_vapid");
  if (!v.pub || !v.priv) {
    const n = await nuevasClaves();
    await rpc("push_vapid_guardar", { p_pub: n.pub, p_priv: n.priv });
    v = await rpc("push_vapid");
  }
  return v;
}

const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "Content-Type": "application/json" } });

async function atiende(req: Request): Promise<Response> {
  if (req.method !== "POST") return json({ error: "Solo POST" }, 405);
  const v = await claves();
  if (!v.clave || req.headers.get("x-push-clave") !== v.clave) return json({ error: "No autorizado" }, 401);
  let enviados = 0,
    fallos = 0;
  const muertos: string[] = [];
  const t0 = Date.now();
  for (let vuelta = 0; vuelta < 10 && Date.now() - t0 < 40000; vuelta++) {
    const L: Aviso[] = (await rpc("push_preparar", { p_max: 30 })) || [];
    if (!L.length) break;
    for (let i = 0; i < L.length; i += 20) {
      const res = await Promise.allSettled(L.slice(i, i + 20).map((a) => manda(a, v.pub, v.priv)));
      res.forEach((x, j) => {
        const a = L[i + j];
        if (x.status === "fulfilled" && x.value >= 200 && x.value < 300) enviados++;
        else {
          fallos++;
          if (x.status === "fulfilled" && (x.value === 404 || x.value === 410)) muertos.push(a.endpoint);
          console.log("aviso no entregado", a.tag, x.status === "fulfilled" ? x.value : String(x.reason));
        }
      });
    }
  }
  if (muertos.length) await rpc("push_muertos", { p_endpoints: [...new Set(muertos)] });
  return json({ ok: true, enviados, fallos, borrados: muertos.length });
}

const D = (globalThis as any).Deno;
if (D?.serve)
  D.serve(async (req: Request) => {
    try {
      return await atiende(req);
    } catch (e) {
      console.log("push-avisos", String(e));
      return json({ error: String(e) }, 500);
    }
  });
