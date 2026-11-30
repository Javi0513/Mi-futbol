(() => {
  /* iPad y iPhone antiguos (iOS 15.3 o anterior) no tienen crypto.randomUUID: lo creamos con getRandomValues */
  if (window.crypto && !crypto.randomUUID)
    crypto.randomUUID = () =>
      "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) =>
        (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16),
      );
  /* Antisuplantación: la app no se deja meter dentro de otra web (clickjacking) */
  try {
    if (window.top !== window.self && window.top.location.origin !== location.origin)
      throw 0;
  } catch (e) {
    document.documentElement.style.display = "none";
    try {
      window.top.location = location.href;
    } catch (x) {}
    return;
  }
  /* Autorreparación: borra el modo sin conexión y las copias guardadas y recarga */
  const EYE =
    '<svg class="ic" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  const EYE_OFF =
    '<svg class="ic" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.94 17.94A10.9 10.9 0 0 1 12 19c-6.5 0-10-7-10-7a18.5 18.5 0 0 1 5.06-5.94M9.9 4.24A10.9 10.9 0 0 1 12 4c6.5 0 10 7 10 7a18.5 18.5 0 0 1-2.16 3.19M1 1l22 22"/><path d="M14.12 14.12a3 3 0 1 1-4.24-4.24"/></svg>';
  document.addEventListener("click", (e) => {
    const b = e.target.closest && e.target.closest(".eye");
    if (!b) return;
    e.preventDefault();
    const inp = b.parentElement.querySelector("input");
    const show = inp.type === "password";
    inp.type = show ? "text" : "password";
    b.innerHTML = show ? EYE_OFF : EYE;
    b.setAttribute("aria-pressed", show ? "true" : "false");
    b.setAttribute(
      "aria-label",
      show ? "Ocultar contraseña" : "Mostrar contraseña",
    );
  });
  async function repairApp() {
    try {
      const rs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(rs.map((r) => r.unregister()));
    } catch (e) {}
    try {
      const ks = await caches.keys();
      await Promise.all(ks.map((k) => caches.delete(k)));
    } catch (e) {}
    location.replace(location.pathname + "?r=" + Date.now());
  }
  document.addEventListener("click", (e) => {
    if (e.target.closest && e.target.closest("[data-repair]")) {
      e.preventDefault();
      repairApp();
    }
  });
  if (!window.supabase) {
    let tried = false;
    try {
      tried = sessionStorage.getItem("repaired");
      sessionStorage.setItem("repaired", "1");
    } catch (e) {}
    if (!tried) {
      repairApp();
      return;
    }
    const m = document.getElementById("loginmsg");
    if (m)
      m.innerHTML =
        '<div class="message" role="alert"><span>No se han cargado todos los archivos de la app.</span><button type="button" class="lnk" data-repair>Reparar</button></div>';
    return;
  }
  const c = window.APP_CONFIG || {};
  /* App Android (Google Play). Hasta la v11.16 allí no se mostraba el pago con Stripe.
     v11.17: Javi decide mostrar el pago también en Android (botones que llevan a Stripe).
     Para volver a ocultarlo, pon ocultarPagoAndroid: true en config.js.
     v11.29: la app ya es pública en Google Play → ocultarPagoAndroid: true (norma de pagos de Google Play). */
  const enAndroid = c.ocultarPagoAndroid === true && (() => {
    try {
      if (/^android-app:\/\/com\.monetizaplus\.mifutbol/.test(document.referrer))
        sessionStorage.setItem("mf_twa", "1");
      return sessionStorage.getItem("mf_twa") === "1";
    } catch (e) {
      return /^android-app:/.test(document.referrer);
    }
  })();
  const TERMS_VERSION = "2026-10";
  const db = window.supabase.createClient(c.supabaseUrl, c.supabaseAnonKey);
  /* Supervisor del club: mientras miras los datos de otro entrenador (viendo),
     la app no puede guardar, cambiar ni borrar nada en la base de datos. */
  let viendo = null;
  const SOLO_VER = "Estás viendo los datos de otro entrenador: solo puedes mirar, no cambiar nada.";
  const dbFrom = db.from.bind(db);
  db.from = (t) => {
    let q = dbFrom(t);
    if (!viendo) return q;
    const no = new Proxy(() => {}, {
      get: (o, k) => (k === "then" ? (ok) => ok({ data: null, error: { message: SOLO_VER } }) : () => no),
    });
    return new Proxy(q, {
      get: (o, k) =>
        ["insert", "update", "upsert", "delete"].includes(k)
          ? () => no
          : typeof o[k] === "function"
            ? o[k].bind(o)
            : o[k],
    });
  };
  /* Enlace público de un directo: ?directo=<código>. Se ve sin cuenta. */
  const PUB = (() => {
    let t = new URLSearchParams(location.search).get("directo") || "";
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(t)
      ? t
      : null;
  })();
  /* Enlace del equipo para los jugadores: ?equipo=<código>. Se ve sin cuenta. */
  const EQ = (() => {
    let t = new URLSearchParams(location.search).get("equipo") || "";
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(t) ? t : null;
  })();
  /* Enlace del preparador físico: ?carga=<código>. Solo para mirar, sin cuenta (v11.6). */
  const PF = (() => {
    let t = new URLSearchParams(location.search).get("carga") || "";
    return !EQ && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(t) ? t : null;
  })();
  /* Enlace del anotador del directo: ?anotar=<código>. Otra persona apunta los goles sin cuenta (v11.8). */
  const AN = (() => {
    let t = new URLSearchParams(location.search).get("anotar") || "";
    return !PUB && !EQ && !PF && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(t) ? t : null;
  })();
  const state = {
    mode: "7",
    tab: c.noInicio ? "plantilla" : "inicio",
    players: [],
    matches: [],
    draft: null,
    editing: null,
    selectedSlot: null,
    selectedChip: null,
    justDragged: false,
    playerId: null,
    busy: false,
    live: null,
    livePick: false,
    teams: [],
    teamsOk: false,
    team: {},
    trainings: [],
    trOk: false,
    circs: [],
    ciOk: false,
    cgOk: false,
    ejOk: false,
    egOk: false,
    ejGuard: [],
    trMonth: "",
    trDay: "",
    boardMenu: false,
    boardPick: null,
  };
  const MODES = {
    7: { name: "Fútbol 7", n: 7, maxP: 10, maxM: 5, maxE: 5, cap: 14 },
    11: { name: "Fútbol 11", n: 11, maxP: 16, maxM: 5, maxE: 5, cap: 0 },
    fs: { name: "Fútbol sala", n: 5, maxP: 10, maxM: 5, maxE: 5, cap: 14 },
  };
  const MN = (k) => (MODES[k || state.mode] || MODES["7"]).name,
    MFN = (k) => (k === "fs" ? "fs" : "f" + k);
  const mk = (...L) => {
    const n = L.length,
      o = [["POR", 50, 92]];
    L.forEach((c, li) => {
      const y = Math.round((76 - li * (52 / (n - 1))) * 10) / 10,
        lab = li === 0 ? "DEF" : li === n - 1 ? "ATA" : "MED",
        m = c === 2 ? 30 : c === 3 ? 19 : c === 4 ? 13 : 10;
      for (let k = 0; k < c; k++)
        o.push([
          lab,
          c === 1
            ? 50
            : Math.round((m + (k * (100 - 2 * m)) / (c - 1)) * 10) / 10,
          y,
        ]);
    });
    return o;
  };
  function fieldMarks() {
    let base =
      '<div class="wm"></div><div class="line mid"></div><div class="circle"></div><div class="spot"></div><div class="box t"></div><div class="box b"></div>';
    return (
      base +
      (state.mode === "fs"
        ? '<div class="pen t"></div><div class="pen b"></div><div class="pen2 t"></div><div class="pen2 b"></div><div class="corner c1"></div><div class="corner c2"></div><div class="corner c3"></div><div class="corner c4"></div>'
        : '<div class="six t"></div><div class="six b"></div>')
    );
  }
  const formations = {
    fs: {
      "2-2": mk(2, 2),
      "1-2-1": mk(1, 2, 1),
      "3-1": mk(3, 1),
      "1-1-2": mk(1, 1, 2),
    },
    7: {
      "2-3-1": mk(2, 3, 1),
      "3-2-1": mk(3, 2, 1),
      "3-3": mk(3, 3),
      "2-2-2": mk(2, 2, 2),
      "3-1-2": mk(3, 1, 2),
      "1-3-2": mk(1, 3, 2),
      "1-2-3": mk(1, 2, 3),
      "2-1-2-1": mk(2, 1, 2, 1),
    },
    11: {
      "4-3-3": mk(4, 3, 3),
      "4-4-2": mk(4, 4, 2),
      "3-4-3": mk(3, 4, 3),
      "4-2-3-1": mk(4, 2, 3, 1),
      "4-5-1": mk(4, 5, 1),
      "3-5-2": mk(3, 5, 2),
      "5-3-2": mk(5, 3, 2),
      "5-4-1": mk(5, 4, 1),
      "4-1-4-1": mk(4, 1, 4, 1),
      "4-3-2-1": mk(4, 3, 2, 1),
      "4-4-1-1": mk(4, 4, 1, 1),
    },
  };

  const IC = {
    users:
      '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    calendar:
      '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
    chart:
      '<path d="M3 3v18h18"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    pencil: '<path d="M17 3a2.85 2.85 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/>',
    trash:
      '<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
    download:
      '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>',
    image:
      '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21"/>',
    eraser:
      '<path d="m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21"/><path d="M22 21H7"/><path d="m5 11 9 9"/>',
    logout:
      '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',
    back: '<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>',
    eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    penline:
      '<path d="M12 20h9"/><path d="M16.4 3.6a2.1 2.1 0 0 1 3 3L7.4 18.6a2 2 0 0 1-.9.5l-3 .9a.5.5 0 0 1-.6-.6l.9-3a2 2 0 0 1 .5-.9z"/>',
    arrow: '<path d="M7 17 17 7"/><path d="M7 7h10v10"/>',
    arrowd: '<path d="M4 20l1.8-1.8M9 15l1.8-1.8M14 10l1.8-1.8"/><path d="M10 5h9v9"/>',
    tsz: '<circle cx="7" cy="15" r="3.5"/><circle cx="16" cy="9" r="5.5"/>',
    live: '<circle cx="12" cy="12" r="2"/><path d="M16.2 7.8a6 6 0 0 1 0 8.5M7.8 16.2a6 6 0 0 1 0-8.5M19.1 4.9a10 10 0 0 1 0 14.2M4.9 19.1a10 10 0 0 1 0-14.2"/>',
    share: '<path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><path d="m16 6-4-4-4 4"/><path d="M12 2v13"/>',
    undo: '<path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/>',
    whistle:
      '<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="m9 14 2 2 4-4"/>',
    play: '<path d="M7 4.5v15l12-7.5z"/>',
    stop: '<rect x="6" y="6" width="12" height="12" rx="1.5"/>',
    left: '<path d="m15 18-6-6 6-6"/>',
    right: '<path d="m9 18 6-6-6-6"/>',
    film: '<rect x="2" y="6" width="14" height="12" rx="2"/><path d="m22 8-6 4 6 4z"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
    hand: '<path d="M18 11V6a2 2 0 0 0-4 0v5"/><path d="M14 10V4a2 2 0 0 0-4 0v6"/><path d="M10 10.5V6a2 2 0 0 0-4 0v8"/><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-6-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"/>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
    maximize:
      '<path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-3"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/>',
  };
  const ic = (n, s = 20) =>
    `<svg class="ic" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[n]}</svg>`;
  const empty = (i, t, s) =>
    `<div class="blank">${ic(i, 34)}<b>${t}</b><span>${s}</span></div>`;
  const mini = (t) =>
    `<div class="mini" aria-label="${t.games} partidos, ${t.minutes} minutos, ${t.goals} goles, ${t.starts} titularidades${t.amarillas ? ", " + t.amarillas + " amarillas" : ""}${t.rojas ? ", " + t.rojas + " rojas" : ""}"><span><b>${t.games}</b>partidos</span><span><b>${t.minutes}</b>min</span><span><b>${t.goals}</b>goles</span><span><b>${t.starts}</b>titular</span>${t.cap ? `<span><b>${t.cap}</b>capitán</span>` : ""}${t.amarillas ? `<span class="tjm"><i class="tj a"></i><b>${t.amarillas}</b></span>` : ""}${t.rojas ? `<span class="tjm"><i class="tj r"></i><b>${t.rojas}</b></span>` : ""}</div>`;
  /* Robos, pérdidas, tiros… de la temporada (solo los que tengan algo) */
  const miniSt = (t) => {
    let v = [
      ["rob", "robos"],
      ["per", "pérdidas"],
      ["tir", "tiros", t.tp + t.tf],
      ["tp", "a puerta"],
      ["par", "paradas"],
      ["asi", "asist."],
      ["fal", "faltas"],
    ].filter((z) => (z[2] ?? t[z[0]]) > 0);
    return v.length ? `<div class="mini mst">${v.map((z) => `<span><b>${z[2] ?? t[z[0]]}</b>${z[1]}</span>`).join("")}</div>` : "";
  };
  const MES = [
    "ene",
    "feb",
    "mar",
    "abr",
    "may",
    "jun",
    "jul",
    "ago",
    "sep",
    "oct",
    "nov",
    "dic",
  ];
  const dtile = (f) => {
    let p = String(f || "").split("-");
    return `<div class="dtile" role="img" aria-label="${esc(f)}"><b>${esc(p[2] || "·")}</b><span>${MES[Number(p[1]) - 1] || ""}</span></div>`;
  };
  let lastKey = "",
    noteT;

  const $ = (id) => document.getElementById(id),
    esc = (v) =>
      String(v ?? "").replace(
        /[&<>"']/g,
        (x) =>
          ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;",
          })[x],
      ),
    avatar = (p, z) =>
      p?.foto?.startsWith("data:")
        ? `<img class="avatar${z ? " zoomable" : ""}" src="${esc(p.foto)}" alt="${z ? "Ampliar foto de " + esc(p.nombre) : ""}"${z ? ' tabindex="0" role="button"' : ""}>`
        : `<div class="avatar">${esc((p?.nombre || "?")[0].toUpperCase())}</div>`,
    modeCount = () => MODES[state.mode].n,
    /* Equipos: varios por modalidad. Sin equipo guardado = el primero de su modalidad. */
    teamsOf = (k) =>
      state.teams
        .filter((t) => t.modalidad === (k || state.mode))
        .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at))),
    curTeam = (k) => {
      let L = teamsOf(k),
        id = state.team[k || state.mode];
      return L.some((t) => t.id === id) ? id : L[0] ? L[0].id : null;
    },
    teamOf = (x) => {
      let L = teamsOf(x.modalidad);
      return L.some((t) => t.id === x.equipo_id)
        ? x.equipo_id
        : L[0]
          ? L[0].id
          : null;
    },
    inTeam = (x) => x.modalidad === state.mode && teamOf(x) === curTeam(),
    teamName = (k, id) =>
      (state.teams.find((t) => t.id === (id === undefined ? curTeam(k) : id)) || {})
        .nombre || "Mi equipo",
    roster = () =>
      state.players
        .filter(inTeam)
        .sort((a, b) => a.nombre.localeCompare(b.nombre, "es")),
    games = () =>
      state.matches
        .filter(inTeam)
        .sort((a, b) => b.fecha.localeCompare(a.fecha)),
    entries = (m) =>
      Array.isArray(m.participaciones) ? m.participaciones : [],
    name = (id) => state.players.find((p) => p.id === id)?.nombre || "Jugador";
  /* Dorsal del jugador como texto ("" si no tiene). */
  const dorsal = (p) => {
    let n = p ? parseInt(p.dorsal) : NaN;
    return n >= 0 && n <= 99 ? String(n) : "";
  };
  /* Datos del partido (dentro de alineacion): capitan, portero, cambios [{id,m,sale,entra}]
     y tarjetas [{id,m,pid,c:"a"|"r"}]. Los que vienen del Directo llevan lv:1. */
  const dname = (id) => {
      let d = dorsal(state.players.find((p) => p.id === id));
      return (d ? d + " · " : "") + name(id);
    },
    gkOf = (al, ids) => {
      let g = al && al.portero;
      if (g && (!ids || ids.includes(g))) return g;
      return (al && al.slots && al.slots[0]) || "";
    },
    mdList = (al, k) =>
      (al && Array.isArray(al[k]) ? al[k] : []).filter((z) => z && typeof z === "object"),
    rid = () => Math.random().toString(36).slice(2, 10);
  /* Minutos jugados según titulares, cambios y expulsiones (roja o 2ª amarilla). */
  function calcMin(players, cambios, tarjetas, total) {
    let on = {},
      out = {},
      am = {},
      ev = [];
    players.forEach((p) => {
      out[p.id] = 0;
      if (p.starter) on[p.id] = 0;
    });
    cambios.forEach((c) => ev.push({ m: Number(c.m) || 0, s: c.sale, e: c.entra }));
    tarjetas
      .slice()
      .sort((a, b) => (Number(a.m) || 0) - (Number(b.m) || 0))
      .forEach((t) => {
        if (t.c === "a") am[t.pid] = (am[t.pid] || 0) + 1;
        if (t.c === "r" || am[t.pid] === 2) ev.push({ m: Number(t.m) || 0, s: t.pid, x: 1 });
      });
    ev.sort((a, b) => a.m - b.m);
    let fuera = {};
    ev.forEach((e) => {
      let m = Math.min(total, Math.max(0, e.m));
      if (e.s in on) {
        out[e.s] += m - on[e.s];
        delete on[e.s];
      }
      if (e.x) fuera[e.s] = 1;
      if (e.e && e.e in out && !(e.e in on) && !fuera[e.e]) on[e.e] = m;
    });
    Object.keys(on).forEach((id) => (out[id] += total - on[id]));
    return out;
  }
  /* Estadísticas de cada jugador en el partido (v11.2). Van en su ficha de convocado:
     st {rob, per, tp, tf, par, asi, fal}. [clave, botón, plural, corto] */
  const ESTP = [
      ["rob", "Robo", "Balones robados", "Rob."],
      ["per", "Pérdida", "Balones perdidos", "Pérd."],
      ["tp", "Tiro a puerta", "Tiros a puerta", "T. pta"],
      ["tf", "Tiro fuera", "Tiros fuera", "T. fuera"],
      ["par", "Parada", "Paradas", "Par."],
      ["asi", "Asistencia", "Asistencias", "Asist."],
      ["fal", "Falta", "Faltas cometidas", "Faltas"],
    ],
    stv = (e, k) => Math.max(0, Number(e && e.st && e.st[k]) || 0);
  /* Suma (o pone, si fija) un dato: crea un objeto nuevo para no tocar la copia del partido guardado */
  function stSet(e, k, v, fija) {
    let s = { ...(e.st && typeof e.st === "object" ? e.st : {}) };
    s[k] = Math.min(999, Math.max(0, fija ? Number(v) || 0 : (Number(s[k]) || 0) + v));
    /* Minuto de cada dato apuntado en el Directo (stm {clave: [minutos]}, v11.21): nunca más que el total */
    if (e.stm && Array.isArray(e.stm[k]) && e.stm[k].length > s[k]) {
      let t = { ...e.stm };
      t[k] = fija ? t[k].slice(0, s[k]) : t[k].slice(0, -1);
      if (!t[k].length) delete t[k];
      if (Object.keys(t).length) e.stm = t;
      else delete e.stm;
    }
    /* Marcas en el campo (loc, v11.27): nunca más que el total */
    if (Array.isArray(e.loc)) locTrim(e, k, s[k] || 0);
    if (!s[k]) delete s[k];
    if (Object.keys(s).length) e.st = s;
    else delete e.st;
  }
  function parseJson(v, fb) {
    if (v && typeof v === "object") return v;
    try {
      let x = JSON.parse(v || "");
      return x && typeof x === "object" ? x : fb;
    } catch {
      return fb;
    }
  }
  function friendly(t) {
    t = String(t || "");
    if (/Failed to fetch|NetworkError|Load failed|network/i.test(t))
      return "Sin conexión con el servidor. Revisa tu internet e inténtalo de nuevo.";
    if (/JWT|expired|not authenticated/i.test(t))
      return "Tu sesión ha caducado. Cierra sesión y vuelve a entrar.";
    if (/row-level security|violates row/i.test(t))
      return "No tienes permiso para hacer eso.";
    if (/duplicate key|already exists/i.test(t)) return "Eso ya existe.";
    if (/violates check constraint/i.test(t))
      return /foto/i.test(t)
        ? "La foto es demasiado grande. Prueba con otra."
        : "Algún dato no es válido. Revísalo e inténtalo de nuevo.";
    return t;
  }
  function note(t, ok = false) {
    if (/LIMITE_PLAN/.test(t || "")) {
      $("modal").classList.add("hidden");
      showInfo(state.tab === "entrenos" ? "proentreno" : "pro");
      return;
    }
    if (!ok) t = friendly(t);
    clearTimeout(noteT);
    $("message").innerHTML = t
      ? `<div class="message ${ok ? "ok" : ""}" role="${ok ? "status" : "alert"}"><span>${esc(t)}</span><button class="x" data-dismiss aria-label="Cerrar aviso">${ic("x", 18)}</button></div>`
      : "";
    if (t && ok)
      noteT = setTimeout(() => {
        $("message").innerHTML = "";
      }, 4500);
  }
  async function load() {
    if (viendo) return render();
    /* Sin conexión con la cuenta no se carga nada: se dejaría la plantilla y el directo vacíos */
    if (sesPerdida) return render();
    let [{ data: ps, error: pe }, { data: ms, error: me }, tr, en, ci, cg, ej, eg, lu] = await Promise.all([
      db
        .from("futbol_personal_jugadores")
        .select("*")
        .order("nombre"),
      db
        .from("futbol_personal_partidos")
        .select("*")
        .order("fecha", { ascending: false }),
      (async () => {
        try {
          return await db.from("equipos").select("*").order("created_at");
        } catch (e) {
          return { data: null, error: e };
        }
      })(),
      (async () => {
        try {
          return await db.from("entrenamientos").select("*").order("fecha");
        } catch (e) {
          return { data: null, error: e };
        }
      })(),
      (async () => {
        try {
          return await db.from("circuitos").select("*").order("created_at");
        } catch (e) {
          return { data: null, error: e };
        }
      })(),
      (async () => {
        try {
          return await db.from("entrenamientos").select("id,carga").limit(1);
        } catch (e) {
          return { data: null, error: e };
        }
      })(),
      (async () => {
        try {
          return await db.from("entrenamientos").select("id,ejercicios").limit(1);
        } catch (e) {
          return { data: null, error: e };
        }
      })(),
      (async () => {
        try {
          return await db.from("ejercicios_guardados").select("*").order("created_at");
        } catch (e) {
          return { data: null, error: e };
        }
      })(),
      (async () => {
        try {
          return await db.from("entrenamientos").select("id,lugar").limit(1);
        } catch (e) {
          return { data: null, error: e };
        }
      })(),
    ]);
    if (pe || me) throw pe || me;
    state.teamsOk = !tr.error;
    state.teams = tr.data || [];
    state.trOk = !en.error;
    /* Circuitos (v10.4): si falta ejecutar supabase-circuitos.sql, la app sigue igual sin ellos */
    state.ciOk = state.trOk && !!ci && !ci.error;
    /* Carga física (v10.5): hace falta la columna entrenamientos.carga (supabase-carga.sql) */
    state.cgOk = state.trOk && !!cg && !cg.error;
    /* Ejercicios sueltos (v11.0): hace falta la columna entrenamientos.ejercicios (supabase-ejercicios.sql) */
    state.ejOk = state.trOk && !!ej && !ej.error;
    /* Mis ejercicios (v11.1): tabla ejercicios_guardados (supabase-mis-ejercicios.sql) */
    state.egOk = state.ejOk && !!eg && !eg.error;
    /* Campo de los entrenos (v11.44): columna entrenamientos.lugar (supabase-ubicacion.sql) */
    state.lugOk = state.trOk && !!lu && !lu.error;
    state.ejGuard = ((eg && eg.data) || []).map((x) => ({ id: x.id, s: ejDe([parseJson(x.datos, {})])[0] })).filter((x) => x.s);
    state.circs = ((ci && ci.data) || []).map((x) => ({ id: x.id, c: ciLimpio(parseJson(x.datos, {})) }));
    state.trainings = (en.data || []).map((x) => ({
      ...x,
      asistencia: parseJson(x.asistencia, {}),
    }));
    try {
      state.team = JSON.parse(localStorage.getItem("mf_equipo_sel") || "{}") || {};
    } catch (e) {}
    state.players = ps || [];
    state.matches = (ms || []).map((m) => ({
      ...m,
      participaciones: parseJson(m.participaciones, []),
      alineacion: parseJson(m.alineacion, {}),
    }));
    await Promise.all([espCarga(), jgCarga()]);
    await loadLive();
    render();
  }
  function totals(pid) {
    return games().reduce(
      (r, m) => {
        let e = entries(m).find((x) => x.id === pid);
        if (e) {
          r.games++;
          r.starts += e.starter ? 1 : 0;
          r.minutes += Number(e.minutes) || 0;
          r.goals += Math.max(0, Number(e.goals) || 0);
          ESTP.forEach((s) => (r[s[0]] += stv(e, s[0])));
          mdList(m.alineacion, "tarjetas").forEach((t) => {
            if (t.pid === pid) r[t.c === "r" ? "rojas" : "amarillas"]++;
          });
          if (m.alineacion && m.alineacion.capitan === pid) r.cap++;
        }
        return r;
      },
      { games: 0, starts: 0, minutes: 0, goals: 0, amarillas: 0, rojas: 0, cap: 0, rob: 0, per: 0, tp: 0, tf: 0, par: 0, asi: 0, fal: 0 },
    );
  }
  /* ===== Porteros y minutos de los goles (v11.64, idea de un entrenador Pro que lo llevaba en Excel) =====
     Goles con minuto: los del Directo (eventos f = nuestro, c = rival) o, si el partido no se llevó en
     Directo, los minutos que el entrenador apunta en «Datos del partido» (alineacion.gmin {f:[..], c:[..]}).
     Cada gol en contra se le apunta al portero que estaba en el campo en ese minuto (el portero del
     partido y los cambios en los que sale el portero). Plan gratuito: últimos GK_LIBRE partidos; Pro: todos. */
  const GK_LIBRE = 5;
  const pmOf = (m) => {
    let al = m.alineacion || {},
      x = liveRows[m.id];
    return Number(al.parte) || (x && Number(x.parte_min)) || parteDe(m.modalidad, teamOf(m)) || 25;
  };
  const gminLista = (v) =>
    (Array.isArray(v) ? v : [])
      .map((n) => parseInt(n))
      .filter((n) => n >= 0 && n <= 130)
      .slice(0, 40);
  /* Minutos de los goles de un partido: {f:[{m,p}], c:[{m,p}], dir: si vienen del Directo} */
  function golMins(m) {
    let x = liveRows[m.id],
      ev = x && Array.isArray(x.eventos) ? x.eventos : [],
      g = ev.filter((z) => z && (z.t === "f" || z.t === "c" || !z.t));
    if (g.length)
      return {
        dir: true,
        f: g.filter((z) => z.t !== "c").map((z) => ({ m: Number(z.m) || 0, p: z.p })),
        c: g.filter((z) => z.t === "c").map((z) => ({ m: Number(z.m) || 0, p: z.p })),
      };
    let G = (m.alineacion && m.alineacion.gmin) || {};
    return { dir: false, f: gminLista(G.f).map((n) => ({ m: n })), c: gminLista(G.c).map((n) => ({ m: n })) };
  }
  /* Tramo (0-5) de un minuto: cada parte en tres trozos iguales. */
  function tramoDe(mi, p, pm) {
    let h = p === 1 || p === 2 ? p : mi <= pm ? 1 : 2,
      w = h === 1 ? mi : mi - pm,
      t = w <= 0 ? 0 : Math.min(2, Math.ceil(w / (pm / 3)) - 1);
    return (h - 1) * 3 + Math.max(0, t);
  }
  function tramoTxt(i, pm) {
    let h = i < 3 ? 0 : 1,
      t = i % 3,
      b = (k) => Math.round((k * pm) / 3) + h * pm,
      a = t || h ? b(t) + 1 : 0;
    return `${a}-${b(t + 1)}'`;
  }
  /* Partidos que cuentan: con resultado o con goles apuntados; gratis, los últimos GK_LIBRE. */
  function gkPartidos() {
    let G = games()
      .filter((m) => (m.alineacion && m.alineacion.resultado) || liveRows[m.id])
      .sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)));
    return esPro() ? G : G.slice(0, GK_LIBRE);
  }
  function gkStats(G) {
    let R = {},
      row = (id) => (R[id] = R[id] || { id, pj: 0, min: 0, par: 0, gc: 0, cero: 0 });
    G.forEach((m) => {
      let al = m.alineacion || {},
        E = entries(m),
        ids = E.map((e) => e.id),
        gk0 = gkOf(al, ids),
        pm = pmOf(m),
        tot = pm * 2,
        gm = golMins(m),
        r = al.resultado;
      E.forEach((e) => {
        let p = stv(e, "par");
        if (p) row(e.id).par += p;
      });
      if (!gk0 || !ids.includes(gk0)) return;
      let tl = [{ id: gk0, d: 0 }];
      mdList(al, "cambios")
        .slice()
        .sort((a, b) => (Number(a.m) || 0) - (Number(b.m) || 0))
        .forEach((c) => {
          if (c.sale === tl[tl.length - 1].id && c.entra && ids.includes(c.entra)) tl.push({ id: c.entra, d: c.ds ? pm : Number(c.m) || 0 });
        });
      tl.forEach((s, i) => {
        let h = i + 1 < tl.length ? tl[i + 1].d : tot,
          e = E.find((z) => z.id === s.id),
          mins = tl.length === 1 ? Number(e && e.minutes) || tot : Math.max(0, h - s.d);
        row(s.id).pj++;
        R[s.id].min += mins;
      });
      let enc = {};
      gm.c.forEach((g) => {
        let s = tl.filter((z) => z.d < g.m || z.d === 0).pop() || tl[0];
        enc[s.id] = (enc[s.id] || 0) + 1;
      });
      let gc = r ? Math.max(0, Number(r.gc) || 0) : gm.c.length,
        resto = Math.max(0, gc - gm.c.length);
      if (resto) enc[gk0] = (enc[gk0] || 0) + resto;
      tl.forEach((s) => (R[s.id].gc += enc[s.id] || 0));
      if (r && gc === 0 && tl.length === 1) R[gk0].cero++;
    });
    return Object.values(R)
      .filter((x) => x.pj || x.par)
      .sort((a, b) => b.pj - a.pj || b.min - a.min || b.par - a.par);
  }
  function tramoStats(G) {
    let pm = parteDe(state.mode, curTeam()) || 25,
      T = [0, 1, 2, 3, 4, 5].map((i) => ({ i, t: tramoTxt(i, pm), f: 0, c: 0 })),
      sin = { f: 0, c: 0 },
      n = 0;
    G.forEach((m) => {
      let g = golMins(m),
        r = m.alineacion && m.alineacion.resultado,
        p = pmOf(m);
      if (g.f.length || g.c.length) n++;
      g.f.forEach((z) => T[tramoDe(z.m, z.p, p)].f++);
      g.c.forEach((z) => T[tramoDe(z.m, z.p, p)].c++);
      if (r) {
        sin.f += Math.max(0, (Number(r.gf) || 0) - g.f.length);
        sin.c += Math.max(0, (Number(r.gc) || 0) - g.c.length);
      }
    });
    let F = T.reduce((a, x) => a + x.f, 0),
      C = T.reduce((a, x) => a + x.c, 0);
    return { T, F, C, sin, n, pm };
  }
  const gkPct = (a, b) => (b ? Math.round((a * 100) / b) : 0);
  function gkPanel() {
    let G = gkPartidos(),
      L = gkStats(G),
      todos = games().filter((m) => (m.alineacion && m.alineacion.resultado) || liveRows[m.id]).length,
      lim = !esPro() && todos > GK_LIBRE ? `<p class="hint gk-lim">Plan gratuito: se cuentan tus <b>últimos ${GK_LIBRE} partidos</b>. Con el plan Pro, toda la temporada. <button type="button" class="linkb" data-ini="pro">Ver el plan Pro</button></p>` : "";
    let gk = L.filter((x) => x.pj);
    let body = gk.length
      ? `<div class="gk-list">${gk
          .map((x) => {
            let pc = x.par + x.gc ? gkPct(x.par, x.par + x.gc) : null;
            return `<div class="gk-row"><div class="gk-n"><b>${esc(dname(x.id))}</b><small>${x.pj} ${x.pj === 1 ? "partido" : "partidos"} · ${x.min}'${x.cero ? ` · ${x.cero} ${x.cero === 1 ? "portería" : "porterías"} a cero` : ""}</small></div><div class="gk-k"><span><b>${x.par}</b><small>${x.par === 1 ? "parada" : "paradas"}</small></span><span class="gc"><b>${x.gc}</b><small>${x.gc === 1 ? "gol encajado" : "goles encajados"}</small></span><span><b>${x.pj ? (Math.round((x.gc / x.pj) * 10) / 10).toString().replace(".", ",") : 0}</b><small>encajados por partido</small></span><span class="pc"><b>${pc === null ? "–" : pc + "%"}</b><small>de paradas</small></span></div>${pc === null ? "" : `<div class="gk-bar" role="img" aria-label="${pc}% de tiros a puerta parados"><i style="width:${pc}%"></i></div>`}</div>`;
          })
          .join("")}</div><p class="hint">«% de paradas» = paradas ÷ (paradas + goles encajados). Las paradas se apuntan en el Directo (botón «Parada» del portero) o al editar el partido. Cada gol en contra cuenta para el portero que estaba en el campo en ese minuto; si cambias de portero, ponlo en «Cambios».</p>`
      : `<p class="muted">Elige el portero en cada partido (en «Datos del partido» o en el Directo) y apunta sus paradas: aquí verás paradas, goles encajados y % de paradas de cada portero.</p>`;
    return `<section class="panel gk-p"><div class="kicker">Porteros</div><h2 class="h2s">Paradas y goles encajados</h2>${lim}${body}</section>`;
  }
  function tramoPanel() {
    let S = tramoStats(gkPartidos()),
      mx = Math.max(1, ...S.T.map((x) => Math.max(x.f, x.c))),
      top = S.F ? S.T.slice().sort((a, b) => b.f - a.f)[0] : null,
      topC = S.C ? S.T.slice().sort((a, b) => b.c - a.c)[0] : null,
      h1 = S.T.slice(0, 3).reduce((a, x) => a + x.f, 0),
      sinTxt = S.sin.f + S.sin.c ? `<p class="hint">${S.sin.f + S.sin.c} ${S.sin.f + S.sin.c === 1 ? "gol no tiene" : "goles no tienen"} minuto y no cuentan aquí. Llévalos en el Directo o apunta el minuto en «Datos del partido» al editar el partido.</p>` : "";
    if (!S.F && !S.C)
      return `<section class="panel tr-p"><div class="kicker">Goles por minutos</div><h2 class="h2s">¿En qué minutos marcamos?</h2><p class="muted">Lleva los partidos en el Directo (cada gol se guarda con su minuto) o apunta el minuto de los goles al editar el partido, y aquí verás en qué tramos marcáis y encajáis más, con porcentajes.</p>${sinTxt}</section>`;
    return `<section class="panel tr-p"><div class="kicker">Goles por minutos</div><h2 class="h2s">¿En qué minutos marcamos?</h2>${top ? `<p class="tr-top">Donde más marcáis: <b>${top.t}</b> · ${gkPct(top.f, S.F)} % de los goles${topC ? `<br>Donde más encajáis: <b>${topC.t}</b> · ${gkPct(topC.c, S.C)} %` : ""}</p>` : ""}<div class="tr-t" role="table" aria-label="Goles por tramos de minutos"><div class="tr-r tr-h" role="row"><span role="columnheader">Minutos</span><span role="columnheader">A favor</span><span role="columnheader">En contra</span></div>${S.T.map(
      (x) =>
        `${x.i === 3 ? '<div class="tr-sep" role="presentation">2ª parte</div>' : x.i === 0 ? '<div class="tr-sep" role="presentation">1ª parte</div>' : ""}<div class="tr-r" role="row"><span role="cell"><b>${x.t}</b></span><span role="cell" class="tr-c"><i class="tr-b f" style="width:${Math.round((x.f / mx) * 100)}%"></i><em>${x.f} · ${gkPct(x.f, S.F)} %</em></span><span role="cell" class="tr-c"><i class="tr-b c" style="width:${Math.round((x.c / mx) * 100)}%"></i><em>${x.c} · ${gkPct(x.c, S.C)} %</em></span></div>`,
    ).join("")}</div><p class="muted tr-pie">${S.F} goles a favor y ${S.C} en contra con minuto, en ${S.n} ${S.n === 1 ? "partido" : "partidos"} · 1ª parte ${gkPct(h1, S.F)} % de vuestros goles, 2ª parte ${S.F ? 100 - gkPct(h1, S.F) : 0} %. El último tramo de cada parte incluye el descuento.</p>${sinTxt}</section>`;
  }
  function render() {
    directoRecuerda();
    lvLocSync();
    try {
      finProAviso();
    } catch (e) {}
    let eo = entrenosOn();
    if (!eo && state.tab === "entrenos") state.tab = "plantilla";
    document.querySelectorAll("[data-mode]").forEach((b) => {
      let on = b.dataset.mode === state.mode;
      b.classList.toggle("on", on);
      b.setAttribute("aria-pressed", String(on));
    });
    document.querySelectorAll("[data-tab]").forEach((b) => {
      let on = b.dataset.tab === state.tab;
      b.classList.toggle("on", on);
      if (on) b.setAttribute("aria-current", "page");
      else b.removeAttribute("aria-current");
    });
    $("trTab").classList.toggle("hidden", !eo);
    let io = iniOn();
    if (!io && state.tab === "inicio") state.tab = "plantilla";
    $("iniTab").classList.toggle("hidden", !io);
    let nd = 4 + (eo ? 1 : 0) + (io ? 1 : 0),
      dk = document.querySelector(".dock");
    dk.classList.toggle("d5", nd === 5);
    dk.classList.toggle("d6", nd === 6);
    $("stats").classList.toggle("hidden", state.tab === "inicio" && !state.draft && !state.live);
    $("teams").innerHTML = teamBar();
    let all = games().flatMap(entries);
    $("stats").innerHTML = [
      ["Jugadores", roster().length],
      ["Partidos", games().length],
      ["Minutos", all.reduce((a, x) => a + (Number(x.minutes) || 0), 0)],
      ["Goles", all.reduce((a, x) => a + Math.max(0, Number(x.goals) || 0), 0)],
    ]
      .map(
        (x) => `<div class="stat"><small>${x[0]}</small><b>${x[1]}</b></div>`,
      )
      .join("");
    let v = $("view"),
      key =
        state.mode + state.tab + (state.draft ? "e" : "") + (state.live ? "l" : "");
    /* Móvil en horizontal: la pizarra se abre a pantalla completa (no cabe con la cabecera). */
    if (state.tab !== "pizarra" || state.draft) state.present = false;
    else if (boardPhoneLand() && !state.presentOff && !state.present) {
      state.present = true;
      state.autoPres = true;
    }
    document.body.classList.toggle("presenting", !!state.present);
    document.body.classList.toggle(
      "tab-pizarra",
      state.tab === "pizarra" && !state.draft,
    );
    document.body.style.overflow = state.present ? "hidden" : "";
    iniAnim = key !== lastKey;
    v.innerHTML = state.live
      ? liveView()
      : state.draft
      ? editor()
      : state.tab === "inicio"
        ? inicio()
        : state.tab === "plantilla"
        ? players()
        : state.tab === "partidos"
          ? matches()
          : state.tab === "pizarra"
            ? boardView()
            : state.tab === "entrenos"
              ? entrenosView()
              : summary();
    if (!state.draft && state.tab === "pizarra") initBoard();
    espSync();
    if (key !== lastKey && espOk && espDe() && (state.tab === "entrenos" || state.tab === "partidos")) espRefresca();
    if (key !== lastKey) {
      lastKey = key;
      v.classList.remove("enter");
      void v.offsetWidth;
      v.classList.add("enter");
    }
  }
  function teamBar() {
    let L = teamsOf(),
      cur = curTeam(),
      chips = L.length
        ? L.map(
            (t) =>
              `<button type="button" data-team="${esc(t.id)}" class="${t.id === cur ? "on" : ""}" aria-pressed="${t.id === cur}">${esc(t.nombre)}</button>`,
          ).join("")
        : `<button type="button" class="on" aria-pressed="true">Mi equipo</button>`;
    return `<div class="team-chips" role="group" aria-label="Equipos de ${esc(MN())}">${chips}</div><button type="button" class="ib" data-teamact="rename" aria-label="Cambiar el nombre del equipo" title="Cambiar nombre">${ic("pencil", 18)}</button>${L.length > 1 ? `<button type="button" class="ib d" data-teamact="del" aria-label="Borrar este equipo" title="Borrar equipo">${ic("trash", 18)}</button>` : ""}<button type="button" class="ib add" data-teamact="add" aria-label="Añadir otro equipo" title="Añadir equipo">${ic("plus", 18)}<span>Equipo</span></button>${viendo ? "" : `<button type="button" class="ib add esp-b" data-esp="abrir" aria-label="Enlace del equipo para los jugadores" title="Enlace del equipo">${ic("link", 18)}<span>Enlace</span></button>`}${catSel()}`;
  }
  /* Categoría del equipo: marca cuánto dura cada parte (para el Directo y los minutos) */
  /* [clave, nombre, minutos por parte en F7/F11, minutos por parte en fútbol sala] */
  const CATS = [
    ["prebenjamin", "Prebenjamín", 25, 25],
    ["benjamin", "Benjamín", 30, 25],
    ["alevin", "Alevín", 35, 25],
    ["infantil", "Infantil", 40, 25],
    ["cadete", "Cadete", 45, 20],
    ["juvenil", "Juvenil", 45, 20],
    ["senior", "Senior / Aficionado", 45, 20],
  ];
  const catMin = (c, k) => c[(k || state.mode) === "fs" ? 3 : 2];
  const catKey = (k, id) => "mf_cat:" + (id || k || state.mode),
    catOf = (k, id) => {
      let t = state.teams.find((z) => z.id === id),
        c = t && t.categoria;
      if (!c)
        try {
          c = localStorage.getItem(catKey(k, id)) || "";
        } catch (e) {}
      return CATS.find((z) => z[0] === c) || null;
    },
    /* Minutos por parte: los de la categoría del equipo, o los normales de la modalidad */
    parteDe = (k, id) => {
      let c = catOf(k, id);
      return c ? catMin(c, k) : LIVE_PARTE[k] || 30;
    };
  function catSel() {
    let c = catOf(state.mode, curTeam());
    return `<label class="tcat"><span>Categoría</span><select id="teamCat" aria-label="Categoría del equipo"><option value="">Sin categoría (${LIVE_PARTE[state.mode] || 30}' por parte)</option>${CATS.map((z) => `<option value="${z[0]}" ${c && c[0] === z[0] ? "selected" : ""}>${z[1]} · 2 × ${catMin(z)}'</option>`).join("")}</select></label>`;
  }
  async function setCat(v) {
    if (viendo) return note(SOLO_VER), render();
    let id = curTeam(),
      local = false;
    try {
      if (!id && state.teamsOk) id = await firstTeam(teamName());
      if (!id) throw Error("categoria");
      let r = await db.from("equipos").update({ categoria: v || null }).eq("id", id);
      if (r.error) throw r.error;
      try {
        localStorage.removeItem(catKey(state.mode, id));
      } catch (e) {}
    } catch (e) {
      if (!/categor/i.test((e && e.message) || "")) return note(e.message || String(e));
      /* Sin la columna en el servidor: se guarda en este dispositivo */
      local = true;
      try {
        if (v) localStorage.setItem(catKey(state.mode, id), v);
        else localStorage.removeItem(catKey(state.mode, id));
      } catch (z) {}
    }
    await load();
    let c = CATS.find((z) => z[0] === v);
    note(
      (c ? `Categoría ${c[1]}: partes de ${catMin(c)} minutos.` : `Sin categoría: partes de ${LIVE_PARTE[state.mode] || 30} minutos.`) +
        (local ? " De momento se guarda solo en este dispositivo (falta un paso en el servidor)." : ""),
      !local,
    );
  }
  $("teams").addEventListener("change", (e) => {
    if (e.target.id === "teamCat") setCat(e.target.value);
  });
  function pickTeam(id) {
    state.team[state.mode] = id;
    if (!viendo) try {
      localStorage.setItem("mf_equipo_sel", JSON.stringify(state.team));
    } catch (e) {}
  }
  function teamName_ask(def) {
    let n = prompt("Nombre del equipo", def || "");
    if (n === null) return null;
    n = n.trim().slice(0, 40);
    if (!n) {
      note("Escribe un nombre para el equipo.");
      return null;
    }
    return n;
  }
  /* Crea en la base de datos el equipo «virtual» de una modalidad y le pasa sus jugadores y partidos */
  async function firstTeam(nombre) {
    let row = {
        id: crypto.randomUUID(),
        owner_id: curUser,
        modalidad: state.mode,
        nombre: nombre || "Mi equipo",
      },
      r = await db.from("equipos").insert(row);
    if (r.error) throw r.error;
    await Promise.all(
      ["futbol_personal_jugadores", "futbol_personal_partidos"]
        .concat(state.trOk ? ["entrenamientos"] : [])
        .map((tb) =>
        db
          .from(tb)
          .update({ equipo_id: row.id })
          .eq("modalidad", state.mode)
          .is("equipo_id", null),
      ),
    );
    return row.id;
  }
  async function teamAct(k) {
    if (!state.teamsOk)
      return note(
        "Para tener varios equipos falta un paso en el servidor (supabase-equipos.sql).",
      );
    if (!leaveDraft()) return;
    try {
      if (k === "add") {
        if (plan !== "pro") return showInfo("proteam");
        let n = teamName_ask("");
        if (!n) return;
        if (!teamsOf().length) await firstTeam();
        let row = {
            id: crypto.randomUUID(),
            owner_id: curUser,
            modalidad: state.mode,
            nombre: n,
          },
          r = await db.from("equipos").insert(row);
        if (r.error) throw r.error;
        pickTeam(row.id);
        state.draft = null;
        state.live = null;
        await load();
        note(`Equipo «${n}» creado.`, true);
      } else if (k === "rename") {
        let n = teamName_ask(teamName());
        if (!n) return;
        let id = curTeam();
        if (!id) id = await firstTeam(n);
        else {
          let r = await db.from("equipos").update({ nombre: n }).eq("id", id);
          if (r.error) throw r.error;
        }
        await load();
        note("Nombre del equipo guardado.", true);
      } else if (k === "del") {
        let L = teamsOf(),
          id = curTeam();
        if (L.length < 2) return;
        let ps = roster().length,
          ms = games(),
          nm = teamName();
        if (
          !confirm(
            `¿Borrar el equipo «${nm}»? Se borrarán también sus ${ps} jugadores y ${ms.length} partidos${trainings().length ? ` y ${trainings().length} entrenamientos` : ""}. No se puede deshacer.`,
          )
        )
          return;
        let ids = ms.map((m) => m.id);
        if (ids.length)
          await db.from("directos").delete().in("partido_id", ids);
        if (L[0].id === id)
          await Promise.all(
            ["futbol_personal_jugadores", "futbol_personal_partidos"]
              .concat(state.trOk ? ["entrenamientos"] : [])
              .map((tb) =>
              db
                .from(tb)
                .delete()
                .eq("modalidad", state.mode)
                .is("equipo_id", null),
            ),
          );
        let r = await db.from("equipos").delete().eq("id", id);
        if (r.error) throw r.error;
        pickTeam(null);
        state.tab = "plantilla";
        state.draft = null;
        state.live = null;
        await load();
        note(`Equipo «${nm}» borrado.`, true);
      }
    } catch (x) {
      note(x.message || String(x));
    }
  }
  function players() {
    let r = roster();
    return `<section class="panel"><div class="bar"><div><div class="kicker">Plantilla</div><h2>${MN()}</h2><p class="muted">${r.length}${plan === "pro" ? "" : " / " + MODES[state.mode].maxP} ${r.length === 1 ? "jugador" : "jugadores"}</p></div><button class="primary" data-action="add-player">${ic("plus")}Jugador</button></div>${viendo ? "" : `<div class="btools imp-tb"><button type="button" class="secondary small" data-imp="abrir">${ic("download", 18)}Importar desde Excel</button></div>`}${plan !== "pro" && r.length > MODES[state.mode].maxP ? `<p class="muted lim-q" data-lim-jug>El plan gratuito permite ${MODES[state.mode].maxP} jugadores en ${esc(MN().toLowerCase())}. Conservas tus ${r.length} jugadores, pero para añadir más necesitas el <b>plan Pro</b>.</p>` : ""}${
      r.length
        ? r
            .map((p) => {
              let t = totals(p.id);
              return `<div class="row" data-pid="${p.id}">${avatar(p, true)}<div class="info fi-tap" data-ficha="${p.id}" role="button" tabindex="0" aria-label="Ver la ficha de ${esc(p.nombre)}"><strong>${dorsal(p) ? `<span class="dor" aria-label="Dorsal ${dorsal(p)}">${dorsal(p)}</span>` : ""}${esc(p.nombre)}${posChip(p)}</strong>${mini(t)}<span class="fi-ver">Ver ficha ›</span></div><div class="actions"><button class="ib" data-action="edit-player" data-id="${p.id}" aria-label="Editar ${esc(p.nombre)}" title="Editar">${ic("pencil")}</button><button class="ib d" data-action="delete-player" data-id="${p.id}" aria-label="Borrar ${esc(p.nombre)}" title="Borrar">${ic("trash")}</button></div></div>`;
            })
            .join("")
        : empty(
            "users",
            "Todavía no hay jugadores.",
            "Añade a tu plantilla con nombre y foto, o impórtala de una vez desde Excel.",
          )
    }</section>`;
  }
  function matches() {
    let g = games();
    return `<section class="panel"><div class="bar"><div><div class="kicker">Partidos</div><h2>${MN()}</h2><p class="muted">${plan === "pro" ? "" : games().length + " / " + MODES[state.mode].maxM + " partidos · "}Convocatoria, titulares, posiciones y goles.</p></div><div class="mbtns">${viendo ? "" : `<button class="secondary" data-cv="abrir">${ic("users")}Convocatoria</button>`}<button class="primary" data-action="add-match">${ic("plus")}Partido</button></div></div>${cvCard()}<div class="btools rs-tb">${g.length ? `<button type="button" class="secondary small" data-rs="tmp">${ic("share", 18)}Resumen de la temporada</button>` : ""}<button type="button" class="secondary small" data-lg="abrir">🏆 Clasificación de la liga</button></div>${
      g.length
        ? g
            .map((m) => {
              let e = entries(m),
                a = m.alineacion || {};
              return `<div class="row mrow" data-mid="${m.id}">${dtile(m.fecha)}<div class="info"><strong>${esc(m.rival)}</strong>${jorTxt(a) ? `<small class="jor">${esc(jorTxt(a))}</small>` : ""}<small>${liveChip(m.id)}${resChip(a)}${esc(a.formation || "Sin formación")} · ${e.length} convocados · ${e.reduce((s, x) => s + (Number(x.minutes) || 0), 0)} min · ${e.reduce((s, x) => s + Math.max(0, Number(x.goals) || 0), 0)} goles</small>${a.conv && (a.conv.cita || a.conv.lugar) ? `<small class="cl">${esc([a.conv.cita ? "Citación " + a.conv.cita : "", a.conv.hora ? "partido " + a.conv.hora : "", a.conv.lugar].filter(Boolean).join(" · "))}</small>` : ""}<small class="cl">Inicial: ${
                e
                  .filter((x) => x.starter)
                  .map((x) => esc(name(x.id)))
                  .join(", ") || "—"
              }</small><span class="mrow-b"><button type="button" class="rs-b" data-rs="${m.id}" aria-label="Ver resumen del partido contra ${esc(m.rival)}">${ic("chart", 16)}Ver resumen y estadísticas</button>${pePuede(m) ? `<button type="button" class="rs-b pe-b" data-peo="${m.id}" aria-label="Enlaces del directo del partido contra ${esc(m.rival)}">${ic("share", 16)}${liveRows[m.id] ? "Enlaces del directo" : "Preparar enlaces del directo"}</button>` : ""}</span></div><div class="actions"><button class="ib lvb" data-action="live" data-id="${m.id}" aria-label="Directo del partido contra ${esc(m.rival)}" title="Directo">${ic("live")}</button><button class="ib" data-img="${m.id}" aria-label="Descargar imagen de la alineación" title="Descargar imagen">${ic("image")}</button><button class="ib" data-action="edit-match" data-id="${m.id}" aria-label="Editar partido contra ${esc(m.rival)}" title="Editar">${ic("pencil")}</button><button class="ib d" data-action="delete-match" data-id="${m.id}" aria-label="Borrar partido contra ${esc(m.rival)}" title="Borrar">${ic("trash")}</button></div></div>`;
            })
            .join("")
        : empty(
            "calendar",
            "Todavía no hay partidos.",
            "Crea el primero y coloca a tus titulares en el campo.",
          )
    }</section>`;
  }
  function resChip(a) {
    let r = a && a.resultado;
    if (!r) return "";
    let c =
      r.gf > r.gc
        ? ["w", "Victoria"]
        : r.gf < r.gc
          ? ["l", "Derrota"]
          : ["d", "Empate"];
    return `<span class="res ${c[0]}">${c[1]} ${r.gf}-${r.gc}</span> `;
  }
  /* ===== Inicio (v11.35): lo primero que se ve al abrir la app =====
     Próximo partido con cuenta atrás y botón de Directo, cómo va la temporada, accesos rápidos,
     los mejores del equipo, el próximo entreno, la carga de la semana y los primeros pasos.
     Solo lee lo que ya hay (no usa la base de datos ni tiene límites). APP_CONFIG.noInicio lo quita. */
  const iniOn = () => !c.noInicio;
  const DSEM = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
  function iniSaludo() {
    let h = new Date().getHours();
    return h >= 6 && h < 14 ? "Buenos días" : h >= 14 && h < 21 ? "Buenas tardes" : "Buenas noches";
  }
  function iniDias(f) {
    let a = new Date(ymd(new Date()) + "T12:00:00"),
      b = new Date(f + "T12:00:00");
    return Math.round((b - a) / 864e5);
  }
  const iniCuando = (n) => (n <= 0 ? "Hoy" : n === 1 ? "Mañana" : "En " + n + " días");
  function iniFecha(f) {
    let d = new Date(f + "T12:00:00");
    return isNaN(d) ? fmtDate(f) : DSEM[d.getDay()] + " " + d.getDate() + " " + MES[d.getMonth()];
  }
  /* Partido en directo ahora, o el próximo (con fecha de hoy en adelante y sin resultado) */
  function iniProx() {
    let hoy = ymd(new Date()),
      G = games(),
      vivo = G.find((m) => liveOn(liveRows[m.id]));
    if (vivo) return { m: vivo, vivo: true };
    let f = G.filter((m) => m.fecha >= hoy && !(m.alineacion && m.alineacion.resultado)).sort((a, b) => a.fecha.localeCompare(b.fecha))[0];
    if (f) return { m: f };
    let cvx = cvLee();
    if (cvx && cvx.fecha && cvx.fecha >= hoy && String(cvx.rival || "").trim()) return { cv: cvx };
    return null;
  }
  function iniHero() {
    let eq = teamName(),
      cat = catOf(state.mode, curTeam()),
      nom = perfil && perfil.nombre ? String(perfil.nombre).trim().split(/\s+/)[0] : "",
      esc0 = club && club.escudo ? `<img class="ini-esc" src="${esc(club.escudo)}" alt="Escudo de ${esc(club.nombre)}">` : `<span class="mark ini-esc" role="img" aria-label="Logo JV32"></span>`,
      top = `<div class="ini-top">${esc0}<div><small class="ini-hola">${viendo ? "Viendo a " + esc((viendo.m && (viendo.m.nombre || viendo.m.email)) || viendo.email || "otro entrenador") + " · solo mirar" : iniSaludo() + (nom ? ", " + esc(nom) : "") + " 👋"}</small><h2 class="ini-eq">${esc(eq)}</h2><p class="ini-sub">${esc(MN())}${cat ? " · " + esc(cat[1]) : ""} · ${roster().length} ${roster().length === 1 ? "jugador" : "jugadores"}</p></div></div>`,
      x = iniProx(),
      body = "";
    if (x && x.m) {
      let m = x.m,
        a = m.alineacion || {},
        cv = a.conv || {},
        n = iniDias(m.fecha),
        jt = jorTxt(a),
        det = [iniFecha(m.fecha), cv.hora ? cv.hora + " h" : "", jt, cv.lugar].filter(Boolean).map(esc).join(" · "),
        L = x.vivo ? liveRows[m.id] : null;
      body = `<div class="ini-match${x.vivo ? " vivo" : ""}"><div class="ini-k">${x.vivo ? `<span class="ini-dot" aria-hidden="true"></span>En directo · ${esc(LIVE_EST[L.estado] || "")}` : `Próximo partido · <b>${iniCuando(n)}</b>`}</div><div class="ini-vs"><b>${esc(eq)}</b><span>${x.vivo && L ? `${Number(L.gf) || 0}<i>-</i>${Number(L.gc) || 0}` : "VS"}</span><b>${esc(m.rival || "Rival")}</b></div><p class="ini-det">${det}</p><div class="ini-cta">${viendo ? "" : `<button type="button" class="primary" data-action="live" data-id="${m.id}">${ic("live", 20)}${x.vivo ? "Volver al directo" : "Empezar el Directo"}</button>`}<button type="button" class="secondary" data-action="edit-match" data-id="${m.id}">${ic("users", 18)}${viendo ? "Ver alineación" : "Alineación"}</button>${viendo || x.vivo ? "" : `<button type="button" class="secondary" data-ini="conv">${ic("share", 18)}Convocatoria</button>`}${ubGeo(cv.geo) && !x.vivo ? `<a class="secondary" href="${ubLlegar(ubGeo(cv.geo))}" target="_blank" rel="noopener">🧭 Cómo llegar</a>` : ""}</div></div>`;
    } else if (x && x.cv) {
      let n = iniDias(x.cv.fecha);
      body = `<div class="ini-match"><div class="ini-k">Próximo partido · <b>${iniCuando(n)}</b></div><div class="ini-vs"><b>${esc(eq)}</b><span>VS</span><b>${esc(x.cv.rival)}</b></div><p class="ini-det">${[iniFecha(x.cv.fecha), x.cv.hora ? x.cv.hora + " h" : "", x.cv.lugar].filter(Boolean).map(esc).join(" · ")} · ${x.cv.ids.length} convocados</p><div class="ini-cta">${viendo ? "" : `<button type="button" class="primary" data-action="add-match">${ic("plus", 20)}Crear el partido</button><button type="button" class="secondary" data-ini="conv">${ic("share", 18)}Convocatoria</button>`}${ubGeo(x.cv.geo) ? `<a class="secondary" href="${ubLlegar(ubGeo(x.cv.geo))}" target="_blank" rel="noopener">🧭 Cómo llegar</a>` : ""}</div></div>`;
    } else {
      let u = games().find((m) => m.alineacion && m.alineacion.resultado),
        r = u && u.alineacion.resultado,
        k = r ? (r.gf > r.gc ? ["w", "Victoria"] : r.gf < r.gc ? ["l", "Derrota"] : ["d", "Empate"]) : null;
      body = `<div class="ini-match">${u ? `<div class="ini-k">Último partido · ${esc(iniFecha(u.fecha))} · <span class="res ${k[0]}">${k[1]}</span></div><div class="ini-vs"><b>${esc(eq)}</b><span>${r.gf}<i>-</i>${r.gc}</span><b>${esc(u.rival || "Rival")}</b></div>` : `<div class="ini-k">Sin partidos a la vista</div><p class="ini-det">Crea el próximo partido: convocatoria, alineación y marcador en directo para las familias.</p>`}<div class="ini-cta">${viendo ? "" : `<button type="button" class="primary" data-action="add-match">${ic("plus", 20)}Nuevo partido</button>`}${u ? `<button type="button" class="secondary" data-rs="${u.id}">${ic("chart", 18)}Ver resumen</button>` : ""}</div></div>`;
    }
    return `<section class="ini-hero" aria-label="Inicio">${top}${body}</section>`;
  }
  /* Cómo va la temporada: V-E-D, goles y racha */
  function iniTemporada() {
    let rs = games().filter((m) => m.alineacion && m.alineacion.resultado);
    if (!rs.length) return "";
    let R = (m) => m.alineacion.resultado,
      W = rs.filter((m) => R(m).gf > R(m).gc).length,
      L = rs.filter((m) => R(m).gf < R(m).gc).length,
      D = rs.length - W - L,
      GF = rs.reduce((s, m) => s + R(m).gf, 0),
      GC = rs.reduce((s, m) => s + R(m).gc, 0),
      pts = W * 3 + D,
      last = [...rs]
        .sort((a, b) => a.fecha.localeCompare(b.fecha))
        .slice(-5)
        .map((m) => {
          let r = R(m),
            k = r.gf > r.gc ? ["w", "V", "Victoria"] : r.gf < r.gc ? ["l", "D", "Derrota"] : ["d", "E", "Empate"];
          return `<span class="fchip ${k[0]}" aria-label="${k[2]} ${r.gf}-${r.gc} contra ${esc(m.rival)}">${k[1]}</span>`;
        })
        .join(""),
      pc = Math.round((W * 100) / rs.length);
    return `<section class="panel ini-temp"><div class="bar"><div><div class="kicker">Temporada</div><h2 class="h2s">Así va tu equipo</h2></div><button type="button" class="secondary small" data-ini="tab" data-t="resumen">${ic("chart", 18)}Estadísticas</button></div><div class="ini-nums">${[
      ["Victorias", W, "w"],
      ["Empates", D, "d"],
      ["Derrotas", L, "l"],
      ["Goles", GF + "<i>-</i>" + GC, "g"],
    ]
      .map((x) => `<div class="ini-n ${x[2]}"><b>${x[1]}</b><small>${x[0]}</small></div>`)
      .join("")}</div><div class="ini-ring-row"><div class="ini-ring" style="--p:${pc}" role="img" aria-label="${pc}% de victorias"><b>${pc}%</b><small>victorias</small></div><div class="ini-forma"><small class="muted">Últimos resultados</small><div class="formline">${last}</div><small class="muted">${pts} puntos en ${rs.length} ${rs.length === 1 ? "partido" : "partidos"} · diferencia ${GF - GC > 0 ? "+" : ""}${GF - GC}</small></div></div></section>`;
  }
  /* Accesos rápidos a lo más usado */
  function iniAccesos() {
    let hoy = ymd(new Date()),
      eo = entrenosOn(),
      tw = eo ? trainings().filter((t) => cgLunes(t.fecha) === cgLunes(hoy)).length : 0,
      T = [
        ["users", "Plantilla", roster().length + (roster().length === 1 ? " jugador" : " jugadores"), 'data-ini="tab" data-t="plantilla"'],
        ["calendar", "Partidos", games().length + (games().length === 1 ? " partido" : " partidos"), 'data-ini="tab" data-t="partidos"'],
        ["pencil", "Pizarra", "Jugadas y ABP", 'data-ini="tab" data-t="pizarra"'],
        ["check", "Entrenos", eo ? tw + " esta semana" : "Actívalos aquí", 'data-ini="entrenos"'],
        ["chart", "Estadísticas", "Mapa de calor y Excel", 'data-ini="tab" data-t="resumen"'],
      ];
    if (!viendo) {
      T.push(["share", "Convocatoria", "Por WhatsApp", 'data-ini="conv"']);
      T.push(["link", "Enlace del equipo", "Para tus jugadores", 'data-ini="enlace"']);
      T.push(["plus", "Nuevo partido", "Alineación y Directo", 'data-action="add-match"']);
    }
    return `<section class="panel ini-acc"><div class="kicker">Accesos rápidos</div><div class="ini-grid">${T.map(
      (x) => `<button type="button" class="ini-t" ${x[3]}><span class="ini-ti">${ic(x[0], 22)}</span><b>${x[1]}</b><small>${x[2]}</small></button>`,
    ).join("")}</div></section>`;
  }
  /* Los mejores de la temporada: goles, asistencias y minutos */
  function iniTop() {
    let r = roster().map((p) => ({ p, t: totals(p.id) }));
    if (!r.some((x) => x.t.games)) return "";
    let best = (k) => r.filter((x) => x.t[k] > 0).sort((a, b) => b.t[k] - a.t[k] || a.p.nombre.localeCompare(b.p.nombre, "es"))[0],
      L = [
        ["⚽", "Máximo goleador", best("goals"), "goals", "goles"],
        ["🎯", "Más asistencias", best("asi"), "asi", "asist."],
        ["⏱", "Más minutos", best("minutes"), "minutes", "min"],
      ].filter((x) => x[2]);
    if (!L.length) return "";
    return `<section class="panel ini-best"><div class="kicker">Los mejores</div><h2 class="h2s">Tus jugadores</h2><div class="ini-tops">${L.map(
      (x) => `<div class="row fi-tap ini-tp" data-ficha="${x[2].p.id}" role="button" tabindex="0" aria-label="Ver la ficha de ${esc(x[2].p.nombre)}">${avatar(x[2].p)}<div class="info"><small>${x[0]} ${x[1]}</small><strong>${esc(x[2].p.nombre)}</strong></div><div class="big"><b>${x[2].t[x[3]]}</b><small>${x[4]}</small></div></div>`,
    ).join("")}</div></section>`;
  }
  /* Próximo entreno y carga de la semana (si tiene el control de entrenamientos) */
  function iniEntreno() {
    if (!entrenosOn()) return "";
    let hoy = ymd(new Date()),
      T = trainings(),
      t = T.find((x) => x.fecha >= hoy),
      R = roster().map((p) => p.id),
      ult = T.filter((x) => x.fecha <= hoy).reverse().find((x) => R.some((id) => x.asistencia && x.asistencia[id])),
      pa = ult ? Math.round((R.filter((id) => ["si", "tarde"].includes(ult.asistencia[id])).length * 100) / Math.max(1, R.filter((id) => ult.asistencia[id]).length)) : null,
      cg = "";
    if (state.cgOk) {
      let { eq, por } = cgSemanas(),
        al = 0;
      if (plan === "pro") {
        let W = cgSemanas().W,
          ax = cxAvisoX(cxOf(), catOf(state.mode, curTeam()), W);
        al = roster().filter((p) => {
          let a = cgAviso(por[p.id] || W.map(() => 0), ax);
          return a && a.k === "l";
        }).length;
      }
      if (eq.some((v) => v > 0))
        cg = `<div class="ini-cg"><div><small>Carga física de esta semana</small><b>${eq[5]}</b></div>${cgBarras(eq, cgSemanas().W, 40)}${al ? `<p class="ini-al">⚠ ${al} ${al === 1 ? "jugador lleva" : "jugadores llevan"} mucha más carga que su media</p>` : ""}</div>`;
    }
    return `<section class="panel ini-tr"><div class="bar"><div><div class="kicker">Entrenamientos</div><h2 class="h2s">${t ? "Próximo entreno · " + iniCuando(iniDias(t.fecha)) : "Sin entrenos a la vista"}</h2><p class="muted">${t ? esc(iniFecha(t.fecha)) + (t.hora ? " · " + esc(t.hora) + " h" : "") : "Crea el próximo y pasa lista en un momento."}${pa !== null ? ` · último: <b>${pa}%</b> de asistencia` : ""}</p></div><button type="button" class="${t ? "primary" : "secondary"} small" data-ini="tr" data-f="${t ? t.fecha : hoy}">${ic("check", 18)}${t ? "Pasar lista" : "Crear entreno"}</button></div>${cg}</section>`;
  }
  /* Primeros pasos para quien empieza (desaparece al completarlos) */
  function iniPasos() {
    if (viendo) return "";
    let hayDir = games().some((m) => liveRows[m.id]),
      P = [
        [teamName() !== "Mi equipo", "Pon nombre a tu equipo", 'data-teamact="rename"'],
        [roster().length >= 5, "Añade al menos 5 jugadores", 'data-action="add-player"', roster().length + "/5"],
        [games().length > 0, "Crea tu primer partido", 'data-action="add-match"'],
        [hayDir, "Lleva tu primer partido en Directo", 'data-ini="tab" data-t="partidos"'],
      ],
      n = P.filter((x) => x[0]).length;
    if (n === P.length) return "";
    return `<section class="panel ini-pasos"><div class="bar"><div><div class="kicker">Primeros pasos</div><h2 class="h2s">Prepara tu equipo en 2 minutos</h2></div><b class="ini-pc">${n}/${P.length}</b></div><div class="ini-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${P.length}" aria-valuenow="${n}"><i style="width:${Math.round((n * 100) / P.length)}%"></i></div>${P.map(
      (x) => `<button type="button" class="ini-paso${x[0] ? " ok" : ""}" ${x[0] ? "disabled" : x[2]}><span class="ini-ck">${x[0] ? ic("check", 16) : ""}</span><span>${x[1]}${x[3] && !x[0] ? ` <small>(${x[3]})</small>` : ""}</span>${x[0] ? "" : ic("right", 18)}</button>`,
    ).join("")}</section>`;
  }
  function iniPro() {
    if (plan === "pro" || viendo) return "";
    return `<section class="panel ini-pro"><div><div class="kicker">Plan Pro</div><h2 class="h2s">Sin límites para tu equipo</h2><p class="muted">Jugadores, partidos y entrenos ilimitados, vídeo en directo para las familias, avisos de sobrecarga y todos los informes.</p></div>${enAndroid ? `<p class="hint">Puedes hacerte Pro desde app.monetizaplus.com.</p>` : `<button type="button" class="primary" data-ini="pro">Ver el plan Pro</button>`}</section>`;
  }
  let iniAnim = false;
  function inicio() {
    return `<div class="ini${iniAnim ? " anim" : ""}">${iniHero()}${iniPasos()}${iniTemporada()}${iniLiga()}${iniAccesos()}${iniEntreno()}${iniTop()}${iniPro()}</div>`;
  }
  $("view").addEventListener("click", (e) => {
    let b = e.target.closest("[data-ini]");
    if (!b || b.disabled) return;
    let k = b.dataset.ini;
    if (k === "tab") {
      state.tab = b.dataset.t;
      state.draft = state.live = null;
      render();
      window.scrollTo(0, 0);
    } else if (k === "entrenos") {
      if (!entrenosOn()) {
        setEntrenos(true);
        note("Control de entrenamientos activado. Lo puedes quitar en «Mi cuenta».", true);
      }
      state.tab = "entrenos";
      render();
      window.scrollTo(0, 0);
    } else if (k === "tr") {
      state.trDay = b.dataset.f;
      state.trMonth = b.dataset.f.slice(0, 7);
      state.tab = "entrenos";
      render();
      window.scrollTo(0, 0);
    } else if (k === "conv") cvAbre();
    else if (k === "enlace") Promise.resolve(espAbre()).catch((x) => note(x.message || String(x)));
    else if (k === "pro") showInfo("pro");
  });
  function summary() {
    let gs = games(),
      rs = gs.filter((m) => m.alineacion && m.alineacion.resultado),
      R = (m) => m.alineacion.resultado,
      W = rs.filter((m) => R(m).gf > R(m).gc).length,
      L = rs.filter((m) => R(m).gf < R(m).gc).length,
      D = rs.length - W - L,
      GF = rs.reduce((s, m) => s + R(m).gf, 0),
      GC = rs.reduce((s, m) => s + R(m).gc, 0),
      dif = GF - GC,
      tot = GF + GC;
    let last = [...rs]
      .sort((a, b) => a.fecha.localeCompare(b.fecha))
      .slice(-5)
      .map((m) => {
        let r = R(m),
          k =
            r.gf > r.gc
              ? ["w", "V", "Victoria"]
              : r.gf < r.gc
                ? ["l", "D", "Derrota"]
                : ["d", "E", "Empate"];
        return `<span class="fchip ${k[0]}" title="${k[2]} ${r.gf}-${r.gc} vs ${esc(m.rival)}" aria-label="${k[2]} ${r.gf}-${r.gc} contra ${esc(m.rival)}">${k[1]}</span>`;
      })
      .join("");
    let team = `<section class="panel"><div class="kicker">Equipo</div><h2>${MN()}</h2><div style="height:14px"></div>${
      rs.length
        ? `<div class="tstats">${[
            ["Victorias", W, "w"],
            ["Empates", D, "d"],
            ["Derrotas", L, "l"],
            ["Goles a favor", GF, "g"],
            ["Goles en contra", GC, "l"],
            ["Diferencia", (dif > 0 ? "+" : "") + dif, ""],
          ]
            .map(
              (x) =>
                `<div class="stat ${x[2]}"><small>${x[0]}</small><b>${x[1]}</b></div>`,
            )
            .join(
              "",
            )}</div>${tot ? `<div class="vsbar" role="img" aria-label="Goles a favor ${GF}, en contra ${GC}"><i style="width:${Math.round((GF / tot) * 100)}%"></i></div><div class="vsleg"><span>A favor <b>${GF}</b></span><span>En contra <b>${GC}</b></span></div>` : ""}<div class="formline"><span class="muted">Últimos resultados</span>${last}</div><p class="muted" style="margin:12px 0 0">${rs.length} de ${gs.length} partidos con resultado.</p>`
        : '<p class="muted">Pon el resultado al guardar un partido y aquí saldrán victorias, empates, derrotas y goles a favor y en contra.</p>'
    }</section>`;
    let list = gs.length
      ? `<section class="panel"><div class="bar"><h2 class="h2s">Resultados</h2><button type="button" class="secondary small" data-rs="tmp">${ic("share", 18)}Resumen de la temporada</button></div><p class="muted">Toca un partido para ver su resumen: minutos, goles y estadísticas.</p><div style="height:8px"></div>${gs
          .map((m) => {
            let r = m.alineacion && m.alineacion.resultado,
              c = r ? (r.gf > r.gc ? "w" : r.gf < r.gc ? "l" : "d") : "";
            return `<button type="button" class="row rs-row" data-rs="${m.id}" aria-label="Ver resumen del partido contra ${esc(m.rival)}"><div class="avatar res ${c}">${r ? (c === "w" ? "V" : c === "l" ? "D" : "E") : "·"}</div><div class="info"><strong>${esc(m.rival)}</strong><small>${esc(fmtDate(m.fecha))}${jorTxt(m.alineacion) ? " · " + esc(jorTxt(m.alineacion)) : ""} · ${r ? `${r.gf > r.gc ? "Victoria" : r.gf < r.gc ? "Derrota" : "Empate"} ${r.gf}-${r.gc}` : "Sin resultado"}</small></div><span class="rs-go" aria-hidden="true">${ic("right", 18)}</span></button>`;
          })
          .join("")}</section>`
      : "";
    return team + (rs.length || gs.some((m) => liveRows[m.id]) ? tramoPanel() + gkPanel() : "") + list + playerSummary();
  }
  function playerSummary() {
    let r = roster()
      .map((p) => ({ p, t: totals(p.id) }))
      .sort(
        (a, b) =>
          b.t.goals - a.t.goals ||
          b.t.minutes - a.t.minutes ||
          a.p.nombre.localeCompare(b.p.nombre, "es"),
      );
    return `<section class="panel"><div class="bar"><h2 class="h2s">Jugadores</h2>${r.length ? `<button type="button" class="secondary small" data-xl="go">${ic("download", 18)}Exportar a Excel</button>` : ""}</div><p class="muted">Ordenados por goles y minutos · ${MN()}. Toca un jugador para ver su ficha.</p><div style="height:6px"></div>${r.length ? r.map((x, i) => `<div class="row fi-tap" data-ficha="${x.p.id}" role="button" tabindex="0" aria-label="Ver la ficha de ${esc(x.p.nombre)}"><div class="rank">${i + 1}</div>${avatar(x.p)}<div class="info"><strong>${esc(x.p.nombre)}${posChip(x.p)}</strong>${mini(x.t)}${miniSt(x.t)}</div><div class="big"><b>${x.t.goals}</b><small>goles</small></div></div>`).join("") : empty("chart", "Aún no hay datos.", "Añade jugadores y partidos para ver el resumen.")}</section>`;
  }
  /* ===== Ficha del jugador y exportar a Excel (v11.21) =====
     Cada jugador tiene posición habitual, otra posición y pie (columnas posicion, posicion2 y pie
     de futbol_personal_jugadores: supabase-ficha.sql). La ficha junta todo lo que ha hecho en los
     partidos: minutos, goles (con su minuto si fue en el Directo), asistencias, robos, pérdidas,
     tiros, paradas, faltas y tarjetas, partido a partido. Plan gratuito: los 3 últimos partidos
     en la ficha y 2 exportaciones a Excel al mes; con Pro, todo y sin límite.
     El Excel (.xlsx) se genera en el móvil, sin librerías: hojas Jugadores, Partidos, Acciones, Mapa (v11.27)
     (cada acción con su minuto) y Equipo. */
  const POS = {
      c: [
        ["POR", "Portero"],
        ["LD", "Lateral derecho"],
        ["LI", "Lateral izquierdo"],
        ["DFC", "Central"],
        ["CAR", "Carrilero"],
        ["MCD", "Mediocentro defensivo"],
        ["MC", "Mediocentro"],
        ["MP", "Mediapunta"],
        ["ED", "Extremo derecho"],
        ["EI", "Extremo izquierdo"],
        ["DC", "Delantero centro"],
      ],
      fs: [
        ["POR", "Portero"],
        ["CIE", "Cierre"],
        ["ALD", "Ala derecho"],
        ["ALI", "Ala izquierdo"],
        ["PIV", "Pívot"],
        ["UNI", "Universal"],
      ],
    },
    PIE = [
      ["D", "Diestro"],
      ["Z", "Zurdo"],
      ["A", "Ambidiestro"],
    ],
    posL = (mod) => (mod === "fs" ? POS.fs : POS.c),
    posNom = (mod, c) => (posL(mod).find((x) => x[0] === c) || [])[1] || "",
    pieNom = (c) => (PIE.find((x) => x[0] === c) || [])[1] || "",
    FICHA_GRATIS = 3;
  /* Rellena los desplegables de la ficha en el formulario del jugador */
  function fichaForm(p) {
    let f = $("playerForm"),
      mod = (p && p.modalidad) || state.mode,
      op = (L, v, nada) =>
        `<option value="">${nada}</option>` +
        L.map((x) => `<option value="${x[0]}"${x[0] === v ? " selected" : ""}>${esc(x[1])}</option>`).join("");
    if (!f.posicion) return;
    f.posicion.innerHTML = op(posL(mod), p && p.posicion, "Sin indicar");
    f.posicion2.innerHTML = op(posL(mod), p && p.posicion2, "Ninguna");
    f.pie.innerHTML = op(PIE, p && p.pie, "Sin indicar");
    if (f.nacimiento) f.nacimiento.value = (p && p.fecha_nacimiento) || "";
  }
  const posChip = (p) =>
    p && posNom(p.modalidad, p.posicion)
      ? `<span class="pos-chip" title="${esc(posNom(p.modalidad, p.posicion))}">${esc(p.posicion)}</span>`
      : "";
  /* Lo que ha hecho un jugador en cada partido (del más reciente al más antiguo) */
  function fichaPartidos(pid) {
    let L = [];
    games().forEach((m) => {
      let E = entries(m),
        e = E.find((x) => x.id === pid);
      if (!e) return;
      let al = m.alineacion || {},
        x = liveRows[m.id],
        ev = x && Array.isArray(x.eventos) ? x.eventos : [],
        tj = mdList(al, "tarjetas").filter((z) => z.pid === pid);
      L.push({
        m,
        e,
        r: al.resultado,
        tit: !!e.starter,
        min: Number(e.minutes) || 0,
        gol: Math.max(0, Number(e.goals) || 0),
        gm: ev
          .filter((z) => z.t === "f" && z.pid === pid)
          .map((z) => Number(z.m) || 0)
          .sort((a, b) => a - b),
        am: tj.filter((z) => z.c !== "r").length,
        ro: tj.filter((z) => z.c === "r").length,
        cap: al.capitan === pid,
        gk: gkOf(al, E.map((z) => z.id)) === pid,
      });
    });
    return L;
  }
  function fichaHtml(pid) {
    let p = state.players.find((x) => x.id === pid);
    if (!p) return "";
    let t = totals(pid),
      P = fichaPartidos(pid),
      tir = t.tp + t.tf,
      pos = posNom(p.modalidad, p.posicion),
      pos2 = posNom(p.modalidad, p.posicion2),
      pie = pieNom(p.pie),
      tile = (a, b) => `<div class="stat"><small>${a}</small><b>${b}</b></div>`,
      ver = esPro() ? P : P.slice(0, FICHA_GRATIS),
      res = (r) => (r ? (r.gf > r.gc ? ["w", "V"] : r.gf < r.gc ? ["l", "D"] : ["d", "E"]) : ["", "·"]);
    let cab = `<div class="fi-cab">${avatar(p)}<div><b class="fi-nom">${dorsal(p) ? `<span class="dor">${dorsal(p)}</span>` : ""}${esc(p.nombre)}</b><p class="muted">${pos ? "<b>" + esc(pos) + "</b>" : "Posición sin indicar"}${pos2 ? " · también " + esc(pos2.toLowerCase()) : ""}${pie ? " · " + esc(pie.toLowerCase()) : ""}</p>${p.fecha_nacimiento && edadDe(p.fecha_nacimiento) !== null ? `<p class="muted fi-nac">Nació el ${esc(p.fecha_nacimiento.slice(8, 10) + "/" + p.fecha_nacimiento.slice(5, 7) + "/" + p.fecha_nacimiento.slice(0, 4))} · ${edadDe(p.fecha_nacimiento)} años</p>` : ""}</div></div>`;
    let base = `<div class="tstats fi-st">${[
      ["Partidos", t.games],
      ["Titular", t.starts],
      ["Minutos", t.minutes],
      ["Goles", t.goals],
      ["Asistencias", t.asi],
      ["Goles + asist.", t.goals + t.asi],
      ["Min. por partido", t.games ? Math.round(t.minutes / t.games) : 0],
      ["Min. por gol", t.goals ? Math.round(t.minutes / t.goals) : "—"],
    ]
      .map((x) => tile(x[0], x[1]))
      .join("")}</div>`;
    let dir = [
      ["Robos", t.rob],
      ["Pérdidas", t.per],
      ["Tiros", tir],
      ["A puerta", tir ? t.tp + " (" + Math.round((t.tp / tir) * 100) + " %)" : t.tp],
      ["Paradas", t.par],
      ["Faltas", t.fal],
      ["Amarillas", t.amarillas],
      ["Rojas", t.rojas],
      ["Capitán", t.cap],
    ].filter((x, i) => i < 4 || x[1]);
    let st = `<h3 class="ci-h3">Estadísticas del Directo</h3><div class="tstats fi-st">${dir.map((x) => tile(x[0], x[1])).join("")}</div>${
      t.rob || t.per ? `<p class="muted">Balance robos − pérdidas: <b>${t.rob - t.per > 0 ? "+" : ""}${t.rob - t.per}</b></p>` : ""
    }`;
    let pp = P.length
      ? `<h3 class="ci-h3">Partido a partido</h3>${ver
          .map((z) => {
            let k = res(z.r),
              d = ESTP.filter((s) => stv(z.e, s[0]) > 0).map((s) => `${stv(z.e, s[0])} ${s[3]}`);
            return `<div class="row fi-p"><div class="avatar res ${k[0]}">${k[1]}</div><div class="info"><strong>${esc(z.m.rival || "Rival")}${z.r ? ` <small>${z.r.gf}-${z.r.gc}</small>` : ""}</strong><small>${esc(fmtDate(z.m.fecha))}${jorTxt(z.m.alineacion) ? " · " + esc(jorTxt(z.m.alineacion)) : ""} · ${z.tit ? "★ Titular" : "Suplente"} · ${z.min}'${z.cap ? " · (C)" : ""}${z.gk ? " · POR" : ""}</small><small>${z.gol ? `⚽ ${z.gol}${z.gm.length ? " (" + z.gm.map((n) => n + "'").join(", ") + ")" : ""}` : ""}${z.am ? ' <i class="tj a"></i>' + (z.am > 1 ? z.am : "") : ""}${z.ro ? ' <i class="tj r"></i>' : ""}${d.length ? (z.gol || z.am || z.ro ? " · " : "") + d.join(" · ") : ""}</small><button type="button" class="linkb rj-fi" data-rj="${z.m.id}|${pid}">${ic("share", 16)}Resumen de este partido</button></div></div>`;
          })
          .join("")}${
          ver.length < P.length
            ? `<p class="muted lim-q">Plan gratuito: ves los ${FICHA_GRATIS} últimos partidos de ${P.length}. Con Pro, todos. <button type="button" class="linkb" data-info="pro">Ver el plan Pro</button></p>`
            : ""
        }`
      : `<p class="muted">Aún no ha jugado ningún partido. Cuando lo convoques, aquí saldrá todo lo que haga.</p>`;
    let bt = `<div class="stack">${viendo ? "" : `<button type="button" class="secondary" data-ficha-ed="${p.id}">${ic("pencil", 18)}Editar posición, pie y datos</button>`}<button type="button" class="primary" data-xlj="${p.id}">${ic("download", 18)}Informe de ${esc(p.nombre)} en Excel</button><button type="button" class="secondary" data-xl="go">${ic("download", 18)}Exportar el equipo a Excel</button></div><p class="hint">El informe del jugador trae una fila por partido con todo lo que hizo, el total y la media por partido, y una hoja «Resumen» con los porcentajes (a puerta, acierto, titularidades…), con fórmulas.</p>${xlQuedan()}`;
    let mp = mapasHtml(p.modalidad || state.mode, ver.flatMap((z) => locDe(z.e)), p.nombre);
    if (ver.length < P.length && P.slice(FICHA_GRATIS).some((z) => locDe(z.e).length))
      mp += `<p class="muted lim-q">Plan gratuito: los mapas salen con los ${FICHA_GRATIS} últimos partidos. Con Pro, con toda la temporada.</p>`;
    return cab + base + st + mp + pp + bt;
  }
  function fichaAbre(pid) {
    let p = state.players.find((x) => x.id === pid);
    if (!p) return;
    ciOpen("Ficha del jugador", fichaHtml(pid));
    $("infoBody").scrollTop = 0;
  }

  /* ===== Mapa de calor y campograma de tiro (v11.27) =====
     En el Directo, después de apuntar un dato (robo, pérdida, tiro…) o un gol, se puede tocar en
     un campo dónde ha sido. Se guarda en la ficha de convocado: loc [[clave, x, y, minuto, evento?]].
     x 0-100 desde nuestra portería hasta la del rival (siempre atacando hacia la derecha),
     y 0-100 de banda a banda. Con eso salen el mapa de calor y el campograma de tiro en la
     ficha del jugador y en el resumen del partido, y las coordenadas van al Excel.
     Plan gratuito: marcar en el campo en LIM.mp partidos al mes. Pro: ilimitado. */
  const LOC_K = [
      ["rob", "Robos"],
      ["per", "Pérdidas"],
      ["tp", "Tiros a puerta"],
      ["tf", "Tiros fuera"],
      ["gol", "Goles"],
      ["asi", "Asistencias"],
      ["par", "Paradas"],
      ["fal", "Faltas"],
    ],
    LOC_MAX = 400,
    TIRO_K = ["gol", "tp", "tf"],
    /* Medidas del campo (metros) para dibujarlo con sus proporciones */
    CAMPO = {
      11: { w: 105, h: 68, cc: 9.15, ar: [16.5, 40.3], ap: [5.5, 18.3], pp: 11, pt: 7.32 },
      7: { w: 65, h: 45, cc: 6, ar: [13, 30], ap: [5, 15], pp: 9, pt: 6 },
      fs: { w: 40, h: 20, cc: 3, pp: 6, pt: 3, sala: 1 },
    },
    campoDe = (mod) => CAMPO[mod] || CAMPO["7"],
    locDe = (e) => (e && Array.isArray(e.loc) ? e.loc.filter((z) => Array.isArray(z) && z.length >= 3 && LOC_K.some((k) => k[0] === z[0])) : []),
    locNom = (k) => (LOC_K.find((z) => z[0] === k) || ["", k])[1];
  function locAdd(e, k, x, y, mi, ev) {
    let L = Array.isArray(e.loc) ? e.loc.slice() : [];
    if (L.length >= LOC_MAX) return false;
    let r = [k, Math.round(Math.min(100, Math.max(0, x))), Math.round(Math.min(100, Math.max(0, y))), Number(mi) || 0];
    if (ev) r.push(ev);
    L.push(r);
    e.loc = L;
    return true;
  }
  /* Deja como mucho n marcas de una clave (al deshacer o bajar el número a mano se quitan las últimas) */
  function locTrim(e, k, n) {
    if (!Array.isArray(e.loc)) return;
    let c = 0,
      L = e.loc.filter((z) => z[0] !== k || ++c <= n);
    if (L.length === e.loc.length) return;
    if (L.length) e.loc = L;
    else delete e.loc;
  }
  function locQuitaEv(m, ev) {
    entries(m).forEach((e) => {
      if (!Array.isArray(e.loc)) return;
      let L = e.loc.filter((z) => z[4] !== ev);
      if (L.length === e.loc.length) return;
      if (L.length) e.loc = L;
      else delete e.loc;
    });
  }
  /* ¿Se puede marcar en el campo en este partido? (sin abrir avisos en mitad del partido) */
  function locPuede(mid, gasta) {
    if (esPro()) return true;
    let x = envLee(),
      L = x.mp || [];
    if (L.includes(mid)) return true;
    if (L.length >= LIM.mp) return false;
    if (gasta) {
      L.push(mid);
      x.mp = L;
      try {
        localStorage.setItem(envKey(), JSON.stringify(x));
      } catch (e) {}
    }
    return true;
  }
  const locOn = () => {
    try {
      return localStorage.getItem("mf_lvloc") !== "0";
    } catch (e) {
      return true;
    }
  };
  /* Dibuja el campo (SVG). inner: lo que va encima, en metros. medio: solo la mitad del rival */
  function campoSvg(mod, inner, o = {}) {
    let c = campoDe(mod),
      W = c.w,
      H = c.h,
      s = W / 105,
      lw = Math.max(0.18, 0.35 * s * (c.sala ? 1.6 : 1)),
      cy = H / 2,
      L = `<rect x="0" y="0" width="${W}" height="${H}" class="cp-ln"/><line x1="${W / 2}" y1="0" x2="${W / 2}" y2="${H}" class="cp-ln"/><circle cx="${W / 2}" cy="${cy}" r="${c.cc}" class="cp-ln"/><circle cx="${W / 2}" cy="${cy}" r="${0.5 * s + 0.15}" class="cp-pt"/>`;
    [0, 1].forEach((lado) => {
      let X = (v) => (lado ? W - v : v),
        pt = c.pt / 2;
      if (c.sala) {
        /* Área de fútbol sala: dos cuartos de círculo de 6 m unidos por una recta */
        let r = 6,
          sw = lado ? 0 : 1;
        L += `<path d="M${X(0)} ${cy - pt - r} A${r} ${r} 0 0 ${sw} ${X(r)} ${cy - pt} L${X(r)} ${cy + pt} A${r} ${r} 0 0 ${sw} ${X(0)} ${cy + pt + r}" class="cp-ln"/><circle cx="${X(6)}" cy="${cy}" r="0.25" class="cp-pt"/><circle cx="${X(10)}" cy="${cy}" r="0.25" class="cp-pt"/>`;
      } else {
        let a = c.ar,
          p = c.ap,
          rx = (d, w) => `<rect x="${lado ? W - d : 0}" y="${cy - w / 2}" width="${d}" height="${w}" class="cp-ln"/>`;
        L += rx(a[0], a[1]) + rx(p[0], p[1]) + `<circle cx="${X(c.pp)}" cy="${cy}" r="${0.4 * s + 0.1}" class="cp-pt"/>`;
      }
      let gd = Math.max(1, 2 * s);
      L += `<rect x="${lado ? W : -gd}" y="${cy - pt}" width="${gd}" height="${c.pt}" class="cp-gol"/>`;
    });
    let m = Math.max(1.5, 3 * s),
      x0 = o.medio ? W / 2 - m / 2 : -m,
      vw = o.medio ? W / 2 + m * 1.5 : W + 2 * m;
    /* Rayas del césped (mapa de calor), una franja más clara cada dos */
    let ry = "";
    if (o.rayas) {
      let n = c.sala ? 10 : 20,
        fw = W / n;
      for (let i = 0; i < n; i += 2) ry += `<rect x="${(i * fw).toFixed(2)}" y="0" width="${fw.toFixed(2)}" height="${H}" class="cp-ray"/>`;
    }
    /* Campograma: la mitad del rival en vertical, con su portería arriba */
    if (o.vert)
      return `<svg class="campo${c.sala ? " sala" : ""}${o.cls ? " " + o.cls : ""}" viewBox="${-m} ${-m} ${H + 2 * m} ${W / 2 + m * 1.5}" data-w="${W}" data-h="${H}" style="--lw:${lw}" role="img" aria-label="${esc(o.label || "Campo")}"><rect x="${-m}" y="${-m}" width="${H + 2 * m}" height="${W / 2 + m * 1.5}" class="cp-bg"/><g transform="translate(0 ${W}) rotate(-90)">${L}${inner || ""}</g></svg>`;
    return `<svg class="campo${c.sala ? " sala" : ""}${o.cls ? " " + o.cls : ""}" viewBox="${x0} ${-m} ${vw} ${H + 2 * m}" data-w="${W}" data-h="${H}" style="--lw:${lw}" ${o.attr || ""} role="img" aria-label="${esc(o.label || "Campo")}"><rect x="${x0}" y="${-m}" width="${vw}" height="${H + 2 * m}" class="cp-bg"/>${o.rayas ? `<rect x="0" y="0" width="${W}" height="${H}" class="cp-cesped"/>${ry}${inner || ""}${L}` : L + (inner || "")}${o.flecha ? `<text x="${W / 2}" y="${-m * 0.25}" class="cp-tx" font-size="${Math.max(1.4, 2.6 * s)}" text-anchor="middle">Atacamos hacia aquí →</text>` : ""}</svg>`;
  }
  const locXY = (mod, z) => {
    let c = campoDe(mod);
    return [(z[1] / 100) * c.w, (z[2] / 100) * c.h];
  };
  /* Mapa de calor (v11.35, como en Power BI): campo verde a rayas y manchas suaves de densidad
     (azul donde hay pocas acciones → turquesa → verde claro donde más se repiten).
     Se calcula una densidad (suma de campanas de Gauss) en una rejilla pequeña, se pinta en un
     canvas y va dentro del SVG como imagen; el navegador la suaviza al estirarla. Solo canvas 2D,
     sirve en iPad antiguos. */
  const MC_COL = [
    [0, 20, 60, 190, 0],
    [0.12, 25, 80, 210, 0.45],
    [0.35, 30, 120, 230, 0.7],
    [0.6, 40, 190, 215, 0.82],
    [0.82, 70, 225, 170, 0.9],
    [1, 150, 255, 160, 0.95],
  ];
  function mcColor(v) {
    for (let i = 1; i < MC_COL.length; i++) {
      let b = MC_COL[i];
      if (v <= b[0]) {
        let a = MC_COL[i - 1],
          t = (v - a[0]) / (b[0] - a[0]);
        return [1, 2, 3, 4].map((j) => a[j] + (b[j] - a[j]) * t);
      }
    }
    return MC_COL[MC_COL.length - 1].slice(1);
  }
  function mcDensidad(mod, L) {
    let c = campoDe(mod),
      px = c.sala ? 6 : 105 / c.w > 1.4 ? 3 : 2,
      gw = Math.round(c.w * px),
      gh = Math.round(c.h * px),
      sg = Math.max(1, 0.024 * c.w) * px,
      R = Math.ceil(sg * 3),
      d = new Float32Array(gw * gh),
      ker = [],
      mx = 0;
    for (let k = -R; k <= R; k++) ker.push(Math.exp(-(k * k) / (2 * sg * sg)));
    L.forEach((z) => {
      let p = locXY(mod, z),
        cx = Math.round(p[0] * px),
        cy = Math.round(p[1] * px);
      for (let y = Math.max(0, cy - R); y <= Math.min(gh - 1, cy + R); y++) {
        let ky = ker[y - cy + R],
          o = y * gw;
        for (let x = Math.max(0, cx - R); x <= Math.min(gw - 1, cx + R); x++) d[o + x] += ky * ker[x - cx + R];
      }
    });
    for (let i = 0; i < d.length; i++) if (d[i] > mx) mx = d[i];
    let cv = document.createElement("canvas");
    cv.width = gw;
    cv.height = gh;
    let ctx = cv.getContext && cv.getContext("2d");
    if (!ctx || !mx) return null;
    let im = ctx.createImageData(gw, gh),
      q = im.data,
      top = Math.max(mx, 2.4);
    for (let i = 0; i < d.length; i++) {
      let v = d[i] / top;
      if (v < 0.03) continue;
      let col = mcColor(Math.min(1, v));
      q[i * 4] = col[0];
      q[i * 4 + 1] = col[1];
      q[i * 4 + 2] = col[2];
      q[i * 4 + 3] = Math.round(col[3] * 255 * Math.min(1, v / 0.12));
    }
    ctx.putImageData(im, 0, 0);
    return cv;
  }
  function mcUrl(mod, L) {
    let cv = L.length ? mcDensidad(mod, L) : null;
    try {
      return cv ? cv.toDataURL("image/png") : "";
    } catch (e) {
      return "";
    }
  }
  function mapaCalor(mod, L, label) {
    let c = campoDe(mod),
      url = mcUrl(mod, L);
    return campoSvg(
      mod,
      url ? `<image class="mc-img" x="0" y="0" width="${c.w}" height="${c.h}" preserveAspectRatio="none" href="${url}" xlink:href="${url}"/>` : "",
      { flecha: 1, label, cls: "mc", rayas: 1, attr: `data-n="${L.length}"` },
    );
  }
  /* Campograma de tiro: mitad del rival; gol verde, a puerta amarillo, fuera rojo hueco */
  function campograma(mod, L, label) {
    let s = campoDe(mod).w / 105,
      r = (1.3 * s + 0.35).toFixed(2),
      mk = (z) => {
        let p = locXY(mod, z),
          x = p[0].toFixed(1),
          y = p[1].toFixed(1);
        return z[0] === "gol"
          ? `<circle cx="${x}" cy="${y}" r="${r}" class="cg-gol"/>`
          : z[0] === "tp"
          ? `<circle cx="${x}" cy="${y}" r="${r}" class="cg-tp"/>`
          : `<circle cx="${x}" cy="${y}" r="${r}" class="cg-tf"/>`;
      };
    return campoSvg(mod, L.filter((z) => z[0] === "tf").map(mk).join("") + L.filter((z) => z[0] === "tp").map(mk).join("") + L.filter((z) => z[0] === "gol").map(mk).join(""), { vert: 1, label, cls: "cg" });
  }
  /* Bloque completo: filtros + mapa de calor + campograma. L: [[k,x,y,m,ev?]], todos de la misma modalidad */
  let mapaCtx = null;
  function mapasHtml(mod, L, quien) {
    if (!L.length)
      return `<h3 class="ci-h3">Mapa de calor y campograma de tiro</h3><p class="muted">Aún no hay acciones marcadas en el campo. En el Directo, después de apuntar un robo, un tiro o un gol, toca en el campo dónde ha sido. También después del partido, en «Editar partido › 📍 Dónde fue cada acción». Aquí saldrán sus mapas.</p>`;
    mapaCtx = { mod, L, k: "" };
    let ks = LOC_K.filter((k) => L.some((z) => z[0] === k[0])),
      T = L.filter((z) => TIRO_K.includes(z[0])),
      g = T.filter((z) => z[0] === "gol").length,
      tp = T.filter((z) => z[0] === "tp").length,
      tf = T.filter((z) => z[0] === "tf").length;
    let cg = T.length
      ? `<h3 class="ci-h3">Campograma de tiro</h3><div class="mapa-w">${campograma(mod, T, "Campograma de tiro de " + quien)}</div><p class="cg-ley"><span><i class="cg-i gol"></i>Gol <b>${g}</b></span><span><i class="cg-i tp"></i>A puerta <b>${tp}</b></span><span><i class="cg-i tf"></i>Fuera <b>${tf}</b></span></p><p class="muted">${T.length} tiros marcados${g ? ` · ${Math.round((g / T.length) * 100)} % acaban en gol` : ""}${tp + g ? ` · ${Math.round(((tp + g) / T.length) * 100)} % entre los palos` : ""}. La portería del rival, arriba.</p>`
      : "";
    return `<h3 class="ci-h3">Mapa de calor</h3><div class="mapa-f" role="group" aria-label="Qué acciones ver"><button type="button" data-mapk="" class="on" aria-pressed="true">Todas <b>${L.length}</b></button>${ks.map((k) => `<button type="button" data-mapk="${k[0]}" aria-pressed="false">${k[1]} <b>${L.filter((z) => z[0] === k[0]).length}</b></button>`).join("")}</div><div class="mapa-w" id="mapaHeat">${mapaCalor(mod, L, "Mapa de calor de " + quien)}</div><p class="mc-ley"><span>Pocas</span><i class="mc-grad"></i><span>Muchas acciones</span></p><p class="hint">Azul = pocas acciones en esa zona; turquesa y verde claro = donde más se repiten. Siempre atacando hacia la derecha (la portería del rival).</p>${cg}`;
  }
  document.addEventListener("click", (e) => {
    let b = e.target.closest("[data-mapk]");
    if (!b || !mapaCtx) return;
    let k = b.dataset.mapk,
      w = $("mapaHeat");
    if (!w) return;
    b.parentNode.querySelectorAll("[data-mapk]").forEach((n) => {
      n.classList.toggle("on", n === b);
      n.setAttribute("aria-pressed", n === b);
    });
    w.innerHTML = mapaCalor(mapaCtx.mod, k ? mapaCtx.L.filter((z) => z[0] === k) : mapaCtx.L, k ? locNom(k) : "Todas las acciones");
  });
  /* Directo: hoja de abajo para tocar dónde ha sido. state.lvLoc = {pid, k, ev?} */
  function lvLocHtml(m) {
    let q = state.lvLoc;
    if (!q) return "";
    let nom = q.k === "gol" ? "Gol" : (ESTP.find((s) => s[0] === q.k) || [])[1] || "";
    return `<div class="lv-loc" role="dialog" aria-label="Dónde ha sido"><div class="lv-loc-in"><p class="lv-loc-t"><b>📍 ¿Dónde ha sido?</b> ${esc(nom)} · ${esc(dname(q.pid))}</p>${campoSvg(m.modalidad, "", { flecha: 1, label: "Toca dónde ha sido", attr: 'data-lvloc="1"', cls: "lv-campo" })}<div class="lv-ctl"><button type="button" class="secondary" data-lvloc-no>Sin marcar</button><button type="button" class="secondary" data-lvloc-off>No preguntar más</button></div></div></div>`;
  }
  function lvLocCtl(m) {
    let on = locOn(),
      ok = locPuede(m.id, false);
    return `<div class="lv-locc"><button type="button" class="secondary small" data-lvloc-tg aria-pressed="${on}">📍 Marcar en el campo dónde fue: <b>${on ? "Sí" : "No"}</b></button>${
      esPro() ? "" : ok ? `<p class="muted lim-q">Plan gratuito: mapa de calor y campograma en ${LIM.mp} partidos al mes (${(envLee().mp || []).includes(m.id) ? "este partido ya cuenta" : "te quedan " + Math.max(0, LIM.mp - envUsados("mp"))}). Con Pro, ilimitado.</p>` : `<p class="muted lim-q">Plan gratuito: este mes ya has marcado en el campo en ${LIM.mp} partidos. Puedes seguir apuntando datos; para marcar dónde fue, plan Pro. <button type="button" class="linkb" data-lvloc-pro>Ver el plan Pro</button></p>`
    }</div>`;
  }
  /* La hoja va fuera de la pantalla del Directo (que se anima con transform) para quedarse fija abajo */
  function lvLocSync() {
    let m = state.live && state.lvLoc && state.lvLoc.mid === state.live && state.matches.find((z) => z.id === state.live),
      h = $("lvLocHost");
    if (!m) {
      if (h) h.innerHTML = "";
      if (state.lvLoc && state.lvLoc.mid !== state.live) state.lvLoc = null;
      return;
    }
    if (!h) {
      h = document.createElement("div");
      h.id = "lvLocHost";
      document.body.appendChild(h);
    }
    h.innerHTML = lvLocHtml(m);
  }
  function lvLocPide(m, pid, k, ev) {
    if (!locOn() || !pid || !locPuede(m.id, false)) return;
    state.lvLoc = { pid, k, ev: ev || "", mid: m.id };
  }
  function lvLocMarca(x, m, ev) {
    let q = state.lvLoc,
      svg = ev.target.closest("svg[data-lvloc]");
    state.lvLoc = null;
    if (!q || !svg || q.mid !== m.id) return;
    let e = entries(m).find((z) => z.id === q.pid);
    if (!e) return;
    let W = Number(svg.dataset.w),
      H = Number(svg.dataset.h),
      pt = svg.createSVGPoint();
    pt.x = ev.clientX;
    pt.y = ev.clientY;
    let ctm = svg.getScreenCTM();
    if (!ctm) return;
    let p = pt.matrixTransform(ctm.inverse());
    if (p.x < -W * 0.05 || p.x > W * 1.05 || p.y < -H * 0.08 || p.y > H * 1.08) return;
    locPuede(m.id, true);
    if (locAdd(e, q.k, (p.x / W) * 100, (p.y / H) * 100, liveMin(x), q.ev)) {
      if (!q.ev) {
        let u = state.lvUndo && state.lvUndo[state.lvUndo.length - 1];
        if (u && u.pid === q.pid && u.k === q.k) u.loc = 1;
      }
      liveStatSave(m);
    }
  }

  /* --- Exportar a Excel --- */
  const xlKey = () => `mf_excel:${curUser || ""}:${ymd(new Date()).slice(0, 7)}`;
  function xlUsados() {
    try {
      return Number(localStorage.getItem(xlKey())) || 0;
    } catch (e) {
      return 0;
    }
  }
  const xlQuedan = () =>
    esPro() ? "" : `<p class="muted lim-q">Plan gratuito: te quedan ${Math.max(0, LIM.xl - xlUsados())} de ${LIM.xl} exportaciones a Excel este mes. Con Pro, ilimitadas.</p>`;
  /* CRC32 para el zip */
  let crcT = null;
  function crc32(b) {
    if (!crcT) {
      crcT = new Uint32Array(256);
      for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        crcT[n] = c >>> 0;
      }
    }
    let c = 0xffffffff;
    for (let i = 0; i < b.length; i++) c = crcT[(c ^ b[i]) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }
  /* Zip sin comprimir (suficiente para un .xlsx y funciona en cualquier navegador) */
  function zipStore(files) {
    let enc = new TextEncoder(),
      parts = [],
      cen = [],
      off = 0,
      dd = ((2026 - 1980) << 9) | (1 << 5) | 1;
    files.forEach((f) => {
      let nm = enc.encode(f[0]),
        da = enc.encode(f[1]),
        crc = crc32(da),
        h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true);
      h.setUint16(4, 20, true);
      h.setUint16(6, 0x0800, true);
      h.setUint16(8, 0, true);
      h.setUint16(10, 0, true);
      h.setUint16(12, dd, true);
      h.setUint32(14, crc, true);
      h.setUint32(18, da.length, true);
      h.setUint32(22, da.length, true);
      h.setUint16(26, nm.length, true);
      h.setUint16(28, 0, true);
      let c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true);
      c.setUint16(4, 20, true);
      c.setUint16(6, 20, true);
      c.setUint16(8, 0x0800, true);
      c.setUint16(10, 0, true);
      c.setUint16(12, 0, true);
      c.setUint16(14, dd, true);
      c.setUint32(16, crc, true);
      c.setUint32(20, da.length, true);
      c.setUint32(24, da.length, true);
      c.setUint16(28, nm.length, true);
      c.setUint32(42, off, true);
      parts.push(h.buffer, nm, da);
      cen.push(c.buffer, nm);
      off += 30 + nm.length + da.length;
    });
    let cs = cen.reduce((a, b) => a + (b.byteLength || b.length), 0),
      e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true);
    e.setUint16(8, files.length, true);
    e.setUint16(10, files.length, true);
    e.setUint32(12, cs, true);
    e.setUint32(16, off, true);
    return new Blob(parts.concat(cen, [e.buffer]), {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
  }
  const xe = (s) =>
    String(s)
      .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, "")
      .replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const xcol = (i) => {
    let s = "";
    for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s;
    return s;
  };
  /* Fecha de Excel (número de días) a partir de "AAAA-MM-DD" */
  const xfecha = (f) => {
    let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(f || "");
    return m ? { d: (Date.UTC(+m[1], +m[2] - 1, +m[3]) - Date.UTC(1899, 11, 30)) / 864e5 } : f || "";
  };
  /* sheets: [{n: nombre, w: [anchos], rows: [[cabecera...], [valores...]]}] */
  function xlsxBlob(sheets) {
    let F = [],
      ns = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"',
      rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
      hd = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
    F.push([
      "[Content_Types].xml",
      hd +
        `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets
          .map((s, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`)
          .join("")}</Types>`,
    ]);
    F.push([
      "_rels/.rels",
      hd + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    ]);
    F.push([
      "xl/workbook.xml",
      hd +
        `<workbook ${ns} xmlns:r="${rel}"><sheets>${sheets.map((s, i) => `<sheet name="${xe(s.n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets><definedNames>${sheets
          .map((s, i) =>
            s.rows.length > 1 && !s.nf
              ? `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${xe(s.n)}'!$A$1:$${xcol(s.rows[0].length - 1)}$${s.rows.length}</definedName>`
              : "",
          )
          .join("")}</definedNames></workbook>`,
    ]);
    F.push([
      "xl/_rels/workbook.xml.rels",
      hd +
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets
          .map((s, i) => `<Relationship Id="rId${i + 1}" Type="${rel}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`)
          .join("")}<Relationship Id="rId${sheets.length + 1}" Type="${rel}/styles" Target="styles.xml"/></Relationships>`,
    ]);
    F.push([
      "xl/styles.xml",
      hd +
        `<styleSheet ${ns}><fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF0B6B3A"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="7"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="14" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="2" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyNumberFormat="1"/><xf numFmtId="9" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyNumberFormat="1"/><xf numFmtId="9" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
    ]);
    sheets.forEach((s, i) => {
      let filas = s.rows
        .map(
          (r, y) =>
            `<row r="${y + 1}">${r
              .map((v, x) => {
                if (v === "" || v == null) return "";
                let ref = xcol(x) + (y + 1);
                if (v && typeof v === "object" && typeof v.d === "number") return `<c r="${ref}" s="2"><v>${v.d}</v></c>`;
                /* Fórmula (v11.34): {f, v (resultado ya calculado), s (estilo: 3 negrita, 4 negrita 0,00, 5 negrita %, 6 %)} */
                if (v && typeof v === "object" && v.f) {
                  let st = v.s ? ` s="${v.s}"` : "";
                  return typeof v.v === "number" && isFinite(v.v) ? `<c r="${ref}"${st}><f>${xe(v.f)}</f><v>${v.v}</v></c>` : `<c r="${ref}"${st} t="str"><f>${xe(v.f)}</f><v>${xe(v.v == null ? "" : v.v)}</v></c>`;
                }
                if (v && typeof v === "object" && "b" in v) return typeof v.b === "number" ? `<c r="${ref}" s="3"><v>${v.b}</v></c>` : `<c r="${ref}" t="inlineStr" s="3"><is><t xml:space="preserve">${xe(v.b)}</t></is></c>`;
                if (typeof v === "number" && isFinite(v)) return `<c r="${ref}"><v>${v}</v></c>`;
                return `<c r="${ref}" t="inlineStr"${y ? "" : ' s="1"'}><is><t xml:space="preserve">${xe(v)}</t></is></c>`;
              })
              .join("")}</row>`,
        )
        .join("");
      F.push([
        `xl/worksheets/sheet${i + 1}.xml`,
        hd +
          `<worksheet ${ns}><sheetViews><sheetView workbookViewId="0"${i ? "" : ' tabSelected="1"'}><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${s.rows[0]
            .map((h, x) => `<col min="${x + 1}" max="${x + 1}" width="${(s.w && s.w[x]) || Math.max(9, String(h).length + 3)}" customWidth="1"/>`)
            .join("")}</cols><sheetData>${filas}</sheetData>${s.rows.length > 1 && !s.nf ? `<autoFilter ref="A1:${xcol(s.rows[0].length - 1)}${s.rows.length}"/>` : ""}</worksheet>`,
      ]);
    });
    return zipStore(F);
  }
  /* Informe de UN jugador en Excel (v11.34): una fila por partido con todo lo que hizo, una fila
     de TOTAL y otra de MEDIA POR PARTIDO con fórmulas, y una hoja «Resumen» con los porcentajes
     (a puerta, acierto, titularidades…) también con fórmulas. Gasta una de las exportaciones
     a Excel del mes (LIM.xl) en el plan gratuito; ilimitado con Pro. */
  function xlJugadorHojas(pid) {
    let p = state.players.find((x) => x.id === pid),
      P = fichaPartidos(pid)
        .slice()
        .sort((a, b) => String(a.m.fecha).localeCompare(String(b.m.fecha))),
      resTxt = (r) => (r ? (r.gf > r.gc ? "Victoria" : r.gf < r.gc ? "Derrota" : "Empate") : ""),
      H = ["Fecha", "Rival", "Jornada", "Resultado", "Marcador", "Titular", "Minutos", "Goles", "Minuto de los goles", "Asistencias", "Tiros a puerta", "Tiros fuera", "Tiros", "% a puerta", "Robos", "Pérdidas", "Balance robos-pérdidas", "Paradas", "Faltas", "Amarillas", "Rojas", "Capitán", "Portero"],
      n = P.length,
      a = 2,
      z = n + 1,
      R = [H];
    P.forEach((x, i) => {
      let y = i + 2,
        tp = stv(x.e, "tp"),
        tf = stv(x.e, "tf"),
        rob = stv(x.e, "rob"),
        per = stv(x.e, "per");
      R.push([
        xfecha(x.m.fecha),
        x.m.rival || "Rival",
        jorTxt(x.m.alineacion),
        resTxt(x.r),
        x.r ? `${x.r.gf}-${x.r.gc}` : "",
        x.tit ? "Sí" : "No",
        x.min,
        x.gol,
        x.gm.map((v) => v + "'").join(", "),
        stv(x.e, "asi"),
        tp,
        tf,
        { f: `K${y}+L${y}`, v: tp + tf },
        { f: `IF(M${y}>0,K${y}/M${y},"")`, v: tp + tf ? tp / (tp + tf) : "", s: 6 },
        rob,
        per,
        { f: `O${y}-P${y}`, v: rob - per },
        stv(x.e, "par"),
        stv(x.e, "fal"),
        x.am,
        x.ro,
        x.cap ? "Sí" : "",
        x.gk ? "Sí" : "",
      ]);
    });
    let t = totals(pid),
      tir = t.tp + t.tf,
      SUM = (c, v) => ({ f: `SUM(${c}${a}:${c}${z})`, v, s: 3 }),
      AVG = (c, v) => ({ f: `IF(COUNT(${c}${a}:${c}${z})>0,AVERAGE(${c}${a}:${c}${z}),"")`, v: n ? v / n : "", s: 4 }),
      yT = n + 3,
      yM = n + 4;
    if (n) {
      R.push([]);
      R.push([{ b: "TOTAL" }, { b: n + (n === 1 ? " partido" : " partidos") }, "", "", "", { f: `COUNTIF(F${a}:F${z},"Sí")`, v: t.starts, s: 3 }, SUM("G", t.minutes), SUM("H", t.goals), "", SUM("J", t.asi), SUM("K", t.tp), SUM("L", t.tf), SUM("M", tir), { f: `IF(M${yT}>0,K${yT}/M${yT},"")`, v: tir ? t.tp / tir : "", s: 5 }, SUM("O", t.rob), SUM("P", t.per), SUM("Q", t.rob - t.per), SUM("R", t.par), SUM("S", t.fal), SUM("T", t.amarillas), SUM("U", t.rojas), { f: `COUNTIF(V${a}:V${z},"Sí")`, v: t.cap, s: 3 }, ""]);
      R.push([{ b: "MEDIA POR PARTIDO" }, "", "", "", "", { f: `IF(${n}>0,F${yT}/${n},"")`, v: n ? t.starts / n : "", s: 5 }, AVG("G", t.minutes), AVG("H", t.goals), "", AVG("J", t.asi), AVG("K", t.tp), AVG("L", t.tf), AVG("M", tir), "", AVG("O", t.rob), AVG("P", t.per), AVG("Q", t.rob - t.per), AVG("R", t.par), AVG("S", t.fal), AVG("T", t.amarillas), AVG("U", t.rojas), "", ""]);
    }
    /* Hoja Resumen: cada dato con su fórmula sobre la fila TOTAL de «Partido a partido» */
    let S = "'Partido a partido'!",
      T = (c) => `${S}${c}${yT}`,
      pct = (f, v) => ({ f: `IF(${f.split("/")[1]}>0,${f},"")`, v, s: 6 }),
      num = (f, v) => ({ f, v }),
      dec = (f, v) => ({ f: `IF(${f.split("/")[1]}>0,ROUND(${f},2),"")`, v: v === "" ? "" : Math.round(v * 100) / 100 }),
      RS = [["Dato", "Valor", "Cómo se calcula"]];
    RS.push(["Jugador", (dorsal(p) ? dorsal(p) + " · " : "") + (p ? p.nombre : ""), ""], ["Equipo", teamName(p && p.modalidad), ""], ["Posición", p ? posNom(p.modalidad, p.posicion) : "", ""], ["Exportado el", xfecha(ymd(new Date())), ""]);
    if (n)
      RS.push(
        ["Partidos", num(`COUNTA(${S}A${a}:A${z})`, n), "Partidos en los que estuvo convocado"],
        ["Titular", num(T("F"), t.starts), ""],
        ["% de partidos de titular", pct(`${T("F")}/${n}`, t.starts / n), "Titular / partidos"],
        ["Minutos", num(T("G"), t.minutes), ""],
        ["Minutos por partido", dec(`${T("G")}/${n}`, t.minutes / n), "Minutos / partidos"],
        ["Goles", num(T("H"), t.goals), ""],
        ["Goles por partido", dec(`${T("H")}/${n}`, t.goals / n), "Goles / partidos"],
        ["Minutos por gol", dec(`${T("G")}/${T("H")}`, t.goals ? t.minutes / t.goals : ""), "Minutos / goles"],
        ["Asistencias", num(T("J"), t.asi), ""],
        ["Goles + asistencias", num(`${T("H")}+${T("J")}`, t.goals + t.asi), ""],
        ["Goles + asist. por partido", dec(`(${T("H")}+${T("J")})/${n}`, (t.goals + t.asi) / n), "(Goles + asistencias) / partidos"],
        ["Tiros", num(T("M"), tir), "A puerta + fuera"],
        ["Tiros por partido", dec(`${T("M")}/${n}`, tir / n), "Tiros / partidos"],
        ["% de tiros a puerta", pct(`${T("K")}/${T("M")}`, tir ? t.tp / tir : ""), "Tiros a puerta / tiros"],
        ["% de acierto (goles / tiros)", pct(`${T("H")}/${T("M")}`, tir ? t.goals / tir : ""), "Goles / tiros"],
        ["Robos", num(T("O"), t.rob), ""],
        ["Robos por partido", dec(`${T("O")}/${n}`, t.rob / n), "Robos / partidos"],
        ["Pérdidas", num(T("P"), t.per), ""],
        ["Pérdidas por partido", dec(`${T("P")}/${n}`, t.per / n), "Pérdidas / partidos"],
        ["Balance robos − pérdidas", num(T("Q"), t.rob - t.per), "Robos − pérdidas"],
        ["% de balones ganados", pct(`${T("O")}/(${T("O")}+${T("P")})`, t.rob + t.per ? t.rob / (t.rob + t.per) : ""), "Robos / (robos + pérdidas)"],
        ["Paradas", num(T("R"), t.par), ""],
        ["Faltas", num(T("S"), t.fal), ""],
        ["Amarillas", num(T("T"), t.amarillas), ""],
        ["Rojas", num(T("U"), t.rojas), ""],
        ["Capitán", num(T("V"), t.cap), "Partidos de capitán"],
      );
    else RS.push(["Partidos", 0, "Aún no ha jugado ningún partido"]);
    return [
      { n: "Resumen", rows: RS, w: [30, 22, 36], nf: 1 },
      { n: "Partido a partido", rows: R, w: [12, 22, 14, 10, 9, 8, 9, 7, 18, 11, 13, 11, 7, 10, 7, 9, 13, 9, 7, 10, 7, 9, 9], nf: 1 },
    ];
  }
  async function xlJugador(pid) {
    let p = state.players.find((x) => x.id === pid);
    if (!p) return;
    if (!esPro() && xlUsados() >= LIM.xl)
      return proLimite(`En el plan gratuito puedes exportar a Excel <b>${LIM.xl} veces al mes</b> (del equipo o de un jugador) y este mes ya lo has hecho. Ver la ficha de cada jugador en la app es gratis. El mes que viene vuelves a tener ${LIM.xl}.`);
    let sl = (t) =>
        String(t || "")
          .normalize("NFD")
          .replace(/[̀-ͯ]/g, "")
          .replace(/[^a-z0-9]+/gi, "-")
          .replace(/^-|-$/g, "")
          .toLowerCase(),
      fname = `jugador-${sl(p.nombre) || "jugador"}-${MFN(p.modalidad || state.mode)}-${ymd(new Date())}.xlsx`,
      ok = await bajaArchivo(xlsxBlob(xlJugadorHojas(pid)), fname, "Informe de " + p.nombre);
    if (!ok) return;
    if (!esPro())
      try {
        localStorage.setItem(xlKey(), String(xlUsados() + 1));
      } catch (e) {}
    note("Excel listo: " + fname, true);
    let q = !$("info").classList.contains("hidden") && $("infoBody").querySelector(".lim-q:last-child");
    if (q) q.outerHTML = xlQuedan() || "<span></span>";
  }
  /* Los datos del equipo elegido, en 4 hojas */
  function xlHojas() {
    let G = games()
        .slice()
        .sort((a, b) => a.fecha.localeCompare(b.fecha)),
      R = roster(),
      pj = (id) => state.players.find((p) => p.id === id),
      dor = (id) => {
        let d = dorsal(pj(id));
        return d ? Number(d) : "";
      },
      pos = (id) => {
        let p = pj(id);
        return p ? posNom(p.modalidad, p.posicion) : "";
      },
      resTxt = (r) => (r ? (r.gf > r.gc ? "Victoria" : r.gf < r.gc ? "Derrota" : "Empate") : ""),
      tr = entrenosOn() && state.trOk ? trainings().filter((t) => t.fecha <= ymd(new Date())) : null;
    /* Hoja 1: jugadores (totales) */
    let H1 = ["Dorsal", "Jugador", "Posición", "Otra posición", "Pie", "Partidos", "Titular", "Suplente", "Minutos", "Min. por partido", "Goles", "Asistencias", "Goles + asist.", "Min. por gol", "Robos", "Pérdidas", "Balance robos-pérdidas", "Tiros a puerta", "Tiros fuera", "Tiros", "% a puerta", "Paradas", "Faltas", "Amarillas", "Rojas", "Capitán"];
    if (tr) H1.push("Entrenos: vino", "Entrenos: tarde", "Entrenos: faltó", "Entrenos: justificada");
    let S1 = [H1].concat(
      R.map((p) => {
        let t = totals(p.id),
          tir = t.tp + t.tf,
          r = [dor(p.id), p.nombre, posNom(p.modalidad, p.posicion), posNom(p.modalidad, p.posicion2), pieNom(p.pie), t.games, t.starts, t.games - t.starts, t.minutes, t.games ? Math.round(t.minutes / t.games) : 0, t.goals, t.asi, t.goals + t.asi, t.goals ? Math.round(t.minutes / t.goals) : "", t.rob, t.per, t.rob - t.per, t.tp, t.tf, tir, tir ? Math.round((t.tp / tir) * 100) : "", t.par, t.fal, t.amarillas, t.rojas, t.cap];
        if (tr) {
          let c = { si: 0, tarde: 0, no: 0, jus: 0 };
          tr.forEach((x) => {
            let v = (x.asistencia || {})[p.id];
            if (c[v] !== undefined) c[v]++;
          });
          r.push(c.si, c.tarde, c.no, c.jus);
        }
        return r;
      }),
    );
    /* Hoja 2: una fila por jugador y partido */
    let S2 = [["Fecha", "Rival", "Jornada", "Goles a favor", "Goles en contra", "Resultado", "Dorsal", "Jugador", "Posición", "Titular", "Minutos", "Goles", "Minuto de los goles", "Asistencias", "Robos", "Pérdidas", "Tiros a puerta", "Tiros fuera", "Paradas", "Faltas", "Amarillas", "Rojas", "Capitán", "Portero"]];
    /* Hoja 3: cada acción con su minuto */
    let S3 = [["Fecha", "Rival", "Jornada", "Minuto", "Parte", "Acción", "Dorsal", "Jugador", "Posición"]];
    /* Hoja 5 (v11.27): dónde fue cada acción marcada en el campo, para Power BI o similares */
    let S5 = [["Fecha", "Rival", "Jornada", "Minuto", "Parte", "Acción", "Dorsal", "Jugador", "Posición", "X (0-100)", "Y (0-100)", "X (metros)", "Y (metros)", "Tercio", "Carril"]];
    let S4 = [["Fecha", "Rival", "Jornada", "Goles a favor", "Goles en contra", "Resultado", "Convocados", "Robos", "Pérdidas", "Tiros", "Tiros del rival", "Faltas", "Faltas del rival"]];
    G.forEach((m) => {
      let al = m.alineacion || {},
        r = al.resultado,
        E = entries(m),
        ids = E.map((e) => e.id),
        gk = gkOf(al, ids),
        x = liveRows[m.id],
        ev = x && Array.isArray(x.eventos) ? x.eventos : [],
        pm = Number(al.parte) || Number(x && x.parte_min) || 0,
        tj = mdList(al, "tarjetas"),
        fe = xfecha(m.fecha),
        riv = m.rival || "Rival",
        jo = jorTxt(al),
        A = [],
        parte = (mi, p) => (p === 1 || p === 2 ? p : mi === "" || !pm ? "" : mi <= pm ? 1 : 2),
        acc = (mi, p, que, id, nom) => A.push([fe, riv, jo, mi, parte(mi, p), que, id ? dor(id) : "", id ? name(id) : nom || "", id ? pos(id) : ""]),
        tot = (k) => E.reduce((a, e) => a + stv(e, k), 0),
        F = al.faltas || {},
        gol = ev.filter((z) => z.t === "f" || z.t === "c");
      E.forEach((e) => {
        let gm = ev.filter((z) => z.t === "f" && z.pid === e.id).map((z) => Number(z.m) || 0),
          t = tj.filter((z) => z.pid === e.id);
        S2.push([fe, riv, jo, r ? r.gf : "", r ? r.gc : "", resTxt(r), dor(e.id), name(e.id), pos(e.id), e.starter ? "Sí" : "No", Number(e.minutes) || 0, Math.max(0, Number(e.goals) || 0), gm.map((n) => n + "'").join(", "), stv(e, "asi"), stv(e, "rob"), stv(e, "per"), stv(e, "tp"), stv(e, "tf"), stv(e, "par"), stv(e, "fal"), t.filter((z) => z.c !== "r").length, t.filter((z) => z.c === "r").length, al.capitan === e.id ? "Sí" : "", gk === e.id ? "Sí" : ""]);
        /* Datos del Directo: los apuntados con la app llevan su minuto (stm); los puestos a mano, sin minuto */
        ESTP.forEach((s) => {
          let n = stv(e, s[0]),
            mins = (e.stm && Array.isArray(e.stm[s[0]]) ? e.stm[s[0]] : []).slice().sort((a, b) => a - b);
          for (let i = 0; i < n; i++) acc(mins[i] != null ? Number(mins[i]) || 0 : "", 0, s[1], e.id);
        });
        if (!gol.length) for (let i = 0; i < (Number(e.goals) || 0); i++) acc("", 0, "Gol", e.id);
        let cm = campoDe(m.modalidad);
        locDe(e).forEach((z) => {
          let mi = Number(z[3]) || 0,
            ge = z[4] && ev.find((g) => g.id === z[4]);
          S5.push([fe, riv, jo, mi, parte(mi, ge ? ge.p : 0), z[0] === "gol" ? "Gol" : (ESTP.find((s) => s[0] === z[0]) || [])[1] || z[0], dor(e.id), name(e.id), pos(e.id), z[1], z[2], Math.round(z[1] * cm.w) / 100, Math.round(z[2] * cm.h) / 100, z[1] < 100 / 3 ? "Defensivo" : z[1] < 200 / 3 ? "Medio" : "Ofensivo", z[2] < 100 / 3 ? "Izquierdo" : z[2] < 200 / 3 ? "Central" : "Derecho"]);
        });
      });
      gol.forEach((z) => (z.t === "f" ? acc(Number(z.m) || 0, z.p, "Gol", z.pid && ids.includes(z.pid) ? z.pid : "", z.n || "") : acc(Number(z.m) || 0, z.p, "Gol del rival", "", z.n ? (z.d ? z.d + " · " : "") + z.n : riv)));
      mdList(al, "cambios").forEach((z) => {
        let mi = z.ds ? (pm || "") : z.m === "" || z.m == null ? "" : Number(z.m) || 0,
          p = z.ds ? 0 : z.p;
        if (z.sale) acc(mi, p, "Cambio: sale", z.sale);
        if (z.entra) acc(mi, p, "Cambio: entra", z.entra);
      });
      tj.forEach((z) => acc(z.m === "" || z.m == null ? "" : Number(z.m) || 0, 0, z.c === "r" ? "Roja" : "Amarilla", z.pid));
      A.sort((a, b) => (a[3] === "" ? 999 : a[3]) - (b[3] === "" ? 999 : b[3]));
      S3.push(...A);
      S4.push([fe, riv, jo, r ? r.gf : "", r ? r.gc : "", resTxt(r), E.length, tot("rob"), tot("per"), tot("tp") + tot("tf"), Number((al.estR || {}).tir) || 0, (Number(F.n1) || 0) + (Number(F.n2) || 0), (Number(F.r1) || 0) + (Number(F.r2) || 0)]);
    });
    return [
      { n: "Jugadores", rows: S1, w: [8, 22, 20, 20, 12] },
      { n: "Partidos", rows: S2, w: [12, 20, 14, 8, 8, 10, 8, 22, 20, 8, 9, 7, 18] },
      { n: "Acciones", rows: S3, w: [12, 20, 14, 9, 7, 16, 8, 22, 20] },
      { n: "Equipo", rows: S4, w: [12, 20, 14] },
      { n: "Mapa", rows: S5, w: [12, 20, 14, 9, 7, 16, 8, 22, 20, 10, 10, 11, 11, 11, 10] },
      ...xlGkHojas(),
    ];
  }
  /* Hojas «Porteros» y «Goles por minutos» (v11.64) con fórmulas: si cambias un número se recalcula. */
  function xlGkHojas() {
    let G = gkPartidos(),
      L = gkStats(G).filter((x) => x.pj),
      P = [["Dorsal", "Portero", "Partidos", "Minutos", "Paradas", "Goles encajados", "Encajados por partido", "% de paradas", "Porterías a cero"]];
    L.forEach((x, i) => {
      let y = i + 2,
        d = dorsal(state.players.find((p) => p.id === x.id));
      P.push([d ? Number(d) : "", name(x.id), x.pj, x.min, x.par, x.gc, { f: `IF(C${y}>0,ROUND(F${y}/C${y},2),"")`, v: x.pj ? Math.round((x.gc / x.pj) * 100) / 100 : "" }, { f: `IF(E${y}+F${y}>0,E${y}/(E${y}+F${y}),"")`, v: x.par + x.gc ? x.par / (x.par + x.gc) : "", s: 6 }, x.cero]);
    });
    let S = tramoStats(G),
      n = S.T.length,
      T = [["Parte", "Minutos", "Goles a favor", "% a favor", "Goles en contra", "% en contra"]];
    S.T.forEach((x, i) => {
      let y = i + 2;
      T.push([x.i < 3 ? "1ª parte" : "2ª parte", x.t, x.f, { f: `IF(SUM(C$2:C$${n + 1})>0,C${y}/SUM(C$2:C$${n + 1}),"")`, v: S.F ? x.f / S.F : "", s: 6 }, x.c, { f: `IF(SUM(E$2:E$${n + 1})>0,E${y}/SUM(E$2:E$${n + 1}),"")`, v: S.C ? x.c / S.C : "", s: 6 }]);
    });
    T.push(["TOTAL", "", { f: `SUM(C2:C${n + 1})`, v: S.F, s: 3 }, "", { f: `SUM(E2:E${n + 1})`, v: S.C, s: 3 }, ""]);
    if (S.sin.f + S.sin.c) T.push(["Sin minuto", "", S.sin.f, "", S.sin.c, ""]);
    return [
      { n: "Porteros", rows: P, w: [8, 22, 10, 10, 10, 15, 18, 13, 15] },
      { n: "Goles por minutos", rows: T, w: [10, 12, 14, 11, 16, 13], nf: 1 },
    ];
  }
  async function bajaArchivo(blob, fname, titulo) {
    let file = null;
    try {
      file = new File([blob], fname, { type: blob.type });
    } catch (e) {}
    if (file && navigator.canShare && navigator.canShare({ files: [file] }) && window.matchMedia("(pointer:coarse)").matches) {
      try {
        await navigator.share({ files: [file], title: titulo });
        return true;
      } catch (e) {
        if (e && e.name === "AbortError") return false;
      }
    }
    let a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = fname;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    return true;
  }
  async function xlExporta() {
    if (!roster().length && !games().length) return note("Aún no hay jugadores ni partidos que exportar.");
    if (!esPro() && xlUsados() >= LIM.xl)
      return proLimite(`En el plan gratuito puedes exportar a Excel <b>${LIM.xl} veces al mes</b> y este mes ya lo has hecho. Ver la ficha de cada jugador en la app es gratis. El mes que viene vuelves a tener ${LIM.xl}.`);
    let slug = String(teamName(state.mode) || "equipo")
        .normalize("NFD")
        .replace(/[̀-ͯ]/g, "")
        .replace(/[^a-z0-9]+/gi, "-")
        .replace(/^-|-$/g, "")
        .toLowerCase(),
      fname = `estadisticas-${MFN(state.mode)}-${slug || "equipo"}-${ymd(new Date())}.xlsx`,
      ok = await bajaArchivo(xlsxBlob(xlHojas()), fname, "Estadísticas");
    if (!ok) return;
    if (!esPro())
      try {
        localStorage.setItem(xlKey(), String(xlUsados() + 1));
      } catch (e) {}
    note("Excel listo: " + fname, true);
    if (!$("info").classList.contains("hidden") && $("infoTitle").textContent === "Ficha del jugador") {
      let q = $("infoBody").querySelector(".lim-q:last-child");
      if (q) q.outerHTML = xlQuedan() || "<span></span>";
    }
  }
  document.addEventListener("click", (e) => {
    let f = e.target.closest("[data-ficha]");
    if (f && !e.target.closest(".zoomable,[data-action]")) {
      fichaAbre(f.dataset.ficha);
      return;
    }
    let ed = e.target.closest("[data-ficha-ed]");
    if (ed) {
      $("info").classList.add("hidden");
      playerEdit(ed.dataset.fichaEd);
      return;
    }
    let xj = e.target.closest("[data-xlj]");
    if (xj) return xlJugador(xj.dataset.xlj).catch((x) => note("No se pudo crear el Excel: " + (x.message || x)));
    if (e.target.closest("[data-xl]")) xlExporta().catch((x) => note("No se pudo crear el Excel: " + (x.message || x)));
  });
  document.addEventListener("keydown", (e) => {
    let f = e.target && e.target.closest && e.target.closest("[data-ficha]");
    if (f && (e.key === "Enter" || e.key === " ") && !e.target.closest(".zoomable")) {
      e.preventDefault();
      fichaAbre(f.dataset.ficha);
    }
  });
  /* ===== Importar jugadores desde Excel o CSV (v11.79) =====
     Para clubes y equipos con muchos jugadores: en «Plantilla › Importar desde Excel» se elige un
     .xlsx (Excel, Google Sheets, Numbers) o un .csv, o se pegan las celdas copiadas. Columnas:
     Nombre (o Nombre + Apellidos), Dorsal, Posición, Fecha de nacimiento y Pie, en cualquier orden
     (se reconocen por la cabecera; sin cabecera, en ese orden). Se ve una vista previa con lo que se
     va a importar, lo que tiene avisos (dorsal repetido, posición o fecha que no se entiende), lo que
     ya está en la plantilla y lo que no cabe en el plan gratuito. Importar es gratis; el tope es el
     de jugadores del plan gratuito (MODES[].maxP: 10 en F7 y sala, 16 en F11). Pro: sin límite.
     El .xlsx se lee en el móvil sin librerías (inflate propio: iPad antiguo no tiene DecompressionStream).
     Columna nueva futbol_personal_jugadores.fecha_nacimiento (supabase-importar.sql): sin ella se
     importa el resto y se avisa. */
  const IMP_MAX = 500;
  /* Descomprime «deflate» (lo que usan los .xlsx por dentro) */
  function inflateRaw(src) {
    let buf = new Uint8Array(Math.max(4096, src.length * 4)),
      op = 0,
      pos = 0,
      bb = 0,
      bc = 0;
    const put = (b) => {
        if (op >= buf.length) {
          let n = new Uint8Array(buf.length * 2);
          n.set(buf);
          buf = n;
        }
        buf[op++] = b;
      },
      bits = (n) => {
        while (bc < n) {
          if (pos >= src.length) throw Error("zip");
          bb |= src[pos++] << bc;
          bc += 8;
        }
        let v = bb & ((1 << n) - 1);
        bb >>>= n;
        bc -= n;
        return v;
      },
      build = (lens) => {
        let cnt = new Uint16Array(16),
          off = new Uint16Array(16),
          sym = new Uint16Array(lens.length);
        lens.forEach((l) => cnt[l]++);
        cnt[0] = 0;
        for (let i = 1; i < 16; i++) off[i] = off[i - 1] + cnt[i - 1];
        lens.forEach((l, s) => {
          if (l) sym[off[l]++] = s;
        });
        return { cnt, sym };
      },
      dec = (h) => {
        let code = 0,
          first = 0,
          idx = 0;
        for (let l = 1; l < 16; l++) {
          code |= bits(1);
          let c = h.cnt[l];
          if (code - c < first) return h.sym[idx + (code - first)];
          idx += c;
          first += c;
          first <<= 1;
          code <<= 1;
        }
        throw Error("zip");
      },
      LB = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258],
      LE = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0],
      DB = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577],
      DE = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13],
      ORD = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
    let last;
    do {
      last = bits(1);
      let t = bits(2);
      if (t === 0) {
        bb = bc = 0;
        let len = src[pos] | (src[pos + 1] << 8);
        pos += 4;
        if (pos + len > src.length) throw Error("zip");
        for (let i = 0; i < len; i++) put(src[pos++]);
        continue;
      }
      let L, D;
      if (t === 1) {
        let l = [];
        for (let i = 0; i < 288; i++) l.push(i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8);
        L = build(l);
        D = build(new Array(30).fill(5));
      } else if (t === 2) {
        let hl = bits(5) + 257,
          hd = bits(5) + 1,
          hc = bits(4) + 4,
          cl = new Array(19).fill(0),
          ls = [];
        for (let i = 0; i < hc; i++) cl[ORD[i]] = bits(3);
        let ch = build(cl);
        while (ls.length < hl + hd) {
          let s = dec(ch),
            r;
          if (s < 16) ls.push(s);
          else if (s === 16) {
            if (!ls.length) throw Error("zip");
            let p = ls[ls.length - 1];
            for (r = 3 + bits(2); r--; ) ls.push(p);
          } else if (s === 17) for (r = 3 + bits(3); r--; ) ls.push(0);
          else for (r = 11 + bits(7); r--; ) ls.push(0);
        }
        L = build(ls.slice(0, hl));
        D = build(ls.slice(hl, hl + hd));
      } else throw Error("zip");
      for (;;) {
        let s = dec(L);
        if (s < 256) put(s);
        else if (s === 256) break;
        else {
          s -= 257;
          if (s > 28) throw Error("zip");
          let len = LB[s] + bits(LE[s]),
            ds = dec(D),
            d = DB[ds] + bits(DE[ds]);
          if (d > op) throw Error("zip");
          for (let k = 0; k < len; k++) put(buf[op - d]);
        }
      }
    } while (!last);
    return buf.subarray(0, op);
  }
  /* Abre un .zip (un .xlsx es un zip): {nombre: () => bytes} */
  function unzip(u8) {
    let dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength),
      e = -1;
    for (let i = u8.length - 22; i >= Math.max(0, u8.length - 66000); i--)
      if (dv.getUint32(i, true) === 0x06054b50) {
        e = i;
        break;
      }
    if (e < 0) throw Error("zip");
    let n = dv.getUint16(e + 10, true),
      p = dv.getUint32(e + 16, true),
      td = new TextDecoder(),
      out = {};
    for (let k = 0; k < n; k++) {
      if (dv.getUint32(p, true) !== 0x02014b50) throw Error("zip");
      let met = dv.getUint16(p + 10, true),
        cs = dv.getUint32(p + 20, true),
        nl = dv.getUint16(p + 28, true),
        xl = dv.getUint16(p + 30, true),
        cl = dv.getUint16(p + 32, true),
        lo = dv.getUint32(p + 42, true),
        nm = td.decode(u8.subarray(p + 46, p + 46 + nl));
      p += 46 + nl + xl + cl;
      let ini = lo + 30 + dv.getUint16(lo + 26, true) + dv.getUint16(lo + 28, true),
        raw = u8.subarray(ini, ini + cs);
      out[nm] = () => (met === 0 ? raw : met === 8 ? inflateRaw(raw) : new Uint8Array(0));
    }
    return out;
  }
  /* Primera hoja de un .xlsx → filas de celdas (texto o número) */
  function leeXlsx(u8) {
    let z = unzip(u8),
      td = new TextDecoder(),
      xml = (k) => (z[k] ? new DOMParser().parseFromString(td.decode(z[k]()), "application/xml") : null),
      T = (d, n) => (d ? Array.from(d.getElementsByTagNameNS("*", n)) : []),
      ss = T(xml("xl/sharedStrings.xml"), "si").map((si) => T(si, "t").map((t) => t.textContent).join("")),
      ruta = "";
    try {
      let sh = T(xml("xl/workbook.xml"), "sheet")[0],
        rid = sh.getAttribute("r:id") || sh.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id"),
        rel = T(xml("xl/_rels/workbook.xml.rels"), "Relationship").find((r) => r.getAttribute("Id") === rid),
        t = rel.getAttribute("Target");
      ruta = t.charAt(0) === "/" ? t.slice(1) : "xl/" + t.replace(/^\.\//, "");
    } catch (e) {}
    if (!z[ruta]) ruta = z["xl/worksheets/sheet1.xml"] ? "xl/worksheets/sheet1.xml" : Object.keys(z).filter((k) => /^xl\/worksheets\/[^/]+\.xml$/.test(k)).sort()[0];
    if (!ruta) throw Error("hoja");
    let rows = [],
      col = (ref) => {
        let m = /^([A-Z]+)/.exec(ref || ""),
          c = 0;
        if (!m) return -1;
        for (let i = 0; i < m[1].length; i++) c = c * 26 + m[1].charCodeAt(i) - 64;
        return c - 1;
      };
    T(xml(ruta), "row").forEach((r, ri) => {
      let fila = [],
        y = parseInt(r.getAttribute("r")) - 1;
      T(r, "c").forEach((c, ci) => {
        let x = col(c.getAttribute("r")),
          t = c.getAttribute("t"),
          v = T(c, "v")[0],
          val = "";
        if (x < 0) x = ci;
        if (t === "s") val = v ? ss[+v.textContent] || "" : "";
        else if (t === "inlineStr") val = T(c, "t").map((q) => q.textContent).join("");
        else if (v) val = t === "str" || t === "e" || t === "d" || t === "b" ? v.textContent : isFinite(+v.textContent) ? +v.textContent : v.textContent;
        if (x < 200) fila[x] = val;
      });
      rows[y >= 0 && y < 5000 ? y : ri] = fila;
    });
    return Array.from(rows, (r) => Array.from(r || [], (v) => (v == null ? "" : v)));
  }
  /* Texto CSV (o celdas pegadas, separadas por tabulador) → filas */
  function leeCsv(txt) {
    txt = String(txt || "").replace(/^﻿/, "");
    let l1 = txt.split(/\r?\n/).find((l) => l.trim()) || "",
      sep = ["\t", ";", ","].map((s) => [s, l1.split(s).length]).sort((a, b) => b[1] - a[1])[0][0],
      rows = [],
      fila = [],
      cel = "",
      q = false;
    for (let i = 0; i < txt.length; i++) {
      let ch = txt[i];
      if (q) {
        if (ch === '"') {
          if (txt[i + 1] === '"') {
            cel += '"';
            i++;
          } else q = false;
        } else cel += ch;
      } else if (ch === '"' && !cel.trim()) q = true;
      else if (ch === sep) {
        fila.push(cel);
        cel = "";
      } else if (ch === "\n" || ch === "\r") {
        if (ch === "\r" && txt[i + 1] === "\n") i++;
        fila.push(cel);
        rows.push(fila);
        fila = [];
        cel = "";
      } else cel += ch;
    }
    if (cel || fila.length) {
      fila.push(cel);
      rows.push(fila);
    }
    return rows;
  }
  const impN = (s) =>
    String(s == null ? "" : s)
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  /* Qué columna es cada cosa, por el texto de la cabecera */
  function impCols(h) {
    let c = {};
    h.forEach((v, i) => {
      let t = impN(v);
      if (!t) return;
      let k = /^(nombre|jugador|jugadora|nombre y apellidos|nombre completo|name|alumno|deportista)\b/.test(t)
        ? "nom"
        : /apellido/.test(t)
          ? "ape"
          : /dorsal|^n$|^no$|^num|^numero|camiseta|^#$/.test(t)
            ? "dor"
            : /posicion|demarcacion|puesto|^pos\b/.test(t)
              ? /2|otra|secundaria/.test(t)
                ? "pos2"
                : "pos"
              : /nacimiento|^fecha|^f nac|nacido|cumple|birth|^nac\b/.test(t)
                ? "fec"
                : /^pie\b|lateralidad|pierna|^pie habil/.test(t)
                  ? "pie"
                  : "";
      if (k && c[k] === undefined) c[k] = i;
    });
    return c;
  }
  /* Posición escrita a mano → código de la app (POR, DFC, PIV…) */
  function impPos(v, mod) {
    let t = impN(v);
    if (!t) return "";
    let L = posL(mod),
      x = L.find((p) => impN(p[0]) === t || impN(p[1]) === t);
    if (x) return x[0];
    let S =
      mod === "fs"
        ? [
            [/^(portero|portera|porter|arquero|guardameta|gk)/, "POR"],
            [/^(cierre|defensa|defensor|central|def)/, "CIE"],
            [/^ala.*(der|dcho|dcha)/, "ALD"],
            [/^ala.*(izq|izdo|izda)/, "ALI"],
            [/^(pivot|pivo|piv)/, "PIV"],
            [/^(universal|ala$|alas$|medio)/, "UNI"],
          ]
        : [
            [/^(portero|portera|porter|arquero|guardameta|gk)/, "POR"],
            [/^lateral.*(der|dcho|dcha)/, "LD"],
            [/^lateral.*(izq|izdo|izda)/, "LI"],
            [/^(defensa central|central|defensa|defensor|dfc|def)/, "DFC"],
            [/^carrilero/, "CAR"],
            [/^(pivote|mediocentro defensivo|medio defensivo|mcd)/, "MCD"],
            [/^(mediapunta|enganche)/, "MP"],
            [/^(medio|centrocampista|mediocampista|mediocentro|volante|interior|centro)/, "MC"],
            [/^extremo.*(der|dcho|dcha)/, "ED"],
            [/^extremo.*(izq|izdo|izda)/, "EI"],
            [/^(delantero|punta|ariete|dc|del)/, "DC"],
          ];
    let s = S.find((r) => r[0].test(t));
    return s ? s[1] : null;
  }
  function impPie(v) {
    let t = impN(v);
    if (!t) return "";
    if (/^(d|diestro|diestra|derecho|derecha|dcho|dcha|der)$/.test(t)) return "D";
    if (/^(z|i|zurdo|zurda|izquierdo|izquierda|izdo|izda|izq)$/.test(t)) return "Z";
    if (/^(a|ambidiestro|ambidiestra|ambos|los dos)$/.test(t)) return "A";
    return null;
  }
  /* Fecha (número de Excel, 15/03/2014, 15-3-14, 2014-03-15…) → "AAAA-MM-DD" */
  function impFecha(v) {
    if (v === "" || v == null) return "";
    let y, m, d, hoy = new Date();
    if (typeof v === "number" || /^\d{4,5}(\.\d+)?$/.test(String(v).trim())) {
      let n = Math.floor(+v);
      if (n < 7000 || n > 80000) return null;
      let f = new Date(Date.UTC(1899, 11, 30) + n * 864e5);
      y = f.getUTCFullYear();
      m = f.getUTCMonth() + 1;
      d = f.getUTCDate();
    } else {
      let s = String(v).trim(),
        a = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(s),
        b = /^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{2}|\d{4})$/.exec(s);
      if (a) {
        y = +a[1];
        m = +a[2];
        d = +a[3];
      } else if (b) {
        d = +b[1];
        m = +b[2];
        y = +b[3];
        if (b[3].length === 2) y += y <= hoy.getFullYear() % 100 ? 2000 : 1900;
      } else return null;
    }
    let f = new Date(Date.UTC(y, m - 1, d));
    if (f.getUTCFullYear() !== y || f.getUTCMonth() !== m - 1 || f.getUTCDate() !== d) return null;
    if (y < 1940 || f > hoy) return null;
    return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  }
  /* Filas leídas → jugadores con su estado: ok, aviso, ya (ya está), err, cap (no cabe en el plan gratuito) */
  function impAnaliza(rows) {
    rows = rows.filter((r) => r && r.some((v) => String(v).trim() !== ""));
    if (!rows.length) return { L: [], cab: false };
    let c = impCols(rows[0]),
      cab = c.nom !== undefined || Object.keys(c).length >= 2;
    if (cab) rows = rows.slice(1);
    else c = { nom: 0, dor: 1, pos: 2, fec: 3, pie: 4 };
    if (c.nom === undefined) c.nom = [0, 1, 2, 3, 4, 5].find((i) => !Object.values(c).includes(i));
    let mod = state.mode,
      ya = new Set(roster().map((p) => impN(p.nombre))),
      dorsUsados = {},
      vistos = new Set(),
      libres = esPro() ? Infinity : Math.max(0, MODES[mod].maxP - roster().length),
      L = [];
    roster().forEach((p) => {
      if (dorsal(p) !== "") dorsUsados[dorsal(p)] = p.nombre;
    });
    rows.slice(0, IMP_MAX).forEach((r, i) => {
      let g = (k) => (c[k] === undefined ? "" : r[c[k]] == null ? "" : r[c[k]]),
        nom = [g("nom"), g("ape")]
          .map((x) => String(x).replace(/\s+/g, " ").trim())
          .filter(Boolean)
          .join(" ")
          .slice(0, 90),
        av = [],
        o = { fila: i + (cab ? 2 : 1), nombre: nom, dorsal: null, posicion: null, posicion2: null, pie: null, fecha_nacimiento: null },
        dv = String(g("dor")).trim().replace(/^#/, "");
      if (dv) {
        let n = Number(dv.replace(",", "."));
        if (Number.isInteger(n) && n >= 0 && n <= 99) o.dorsal = n;
        else av.push(`dorsal «${dv}» no válido (0 a 99): sin dorsal`);
      }
      [
        ["pos", "posicion", "posición"],
        ["pos2", "posicion2", "otra posición"],
      ].forEach(([k, f, txt]) => {
        let v = g(k),
          p = impPos(v, mod);
        if (p) o[f] = p;
        else if (p === null) av.push(`${txt} «${String(v).trim()}» no reconocida: sin indicar`);
      });
      if (o.posicion2 === o.posicion) o.posicion2 = null;
      let pie = impPie(g("pie"));
      if (pie) o.pie = pie;
      else if (pie === null) av.push(`pie «${String(g("pie")).trim()}» no reconocido`);
      let fv = g("fec"),
        f = impFecha(fv);
      if (f) o.fecha_nacimiento = f;
      else if (f === null) av.push(`fecha «${String(fv).trim()}» no válida: sin fecha`);
      let k = impN(nom);
      if (!nom) {
        o.est = "err";
        o.msg = "Falta el nombre";
      } else if (ya.has(k)) {
        o.est = "ya";
        o.msg = "Ya está en tu plantilla";
      } else if (vistos.has(k)) {
        o.est = "ya";
        o.msg = "Repetido en el archivo";
      } else {
        vistos.add(k);
        if (o.dorsal !== null) {
          if (dorsUsados[o.dorsal] !== undefined) av.push(`dorsal ${o.dorsal} repetido (${dorsUsados[o.dorsal]})`);
          else dorsUsados[o.dorsal] = nom;
        }
        if (libres <= 0) {
          o.est = "cap";
          o.msg = "No cabe en el plan gratuito";
        } else {
          libres--;
          o.est = av.length ? "aviso" : "ok";
          o.msg = av.length ? av.join(" · ") : "Listo";
        }
      }
      if (o.est === "ya" || o.est === "err") o.msg += av.length ? " · " + av.join(" · ") : "";
      L.push(o);
    });
    return { L, cab, mas: rows.length > IMP_MAX };
  }
  let impDatos = null;
  function impLibresTxt() {
    if (esPro()) return "Con el plan Pro puedes importar <b>todos los jugadores que quieras</b>.";
    let m = MODES[state.mode].maxP,
      q = Math.max(0, m - roster().length);
    return `Plan gratuito: hasta <b>${m} jugadores</b> en ${esc(MN().toLowerCase())}; ${q === 1 ? "te queda <b>1</b>" : "te quedan <b>" + q + "</b>"}. Con el plan Pro, sin límite.`;
  }
  function impInicioHtml() {
    return `<p>Pasa tu plantilla de una vez desde una hoja de cálculo (Excel, Google Sheets o Numbers) a <b>${esc(teamName())}</b> · ${esc(MN())}.</p><ol class="imp-pasos"><li>Descarga la <b>plantilla de Excel</b> y rellénala: una fila por jugador con <b>Nombre</b>, <b>Dorsal</b>, <b>Posición</b>, <b>Fecha de nacimiento</b> y <b>Pie</b>. Solo el nombre es obligatorio.</li><li>Elige el archivo (.xlsx o .csv) o pega las celdas copiadas.</li><li>Revisa la <b>vista previa</b> y pulsa «Importar».</li></ol><div class="stack"><button type="button" class="secondary" data-imp="plantilla">${ic("download", 18)}Descargar la plantilla de Excel</button><label class="primary imp-file">📂 Elegir archivo (Excel o CSV)<input type="file" data-imp-file accept=".xlsx,.csv,.txt,.tsv,text/csv,text/plain,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"></label></div><details class="imp-pega"><summary>¿Lo tienes copiado? Pégalo aquí</summary><textarea data-imp-txt rows="5" placeholder="Copia las celdas en Excel o Google Sheets (con la fila de títulos si la tienes) y pégalas aquí"></textarea><button type="button" class="secondary small" data-imp="pegar">Ver vista previa</button></details><p class="hint">Si tienes otro archivo, vale igual: se reconocen las columnas por su título (por ejemplo «Jugador», «Apellidos», «Número», «Demarcación», «F. nacimiento») y la posición escrita normal («portero», «central», «delantero», «pívot»…). Un Excel antiguo (.xls) guárdalo antes como .xlsx o CSV.</p><p class="muted">${impLibresTxt()}</p>`;
  }
  function impVistaHtml() {
    let { L, cab, mas } = impDatos,
      cu = (e) => L.filter((x) => x.est === e).length,
      va = L.filter((x) => x.est === "ok" || x.est === "aviso"),
      EST = { ok: "✅", aviso: "⚠️", ya: "↩︎", err: "❌", cap: "🔒" },
      fch = (f) => (f ? f.slice(8, 10) + "/" + f.slice(5, 7) + "/" + f.slice(0, 4) : "");
    if (!L.length) return `<p>No he encontrado jugadores en el archivo. Comprueba que el nombre está en la primera columna o que la columna se llama «Nombre».</p><div class="stack"><button type="button" class="secondary" data-imp="ini">Elegir otro archivo</button></div>`;
    let res = [
      [cu("ok") + cu("aviso"), va.length === 1 ? "se importa" : "se importan", "ok"],
      [cu("aviso"), "con avisos", "aviso"],
      [cu("ya"), "ya están o repetidos", "ya"],
      [cu("err"), "con errores", "err"],
      [cu("cap"), "no caben en el plan gratuito", "cap"],
    ]
      .filter((x, i) => i === 0 || x[0])
      .map((x) => `<span class="imp-chip imp-${x[2]}"><b>${x[0]}</b> ${x[1]}</span>`)
      .join("");
    return `<p class="muted">${cab ? "He reconocido las columnas por su título." : "Sin fila de títulos: se lee en orden Nombre, Dorsal, Posición, Fecha de nacimiento y Pie."}${mas ? ` Solo se leen las ${IMP_MAX} primeras filas.` : ""}</p><div class="imp-res">${res}</div><div class="imp-tabla" role="table" aria-label="Vista previa de los jugadores"><div class="imp-f imp-h" role="row"><span>Fila</span><span>Jugador</span><span>Estado</span></div>${L.map(
      (x) =>
        `<div class="imp-f imp-${x.est}" role="row" data-imp-est="${x.est}"><span class="imp-n">${x.fila}</span><span><b>${x.dorsal !== null ? `<span class="dor">${x.dorsal}</span>` : ""}${esc(x.nombre || "(sin nombre)")}</b><small>${[x.posicion ? posNom(state.mode, x.posicion) : "", x.posicion2 ? "también " + posNom(state.mode, x.posicion2).toLowerCase() : "", x.pie ? pieNom(x.pie) : "", x.fecha_nacimiento ? "nació el " + fch(x.fecha_nacimiento) : ""].filter(Boolean).map(esc).join(" · ")}</small></span><span class="imp-m">${EST[x.est]} ${esc(x.msg)}</span></div>`,
    ).join("")}</div>${cu("cap") ? `<p class="lim-q">En el plan gratuito caben ${MODES[state.mode].maxP} jugadores en ${esc(MN().toLowerCase())}: ${cu("cap") === 1 ? "1 jugador se queda" : cu("cap") + " jugadores se quedan"} fuera. Con el <b>plan Pro</b> importas a todos.</p>${precioProHtml()}` : ""}<div class="stack">${va.length ? `<button type="button" class="primary" data-imp="ok">Importar ${va.length} ${va.length === 1 ? "jugador" : "jugadores"}</button>` : ""}${cu("cap") ? proBtn() + codBtn() : ""}<button type="button" class="secondary" data-imp="ini">Elegir otro archivo</button></div>`;
  }
  function impAbre() {
    if (viendo) return;
    impDatos = null;
    ciOpen("Importar jugadores", impInicioHtml());
    $("infoBody").scrollTop = 0;
  }
  function impMuestra(rows) {
    impDatos = impAnaliza(rows);
    ciOpen("Vista previa", impVistaHtml());
    $("infoBody").scrollTop = 0;
  }
  async function impLeeArchivo(file) {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) return note("El archivo es demasiado grande (más de 5 MB).");
    let u8 = new Uint8Array(await file.arrayBuffer()),
      nm = (file.name || "").toLowerCase();
    if (u8[0] === 0xd0 && u8[1] === 0xcf) return note("Es un Excel antiguo (.xls). Ábrelo y guárdalo como .xlsx o como CSV, y vuelve a elegirlo.");
    if (/\.numbers$/.test(nm)) return note("Es un archivo de Numbers. En Numbers: Compartir › Exportar › Excel (o CSV), y elige ese archivo.");
    let rows;
    if (u8[0] === 0x50 && u8[1] === 0x4b) {
      try {
        rows = leeXlsx(u8);
      } catch (e) {
        return note("No he podido leer ese Excel. Prueba a guardarlo otra vez como .xlsx o como CSV.");
      }
    } else {
      let txt;
      try {
        txt = new TextDecoder("utf-8", { fatal: true }).decode(u8);
      } catch (e) {
        txt = new TextDecoder("windows-1252").decode(u8);
      }
      if (/[\x00-\x08]/.test(txt.slice(0, 2000))) return note("Ese archivo no es un Excel (.xlsx) ni un CSV.");
      rows = leeCsv(txt);
    }
    impMuestra(rows);
  }
  function impPlantilla() {
    let fs = state.mode === "fs",
      ej = fs ? "Portero, Cierre, Ala derecho, Ala izquierdo, Pívot, Universal" : "Portero, Lateral derecho, Lateral izquierdo, Central, Carrilero, Mediocentro defensivo, Mediocentro, Mediapunta, Extremo derecho, Extremo izquierdo, Delantero centro",
      hojas = [
        { n: "Jugadores", nf: true, w: [30, 9, 22, 20, 14], rows: [["Nombre", "Dorsal", "Posición", "Fecha de nacimiento", "Pie"]] },
        {
          n: "Cómo rellenarla",
          nf: true,
          w: [24, 90],
          rows: [
            ["Columna", "Qué poner"],
            ["Nombre", "Nombre y apellidos del jugador. Obligatorio. Una fila por jugador, empezando en la fila 2 de la hoja «Jugadores»."],
            ["Dorsal", "Número de la camiseta, de 0 a 99. Opcional."],
            ["Posición", "Opcional. Una de estas (" + MN() + "): " + ej + "."],
            ["Fecha de nacimiento", "Opcional. Por ejemplo 15/03/2014."],
            ["Pie", "Opcional. Diestro, Zurdo o Ambidiestro."],
            ["Ejemplo", fs ? "Hugo García · 7 · Pívot · 15/03/2014 · Zurdo" : "Hugo García · 7 · Delantero centro · 15/03/2014 · Zurdo"],
            ["Después", "Guarda el archivo y en la app: Plantilla › Importar desde Excel › Elegir archivo."],
          ],
        },
      ];
    return bajaArchivo(xlsxBlob(hojas), `plantilla-jugadores-${MFN(state.mode)}.xlsx`, "Plantilla de jugadores");
  }
  async function impGuarda() {
    if (!impDatos || viendo) return;
    let va = impDatos.L.filter((x) => x.est === "ok" || x.est === "aviso");
    if (!va.length) return;
    if (!esPro() && va.length > MODES[state.mode].maxP - roster().length) va = va.slice(0, Math.max(0, MODES[state.mode].maxP - roster().length));
    if (!va.length) return showInfo("pro");
    let uid = (await db.auth.getUser()).data.user.id,
      eq = curTeam(),
      filas = va.map((x) => {
        let r = { id: crypto.randomUUID(), owner_id: uid, modalidad: state.mode, nombre: x.nombre, foto: "", dorsal: x.dorsal };
        if (eq) r.equipo_id = eq;
        if (x.posicion || x.posicion2 || x.pie) Object.assign(r, { posicion: x.posicion, posicion2: x.posicion2, pie: x.pie });
        if (x.fecha_nacimiento) r.fecha_nacimiento = x.fecha_nacimiento;
        return r;
      }),
      sin = [],
      hechos = 0,
      b = $("infoBody").querySelector('[data-imp="ok"]');
    if (b) {
      b.disabled = true;
      b.textContent = "Importando…";
    }
    try {
      for (let i = 0; i < filas.length; i += 50) {
        let lote = filas.slice(i, i + 50),
          { error } = await db.from("futbol_personal_jugadores").insert(lote);
        /* Si a la base de datos le falta alguna columna, se guarda el resto y se avisa */
        for (let k = 0; error && k < 3; k++) {
          let m = error.message || "",
            q = /fecha_nacimiento/i.test(m) ? ["fecha_nacimiento"] : /posicion|pie\b/i.test(m) ? ["posicion", "posicion2", "pie"] : /dorsal/i.test(m) ? ["dorsal"] : null;
          if (!q) break;
          q.forEach((c) => filas.forEach((r) => delete r[c]));
          sin.push(q[0]);
          ({ error } = await db.from("futbol_personal_jugadores").insert(lote));
        }
        if (error) throw error;
        hechos += lote.length;
      }
    } catch (x) {
      if (hechos) await load();
      if (/LIMITE_PLAN/.test((x && x.message) || "")) {
        $("info").classList.add("hidden");
        note(hechos ? `Se han importado ${hechos} jugadores; el resto no cabe en el plan gratuito.` : "No caben más jugadores en el plan gratuito.");
        return showInfo("pro");
      }
      if (b) {
        b.disabled = false;
        b.textContent = "Importar otra vez";
      }
      return note((hechos ? `Se han importado ${hechos} jugadores, pero el resto falló: ` : "No se pudo importar: ") + ((x && x.message) || x));
    }
    impDatos = null;
    $("info").classList.add("hidden");
    state.tab = "plantilla";
    await load();
    let falta = sin.length ? " Aviso: " + sin.map((c) => ({ fecha_nacimiento: "la fecha de nacimiento", posicion: "la posición y el pie", dorsal: "el dorsal" })[c]).join(" y ") + " aún no se puede guardar: falta activarlo en el servidor." : "";
    note(`${hechos === 1 ? "1 jugador importado" : hechos + " jugadores importados"} a ${MN()}.${falta}`, !sin.length);
  }
  document.addEventListener("click", (e) => {
    let a = e.target.closest && e.target.closest("[data-imp]");
    if (!a) return;
    let k = a.dataset.imp;
    if (k === "abrir" || k === "ini") return impAbre();
    if (k === "plantilla") return impPlantilla().catch((x) => note("No se pudo crear la plantilla: " + (x.message || x)));
    if (k === "pegar") {
      let t = $("infoBody").querySelector("[data-imp-txt]");
      if (!t || !t.value.trim()) return note("Pega primero las celdas copiadas.");
      return impMuestra(leeCsv(t.value));
    }
    if (k === "ok") return impGuarda();
  });
  document.addEventListener("change", (e) => {
    if (e.target && e.target.matches && e.target.matches("[data-imp-file]"))
      impLeeArchivo(e.target.files && e.target.files[0]).catch((x) => note("No se pudo leer el archivo: " + (x.message || x)));
  });
  /* Edad a partir de "AAAA-MM-DD" */
  function edadDe(f) {
    let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(f || "");
    if (!m) return null;
    let h = new Date(),
      e = h.getFullYear() - +m[1];
    if (h.getMonth() + 1 < +m[2] || (h.getMonth() + 1 === +m[2] && h.getDate() < +m[3])) e--;
    return e >= 0 && e < 100 ? e : null;
  }
  /* ===== Control de entrenamientos (opcional: se activa en Mi cuenta) =====
     Un calendario por equipo; en cada entrenamiento se marca quién vino, quién faltó
     y quién tuvo falta justificada. Asistencia: {id del jugador: "si" | "tarde" | "no" | "jus"}. «tarde» (v11.1) cuenta como que vino. */
  const MESES = [
      "enero",
      "febrero",
      "marzo",
      "abril",
      "mayo",
      "junio",
      "julio",
      "agosto",
      "septiembre",
      "octubre",
      "noviembre",
      "diciembre",
    ],
    ymd = (d) =>
      d.getFullYear() +
      "-" +
      String(d.getMonth() + 1).padStart(2, "0") +
      "-" +
      String(d.getDate()).padStart(2, "0"),
    trKey = () => "mf_entrenos:" + (curUser || ""),
    trainings = () =>
      state.trainings
        .filter(inTeam)
        .sort((a, b) =>
          (a.fecha + (a.hora || "")).localeCompare(b.fecha + (b.hora || "")),
        ),
    trCount = (t) => {
      let r = { si: 0, tarde: 0, no: 0, jus: 0 },
        ids = new Set(roster().map((p) => p.id));
      Object.entries(t.asistencia || {}).forEach(([id, v]) => {
        if (ids.has(id) && r[v] !== undefined) r[v]++;
      });
      return r;
    },
    pct = (r) => {
      let v = r.si + (r.tarde || 0),
        n = v + r.no + r.jus;
      return n ? Math.round((v * 100) / n) : null;
    };
  const RELOJ =
    '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
  let trQ = Promise.resolve();
  function entrenosOn() {
    if (viendo) return state.trainings.length > 0;
    try {
      let v = localStorage.getItem(trKey());
      if (v !== null) return v === "1";
    } catch (e) {}
    return state.trainings.length > 0;
  }
  function setEntrenos(on) {
    try {
      localStorage.setItem(trKey(), on ? "1" : "0");
    } catch (e) {}
  }
  function trDayLabel(f) {
    let d = new Date(f + "T12:00:00");
    return `${["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"][d.getDay()]} ${d.getDate()} de ${MESES[d.getMonth()]}`;
  }
  function trCalendar() {
    let [y, m] = state.trMonth.split("-").map(Number),
      first = new Date(y, m - 1, 1),
      days = new Date(y, m, 0).getDate(),
      skip = (first.getDay() + 6) % 7,
      hoy = ymd(new Date()),
      byDay = {};
    trainings().forEach((t) => (byDay[t.fecha] = byDay[t.fecha] || []).push(t));
    let cells = "";
    for (let i = 0; i < skip; i++) cells += "<span></span>";
    for (let d = 1; d <= days; d++) {
      let f = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`,
        L = byDay[f] || [],
        r = L.reduce(
          (a, t) => {
            let c = trCount(t);
            a.si += c.si;
            a.tarde += c.tarde;
            a.no += c.no;
            a.jus += c.jus;
            return a;
          },
          { si: 0, tarde: 0, no: 0, jus: 0 },
        ),
        p = pct(r),
        k = !L.length ? "" : p === null ? "p" : p >= 80 ? "w" : p >= 50 ? "d" : "l";
      cells += `<button type="button" data-tr="day" data-f="${f}" class="${k ? "has " + k : ""}${f === hoy ? " hoy" : ""}${f === state.trDay ? " on" : ""}" aria-pressed="${f === state.trDay}" aria-label="${esc(trDayLabel(f))}${L.length ? ", entrenamiento" + (p === null ? " sin marcar" : ", asistencia " + p + "%") : ""}">${d}${L.length ? "<i></i>" : ""}</button>`;
    }
    return `<div class="cal"><div class="cal-h"><button type="button" class="ib" data-tr="prev" aria-label="Mes anterior">${ic("back", 18)}</button><b>${MESES[m - 1]} ${y}</b><button type="button" class="ib flip" data-tr="next" aria-label="Mes siguiente">${ic("back", 18)}</button></div><div class="cal-w" aria-hidden="true">${["L", "M", "X", "J", "V", "S", "D"].map((x) => `<span>${x}</span>`).join("")}</div><div class="cal-g">${cells}</div><div class="cal-ley"><span><i class="w"></i>80% o más</span><span><i class="d"></i>50-79%</span><span><i class="l"></i>menos del 50%</span><span><i class="p"></i>sin marcar</span></div></div>`;
  }
  function trSession(t) {
    let c = trCount(t),
      r = roster(),
      a = t.asistencia || {},
      B = [
        ["si", "Vino", "check"],
        ["tarde", "Llegó tarde", "reloj"],
        ["no", "Faltó", "x"],
        ["jus", "Justificada", ""],
      ];
    return `<div class="trs" data-tid="${t.id}"><div class="formgrid"><label>Hora<input type="time" data-trf="hora" data-id="${t.id}" value="${esc(t.hora || "")}"></label><label>Qué vamos a trabajar<input data-trf="nota" data-id="${t.id}" maxlength="300" placeholder="Ej.: juego de 4, defensa con cambio, activación" value="${esc(t.nota || "")}" autocomplete="off"></label></div>${ubEntreno(t)}${ciBloque(t)}${ejBloque(t)}${viendo ? "" : `<div class="btools tr-env"><button type="button" class="primary small" data-tr="enviar" data-id="${t.id}">${ic("share", 18)}Enviar el entreno a los jugadores</button></div>`}${cxMDHtml(t)}${cgTrBloque(t)}${espResumen("entreno", t.id)}<p class="muted trsum"><b class="w">${c.si + c.tarde}</b> vinieron${c.tarde ? ` (<b class="t">${c.tarde}</b> tarde)` : ""} · <b class="l">${c.no}</b> faltaron · <b class="d">${c.jus}</b> justificadas${r.length - c.si - c.tarde - c.no - c.jus > 0 ? ` · ${r.length - c.si - c.tarde - c.no - c.jus} sin marcar` : ""}</p>${
      r.length
        ? `<div class="btools"><button type="button" class="secondary small" data-tr="all" data-id="${t.id}">${ic("check", 18)}Todos vinieron</button><button type="button" class="secondary small" data-action="add-player">${ic("plus", 18)}Añadir jugador</button></div>${r
            .map(
              (p) =>
                `<div class="row trow">${avatar(p)}<div class="info"><strong>${esc(p.nombre)}</strong>${espTag("entreno", t.id, p.id)}</div><div class="asis" role="group" aria-label="Asistencia de ${esc(p.nombre)}">${B.map(
                  (b) =>
                    `<button type="button" class="${b[0]}${a[p.id] === b[0] ? " on" : ""}" data-tr="mark" data-id="${t.id}" data-pid="${p.id}" data-v="${b[0]}" aria-pressed="${a[p.id] === b[0]}" aria-label="${b[1]}" title="${b[1]}">${b[2] === "reloj" ? RELOJ : b[2] ? ic(b[2], 18) : "J"}</button>`,
                ).join("")}</div></div>`,
            )
            .join("")}`
        : empty(
            "users",
            "Todavía no hay jugadores.",
            "Añade a tus jugadores con su nombre para pasar lista.",
          ) +
          `<div class="stack"><button type="button" class="primary" data-action="add-player">${ic("plus")}Añadir jugador</button></div>`
    }<div class="btools trdel"><button type="button" class="danger small" data-tr="del" data-id="${t.id}">${ic("trash", 18)}Borrar este entrenamiento</button></div></div>`;
  }
  function trPlayers() {
    let T = trainings(),
      r = roster()
        .map((p) => {
          let x = { si: 0, tarde: 0, no: 0, jus: 0 };
          T.forEach((t) => {
            let v = (t.asistencia || {})[p.id];
            if (x[v] !== undefined) x[v]++;
          });
          return { p, x, pc: pct(x) };
        })
        .sort(
          (a, b) =>
            (b.pc ?? -1) - (a.pc ?? -1) ||
            b.x.si + b.x.tarde - (a.x.si + a.x.tarde) ||
            a.p.nombre.localeCompare(b.p.nombre, "es"),
        );
    return `<section class="panel"><h2 class="h2s">Asistencia por jugador</h2><p class="muted">${T.length} ${T.length === 1 ? "entrenamiento" : "entrenamientos"} · ${esc(teamName())}</p><div style="height:6px"></div>${
      r.length
        ? r
            .map(
              (o) =>
                `<div class="row">${avatar(o.p)}<div class="info"><strong>${esc(o.p.nombre)}</strong><small>${o.x.si + o.x.tarde} vino${o.x.tarde ? ` (${o.x.tarde} tarde)` : ""} · ${o.x.no} faltó · ${o.x.jus} justificada${o.x.jus === 1 ? "" : "s"}</small><div class="trbar" aria-hidden="true"><i style="width:${o.pc || 0}%"></i></div></div><div class="big"><b>${o.pc === null ? "–" : o.pc + "%"}</b><small>asistencia</small></div></div>`,
            )
            .join("")
        : empty("chart", "Aún no hay datos.", "Añade jugadores y pasa lista en tus entrenamientos.")
    }</section>`;
  }
  function entrenosView() {
    if (!state.trMonth) {
      let d = new Date();
      state.trMonth = ymd(d).slice(0, 7);
      state.trDay = ymd(d);
    }
    let T = trainings(),
      tot = T.reduce(
        (a, t) => {
          let c = trCount(t);
          a.si += c.si;
          a.tarde += c.tarde;
          a.no += c.no;
          a.jus += c.jus;
          return a;
        },
        { si: 0, tarde: 0, no: 0, jus: 0 },
      ),
      tp = pct(tot),
      dayT = T.filter((t) => t.fecha === state.trDay);
    if (!state.trOk)
      return `<section class="panel"><div class="kicker">Entrenamientos</div><h2>${MN()}</h2><p class="muted">El control de entrenamientos aún no está activado en el servidor (falta ejecutar supabase-entrenamientos.sql en Supabase).</p></section>`;
    return `<section class="panel"><div class="bar"><div><div class="kicker">Entrenamientos</div><h2>${MN()}</h2><p class="muted">${plan === "pro" ? "" : state.trainings.filter((t) => t.modalidad === state.mode).length + " / " + MODES[state.mode].maxE + " · "}${T.length} ${T.length === 1 ? "entrenamiento" : "entrenamientos"}${tp === null ? "" : " · " + tp + "% de asistencia"}</p></div><button class="primary" data-tr="new">${ic("plus")}Entreno</button></div>${trCalendar()}</section><section class="panel"><div class="bar"><div><div class="kicker">${esc(trDayLabel(state.trDay))}</div><h2 class="h2s">${dayT.length ? (dayT.length > 1 ? dayT.length + " entrenamientos" : "Pasar lista") : "Sin entrenamiento"}</h2></div>${dayT.length ? `<button type="button" class="secondary small" data-tr="new">${ic("plus", 18)}Otro</button>` : ""}</div>${viendo ? "" : `<div class="btools"><button type="button" class="secondary small" data-tr="rec">${ic("live", 18)}Grabar el entreno</button><button type="button" class="secondary small" data-tr="emite">📡 Emitir en directo</button><button type="button" class="secondary small" data-tr="ext">📺 Cámara externa</button></div>`}${
      dayT.length
        ? dayT.map(trSession).join("")
        : `<p class="muted">Este día no hay entrenamiento.</p><div class="stack"><button type="button" class="primary" data-tr="new">${ic("plus")}Crear entrenamiento este día</button></div>`
    }</section>${ciPanel()}${cgPanel()}${faPanel()}${trPlayers()}`;
  }
  /* Mensaje del entreno para el grupo de los jugadores (v11.3): qué se trabaja y cada ejercicio
     explicado, para que lleguen sabiéndolo y se pierda menos tiempo en explicaciones. */
  const trMin = (s) => (s >= 60 ? Math.round(s / 60) + " min" : s + " s");
  function trTexto(t) {
    let L = [`🏃 *ENTRENAMIENTO* · ${teamName()}`, `📅 ${trDayLabel(t.fecha).replace(/^./, (x) => x.toUpperCase())}${t.hora ? " · " + t.hora : ""}`];
    {
      let u = ubDeTr(t);
      if (u) L.push(...ubLineas(u.n, u));
    }
    if (t.nota) L.push("", `🎯 *Vamos a trabajar:* ${t.nota}`);
    let E = ejDe(t.ejercicios),
      c = state.ciOk ? ciDe(t.circuito) : null;
    if (E.length) {
      L.push("", "📋 *Ejercicios:*");
      E.forEach((s, i) => {
        L.push(`${i + 1}. ${s.n} (${trMin(s.t)}${s.f ? " · " + FASE[s.f][1] : ""})`);
        if (s.d) L.push(`   ${s.d}`);
      });
    }
    if (c) {
      L.push("", `💪 *Circuito: ${c.nombre}* (${c.series} ${c.series === 1 ? "serie" : "series"}, unos ${Math.max(1, Math.round(ciTotal(c) / 60))} min)`);
      c.est.forEach((s, i) => L.push(`${i + 1}. ${s.n}`));
    }
    L.push("", "Venid con esto leído y así aprovechamos más el entreno 💪");
    return L.join("\n");
  }
  async function trEnviar(t) {
    if (!t.nota && !ejDe(t.ejercicios).length && !(state.ciOk && ciDe(t.circuito)))
      return note("Escribe primero qué vais a trabajar o añade algún ejercicio.");
    let txt = trTexto(t),
      wa = "https://wa.me/?text=" + encodeURIComponent(txt);
    ciOpen(
      "Enviar el entreno",
      `<p class="muted">Este es el mensaje para el grupo de tus jugadores. Así llegan sabiendo qué se va a trabajar.</p>${envQuedan("tr")}<pre class="cv-txt">${esc(txt)}</pre><div class="stack"><a class="primary" data-trx="wa" href="${wa}" target="_blank" rel="noopener">${ic("share", 20)}Enviar por WhatsApp</a>${navigator.share ? '<button type="button" class="secondary" data-trx="share">Compartir…</button>' : ""}<button type="button" class="secondary" data-trx="copiar">Copiar el mensaje</button></div>`,
    );
    $("infoBody").scrollTop = 0;
    trTxt = txt;
    trEnvId = t.id;
  }
  let trTxt = "",
    trEnvId = "";
  $("info").addEventListener("click", async (e) => {
    let b = e.target.closest("[data-trx]");
    if (!b) return;
    if (!envPuede("tr", trEnvId)) return e.preventDefault();
    if (b.dataset.trx === "wa") return;
    if (b.dataset.trx === "share") {
      try {
        await navigator.share({ text: trTxt });
      } catch (x) {}
    } else copiaTexto(trTxt, "Mensaje copiado. Pégalo en el grupo de tus jugadores.");
  });
  async function copiaTexto(txt, ok) {
    try {
      await navigator.clipboard.writeText(txt);
      return note(ok, true);
    } catch (e) {}
    let ta = document.createElement("textarea");
    ta.value = txt;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    let bien = false;
    try {
      bien = document.execCommand("copy");
    } catch (e) {}
    ta.remove();
    note(bien ? ok : "No se pudo copiar: mantén el dedo sobre el mensaje para copiarlo.", bien);
  }
  function trSave(t, patch) {
    if (viendo) return note(SOLO_VER), render();
    Object.assign(t, patch);
    trQ = trQ.then(async () => {
      let r = await db.from("entrenamientos").update(patch).eq("id", t.id);
      if (r.error) note(r.error.message);
    });
    return trQ;
  }
  async function trAct(b) {
    let k = b.dataset.tr,
      t = state.trainings.find((x) => x.id === b.dataset.id);
    if (k === "enviar") return t && trEnviar(t);
    if (k === "prev" || k === "next") {
      let [y, m] = state.trMonth.split("-").map(Number),
        d = new Date(y, m - 1 + (k === "next" ? 1 : -1), 1);
      state.trMonth = ymd(d).slice(0, 7);
      return render();
    }
    if (k === "day") {
      state.trDay = b.dataset.f;
      return render();
    }
    /* Grabar el entreno: misma cámara que el Directo, el vídeo se queda en el móvil (gratis) */
    if (k === "rec") return camAbre(null, false, { fecha: state.trDay || ymd(new Date()), equipo: teamName() });
    /* v11.52: emitir el entreno en directo (misma cámara; el enlace es como el del directo del partido) */
    /* v11.55: vídeo de una cámara externa (YouTube…) en el enlace del entreno de hoy */
    if (k === "ext") return trExtAbre();
    if (k === "emite") return camAbre(null, false, { fecha: state.trDay || ymd(new Date()), equipo: teamName(), live: true });
    if (k === "new") {
      if (
        plan !== "pro" &&
        state.trainings.filter((x) => x.modalidad === state.mode).length >= MODES[state.mode].maxE
      )
        return showInfo("proentreno");
      let row = {
        id: crypto.randomUUID(),
        owner_id: curUser,
        modalidad: state.mode,
        fecha: state.trDay,
        asistencia: {},
      };
      if (curTeam()) row.equipo_id = curTeam();
      b.disabled = true;
      let r = await db.from("entrenamientos").insert(row);
      b.disabled = false;
      if (r.error) return note(r.error.message);
      state.trainings.push(row);
      render();
      return note("Entrenamiento creado. Marca quién ha venido.", true);
    }
    if (!t) return;
    if (k === "mark") {
      let a = { ...t.asistencia },
        v = b.dataset.v;
      if (a[b.dataset.pid] === v) delete a[b.dataset.pid];
      else a[b.dataset.pid] = v;
      trSave(t, { asistencia: a });
      return render();
    }
    if (k === "all") {
      let a = { ...t.asistencia };
      roster().forEach((p) => (a[p.id] = "si"));
      trSave(t, { asistencia: a });
      return render();
    }
    if (k === "del") {
      if (!confirm(`¿Borrar el entrenamiento del ${trDayLabel(t.fecha)}?`)) return;
      let r = await db.from("entrenamientos").delete().eq("id", t.id);
      if (r.error) return note(r.error.message);
      state.trainings = state.trainings.filter((x) => x.id !== t.id);
      render();
      note("Entrenamiento borrado.", true);
    }
  }
  $("view").addEventListener("click", (e) => {
    let b = e.target.closest("[data-tr]");
    if (b) trAct(b).catch((x) => note(x.message || String(x)));
  });
  $("view").addEventListener("change", (e) => {
    let f = e.target.dataset.trf,
      t = f && state.trainings.find((x) => x.id === e.target.dataset.id);
    if (!t) return;
    let v = e.target.value.trim().slice(0, 300) || null;
    if ((t[f] || null) === v) return;
    trSave(t, { [f]: v });
  });
  /* ===== Circuitos de fuerza, coordinación y velocidad (v10.4) =====
     Biblioteca de ejercicios con dibujo, circuitos dentro de cada entreno (columna entrenamientos.circuito)
     y «Mis circuitos» guardados (tabla circuitos). Gratis: CI_MAX circuitos guardados; Pro: sin límite.
     El mismo número está en limite_circuitos() de supabase-circuitos.sql. */
  const CI_MAX = 3;
  const CI_PIC = {
    sentadilla:
      '<circle cx="34" cy="13" r="4.5"/><path d="M33 18 29 32h13l-2 15M31 23h15M16 50h34"/>',
    zancada: '<circle cx="31" cy="11" r="4.5"/><path d="M31 16v16l9 7v11M31 32l-8 11-9 5M31 21l-7 8M31 21l7 7M8 51h46"/>',
    flexion: '<circle cx="14" cy="30" r="4.5"/><path d="m19 33 35 12M23 35v12M8 48h50"/>',
    plancha: '<circle cx="12" cy="31" r="4.5"/><path d="m17 34 37 10M19 36v10h8M8 47h50"/>',
    lateral: '<circle cx="14" cy="20" r="4.5"/><path d="m17 25 36 21M19 26v20M24 29l2-14M8 47h50"/>',
    puente: '<circle cx="9" cy="43" r="4.5"/><path d="m14 45 18-13 10-1 4 15M14 46h12M6 48h50"/>',
    nordico: '<circle cx="44" cy="17" r="4.5"/><path d="M41 22 25 46H10M36 29l12 6M6 48h50"/>',
    salto: '<circle cx="30" cy="11" r="4.5"/><path d="M30 16v14l-6 10M30 30l7 10M30 20l-8-9M30 20l8-9M50 46V22m-5 6 5-6 5 6M14 54h34"/>',
    equilibrio: '<circle cx="32" cy="11" r="4.5"/><path d="M32 16v16v18M32 32l8 6-4 6M32 22H19M32 22h13M20 51h24"/>',
    sprint: '<circle cx="37" cy="11" r="4.5"/><path d="m35 16-7 16 10 8-2 10M28 32l-8 10-8-2M33 21l9 6M33 21l-9 2M4 18h10M3 26h10"/>',
    escalera:
      '<path d="M22 4v56M42 4v56M22 12h20M22 24h20M22 36h20M22 48h20"/><circle cx="28" cy="18" r="2.5" fill="currentColor"/><circle cx="36" cy="30" r="2.5" fill="currentColor"/><circle cx="28" cy="42" r="2.5" fill="currentColor"/><circle cx="36" cy="54" r="2.5" fill="currentColor"/>',
    conos:
      '<path d="M16 6l-4 8h8zM48 20l-4 8h8zM16 34l-4 8h8zM48 48l-4 8h8z"/><path d="M24 12 42 24 22 38l20 12" stroke-dasharray="3 4"/>',
    vallas: '<path d="M6 50V40h12v10M26 50V40h12v10M46 50V40h12v10M4 51h56"/><path d="M8 34q8-14 16 0q8-14 16 0q8-14 16 0" stroke-dasharray="3 4"/>',
    aros: '<circle cx="18" cy="14" r="7"/><circle cx="44" cy="26" r="7"/><circle cx="18" cy="38" r="7"/><circle cx="44" cy="50" r="7"/>',
    balon:
      '<circle cx="22" cy="11" r="4.5"/><path d="M22 16v16l-2 18M22 32l11 7 7 4M22 21l-8 6M22 21l8 5M10 51h24"/><circle cx="50" cy="45" r="6"/><path d="m50 42 3 2-1 3h-4l-1-3z"/>',
  };
  const ciPic = (k, s = 56) =>
    `<svg class="ci-pic" width="${s}" height="${s}" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${CI_PIC[k] || CI_PIC.sprint}</svg>`;
  const CI_CAT = [
    ["fuerza", "Fuerza"],
    ["core", "Core"],
    ["coord", "Coordinación"],
    ["veloc", "Velocidad"],
    ["movil", "Calentamiento"],
    ["prev", "Prevención de lesiones"],
    ["arr", "Arrancada"],
  ];
  /* [id, categoría, dibujo, nombre, cómo se hace] — todo con el peso del cuerpo, apto para fútbol base */
  const CI_EJ = [
    ["sent", "fuerza", "sentadilla", "Sentadilla", "Pies a la anchura de los hombros. Baja como si te sentaras en una silla, espalda recta y rodillas hacia fuera. Sube despacio."],
    ["zanc", "fuerza", "zancada", "Zancadas alternas", "Da un paso largo al frente y baja hasta que la rodilla de atrás casi toque el suelo. Vuelve y cambia de pierna."],
    ["flex", "fuerza", "flexion", "Flexiones", "Manos bajo los hombros y cuerpo recto. Baja el pecho y empuja. Si cuesta, con las rodillas apoyadas."],
    ["puen", "fuerza", "puente", "Puente de glúteo", "Tumbado boca arriba con las rodillas dobladas. Sube la cadera apretando el glúteo, aguanta 2 segundos y baja."],
    ["ssal", "fuerza", "salto", "Sentadilla con salto", "Haz una sentadilla y salta lo más alto que puedas. Cae suave, con las rodillas un poco dobladas."],
    ["banc", "fuerza", "salto", "Saltos a un banco bajo", "Salta con los dos pies a un banco o escalón bajo y baja andando. Cae siempre suave y estable."],
    ["nord", "fuerza", "nordico", "Nórdico con compañero", "De rodillas, un compañero te sujeta los tobillos. Déjate caer hacia delante lo más despacio que puedas y frena con las manos. Previene lesiones de isquios."],
    ["cope", "fuerza", "lateral", "Copenhague (aductores)", "Plancha lateral con la pierna de arriba apoyada en un banco o en las manos de un compañero. Aguanta recto. Previene lesiones de ingle."],
    ["geme", "fuerza", "equilibrio", "Elevación de gemelos", "De pie, sube de puntillas despacio y baja controlando. Más difícil: a una pierna."],
    ["pzc", "fuerza", "equilibrio", "Sentadilla a una pierna", "Apoyado en una pierna, baja un poco doblando la rodilla sin que se vaya hacia dentro. Vuelve a subir. Cambia de pierna a mitad."],
    ["plan", "core", "plancha", "Plancha frontal", "Apoyado en antebrazos y puntas de los pies, cuerpo recto como una tabla. No subas ni bajes la cadera."],
    ["plat", "core", "lateral", "Plancha lateral", "De lado, apoyado en un antebrazo, cadera arriba y cuerpo recto. Cambia de lado a mitad del tiempo."],
    ["esca", "core", "plancha", "Escaladores", "En posición de flexión, lleva las rodillas al pecho una y otra vez, rápido y sin subir la cadera."],
    ["supe", "core", "plancha", "Superman", "Tumbado boca abajo, levanta a la vez brazos y piernas un poco del suelo. Aguanta 2 segundos y baja."],
    ["bich", "core", "puente", "Bicho muerto", "Boca arriba, brazos y piernas arriba. Baja a la vez un brazo y la pierna contraria sin despegar la espalda del suelo."],
    ["abal", "core", "balon", "Abdominales con pase", "Por parejas, sentados frente a frente. Sube, pasa el balón con las manos al compañero y vuelve a bajar."],
    ["esc1", "coord", "escalera", "Escalera: un pie en cada hueco", "Corre por la escalera pisando una vez en cada hueco, rápido y de puntillas, brazos activos."],
    ["esc2", "coord", "escalera", "Escalera: dos pies en cada hueco", "Pisa con los dos pies dentro de cada hueco antes de pasar al siguiente. Lo más rápido que puedas sin pisar las barras."],
    ["esc3", "coord", "escalera", "Escalera lateral", "De lado a la escalera: dentro, dentro, fuera. Ve y vuelve sin girarte."],
    ["esc4", "coord", "escalera", "Escalera: dentro y fuera", "Dentro con un pie, dentro con el otro, fuera, fuera, avanzando hueco a hueco. Mira al frente, no a los pies."],
    ["skip", "coord", "sprint", "Skipping", "Carrera en el sitio o avanzando poco, subiendo las rodillas a la altura de la cadera."],
    ["talo", "coord", "sprint", "Talones al glúteo", "Corre despacio llevando los talones a tocar el glúteo, rápido y de puntillas."],
    ["zigz", "coord", "conos", "Zigzag entre conos", "Pon 6 conos en zigzag. Corre de uno a otro con pasos cortos y cambia de dirección rápido en cada cono."],
    ["aros", "coord", "aros", "Saltos en aros", "Pon aros en el suelo. Salta de uno a otro: a pies juntos, a la pata coja o alternando pies."],
    ["slin", "coord", "salto", "Saltos laterales a una línea", "Pies juntos, salta a un lado y a otro de una línea, lo más rápido posible sin pisarla."],
    ["val1", "coord", "vallas", "Vallas bajas: rodillas arriba", "Pasa por encima de vallas bajas (o picas) subiendo bien las rodillas, un pie entre cada valla."],
    ["val2", "coord", "vallas", "Vallas bajas: pies juntos", "Salta las vallas bajas con los pies juntos, enlazando un salto con otro y cayendo suave."],
    ["slal", "coord", "conos", "Conducción en slalom", "Conduce el balón entre los conos tocándolo con las dos piernas, sin que se te escape."],
    ["toqu", "coord", "balon", "Toques de balón", "Toques con el pie, el muslo y la cabeza sin que caiga. Cuenta cuántos haces seguidos."],
    ["equi", "coord", "equilibrio", "Equilibrio con pase", "A una pierna, recibe y devuelve el balón al compañero sin apoyar el otro pie. Cambia de pierna a mitad."],
    ["spr1", "veloc", "sprint", "Sprint de 10 metros", "Salida rápida y sprint de 10 metros a tope. Vuelve andando a la salida."],
    ["reac", "veloc", "sprint", "Salida de reacción", "Tumbado, sentado o de espaldas. A la señal (palmada o un color) se levanta y sale en sprint."],
    ["5105", "veloc", "conos", "Cambio de dirección 5-10-5", "Tres conos en línea a 5 metros. Sales del centro, tocas un lado, cruzas hasta el otro y vuelves al centro."],
    ["atra", "veloc", "sprint", "Atrás y giro", "Corre hacia atrás 5 metros, gira rápido y haz sprint hacia delante."],
    ["sbal", "veloc", "balon", "Sprint con balón", "Conduce el balón a máxima velocidad 15 metros con toques largos y frena con la planta."],
    ["ldef", "veloc", "conos", "Desplazamiento lateral defensivo", "Bajo, con las piernas abiertas, desplázate de lado entre dos conos sin cruzar los pies."],
    ["cade", "movil", "equilibrio", "Abrir y cerrar la cadera", "De pie, sube la rodilla y ábrela hacia fuera dibujando un círculo. Luego al revés. Cambia de pierna."],
    ["tobi", "movil", "equilibrio", "Tobillos y rodillas", "Círculos con los tobillos y con las rodillas juntas, hacia un lado y hacia el otro."],
    ["trot", "movil", "sprint", "Carrera suave con brazos", "Trote suave haciendo círculos con los brazos hacia delante y hacia atrás."],
    ["pata", "movil", "zancada", "Patadas al frente", "Andando, sube la pierna estirada al frente intentando tocar la punta del pie con la mano contraria."],
    /* v11.64 (un entrenador de fútbol sala: «ejercicios específicos por modalidad para fortalecer el tren
       inferior, rodilla, cuádriceps, aductores… para evitar lesiones, y para la arrancada»). La zona
       y las modalidades de cada uno están en CI_META. Peso del cuerpo, goma o un compañero. */
    ["isoq", "prev", "sentadilla", "Sentadilla isométrica en la pared", "Espalda apoyada en la pared y rodillas dobladas a 90°, como sentado en una silla invisible. Aguanta quieto. Fortalece el cuádriceps sin impacto y calma el dolor de rodilla."],
    ["span", "prev", "sentadilla", "Sentadilla española con goma", "Una goma fuerte atada a un poste por detrás de las rodillas. Échate hacia atrás y baja con la espalda recta y las tibias verticales; aguanta abajo 30-45 s. Protege el tendón de la rodilla (rotuliano)."],
    ["bajx", "prev", "equilibrio", "Bajada lenta de escalón", "De pie en un escalón con una pierna, baja el otro talón al suelo en 3-4 segundos, sin que la rodilla se vaya hacia dentro. Sube con las dos. Cuádriceps y rodilla."],
    ["bulg", "prev", "zancada", "Sentadilla búlgara", "El pie de atrás apoyado en un banco. Baja hasta que el muslo de delante quede paralelo al suelo y sube. Cambia de pierna a mitad. Cuádriceps y glúteo."],
    ["pmu1", "prev", "equilibrio", "Peso muerto a una pierna", "A una pierna, inclínate hacia delante con la espalda recta y lleva la otra pierna atrás hasta quedar como una «T». Vuelve despacio. Isquios y equilibrio."],
    ["pisq", "prev", "puente", "Puente de isquios a una pierna", "Boca arriba, un talón en un banco y la otra pierna arriba. Sube la cadera empujando con el talón y baja despacio. Previene roturas de isquios en los sprints."],
    ["copc", "prev", "lateral", "Copenhague corto (rodilla apoyada)", "Plancha lateral con la RODILLA de arriba sobre un banco o en las manos de un compañero y la otra pierna debajo. Aguanta recto. Versión fácil del Copenhague: aductores e ingle."],
    ["adba", "prev", "puente", "Apretar el balón con las rodillas", "Boca arriba con las rodillas dobladas y un balón entre ellas. Apriétalo fuerte 5 segundos y suelta. Aductores y pubis, muy útil en fútbol sala."],
    ["cosa", "prev", "zancada", "Zancada lateral", "Pies muy abiertos. Baja hacia un lado doblando esa rodilla y con la otra pierna estirada; vuelve al centro y al otro lado. Aductores y cadera."],
    ["glmd", "prev", "equilibrio", "Paso lateral con goma", "Una goma alrededor de las rodillas o los tobillos. Medio agachado, da pasos laterales sin juntar los pies. Glúteo medio: evita que la rodilla se vaya hacia dentro."],
    ["ater", "prev", "salto", "Aterrizaje de salto estable", "Salta hacia arriba y cae con las dos piernas, rodillas dobladas y alineadas con los pies, sin ruido. Aguanta 2 s quieto. Previene la rotura del ligamento cruzado."],
    ["pivx", "prev", "conos", "Frenada y cambio de dirección controlado", "Corre 5 m, frena en dos apoyos cortos con la cadera baja y sal a 45° hacia el otro lado. Rodilla siempre encima del pie. Rodilla y tobillo en los giros."],
    ["sole", "prev", "equilibrio", "Elevación de sóleo (rodilla doblada)", "Con las rodillas un poco dobladas, sube de puntillas y baja despacio. Mejor a una pierna. Gemelo profundo y tendón de Aquiles."],
    ["tobq", "prev", "equilibrio", "Equilibrio a una pierna con ojos cerrados", "A una pierna, rodilla un poco doblada, cierra los ojos y aguanta. Más difícil: sobre un cojín o pasando un balón. Previene esguinces de tobillo."],
    ["f11p", "prev", "sprint", "Carrera abriendo y cerrando la cadera", "Trote suave de un cono a otro. En cada cono sube la rodilla y ábrela hacia fuera (ida) y hacia dentro (vuelta). Calentamiento preventivo tipo «11+»."],
    ["ninv", "prev", "nordico", "Nórdico inverso (cuádriceps)", "De rodillas con el cuerpo recto, échate hacia atrás despacio todo lo que puedas sin doblar la cadera y vuelve. Cuádriceps de la pierna de golpeo."],
    ["a5m", "arr", "sprint", "Salida explosiva de 5 metros", "Desde parado, con un pie adelantado, arranca a tope 5 m. Pasos cortos y cuerpo inclinado los primeros 3 apoyos. Descansa 30 s entre salidas."],
    ["acai", "arr", "sprint", "Salida en caída", "De pie y recto, déjate caer hacia delante y, justo antes de perder el equilibrio, arranca en sprint 10 m. Enseña la inclinación de la arrancada."],
    ["aret", "arr", "sprint", "Arrancada con resistencia", "Un compañero te frena con una goma o una toalla por la cintura durante 5-10 m. Empuja el suelo hacia atrás con pasos cortos y potentes."],
    ["agir", "arr", "sprint", "Giro de 180° y arrancada", "De espaldas a la dirección de carrera. A la señal, gira rápido y arranca 5-10 m. Como cuando te pasan la espalda en una contra."],
    ["acru", "arr", "conos", "Arrancada lateral con paso cruzado", "De lado, a la señal cruza la pierna de fuera por delante y arranca hacia ese lado 5 m. La salida del defensor cuando le desbordan."],
    ["afre", "arr", "conos", "Arrancar y frenar en 3 metros", "Sprint de 3 m, frena en seco, vuelve a arrancar 3 m. Seis veces seguidas. Típico de fútbol sala: aceleraciones cortas y muchas frenadas."],
    ["a20", "arr", "sprint", "Aceleración de 20 metros", "Salida desde parado y aceleración progresiva hasta 20 m, sin frenar de golpe. Recupera andando 60-90 s."],
    ["a30", "arr", "sprint", "Sprints repetidos de 30 metros", "6 sprints de 30 m saliendo cada 30 s. Mejora repetir esfuerzos máximos como en un partido de fútbol 11."],
    ["rsa", "arr", "conos", "Sprints repetidos con cambio de dirección", "6 sprints de 15 m (7,5 m de ida, giro y vuelta) saliendo cada 25 s. Esfuerzos cortos y repetidos de fútbol sala y fútbol 7."],
    ["hor", "arr", "salto", "Saltos horizontales encadenados", "Tres saltos seguidos hacia delante con los pies juntos, lo más lejos posible, cayendo suave. Potencia de piernas para la arrancada."],
    ["boun", "arr", "zancada", "Zancadas saltadas", "Carrera exagerada con zancadas muy largas, empujando fuerte y quedando un momento en el aire en cada paso, 20-30 m."],
    ["rbal", "arr", "balon", "Arrancada a balón suelto", "El entrenador lanza o pasa el balón a un lado sin avisar y el jugador arranca a por él. Reacción y arrancada con algo que buscar, como en el partido."],
    ["cues", "arr", "sprint", "Arrancada en cuesta", "Sprint de 10-15 m cuesta arriba. La cuesta obliga a inclinarse y empujar como en la arrancada. Vuelve andando."],
    ["skat", "arr", "salto", "Salto lateral a una pierna (patinador)", "Salta de lado de una pierna a la otra, cae y aguanta 1 s antes del siguiente. Fuerza para arrancar hacia los lados y rodilla estable."],
  ];
  /* Zona del cuerpo, modalidades (fs, 7, 11; vacío = todas) y si es gratis (top) de los ejercicios de
     prevención y arrancada (v11.64). Plan gratuito: los TOP; Pro: todos. */
  const CI_META = {
    isoq: { z: "Rodilla · cuádriceps", top: 1 },
    span: { z: "Tendón de la rodilla" },
    bajx: { z: "Rodilla · cuádriceps", top: 1 },
    bulg: { z: "Cuádriceps · glúteo" },
    pmu1: { z: "Isquios · equilibrio", top: 1 },
    pisq: { z: "Isquios" },
    copc: { z: "Aductores · ingle", top: 1 },
    adba: { z: "Aductores · pubis", m: "fs 7" },
    cosa: { z: "Aductores · cadera" },
    glmd: { z: "Glúteo medio · rodilla" },
    ater: { z: "Rodilla (cruzado)", top: 1 },
    pivx: { z: "Rodilla · tobillo", m: "fs 7" },
    sole: { z: "Gemelo · Aquiles" },
    tobq: { z: "Tobillo" },
    f11p: { z: "Calentamiento preventivo", m: "7 11" },
    ninv: { z: "Cuádriceps de golpeo", m: "7 11" },
    a5m: { z: "Primeros pasos", m: "fs 7", top: 1 },
    acai: { z: "Inclinación de salida", top: 1 },
    aret: { z: "Fuerza de empuje" },
    agir: { z: "Giro y salida", m: "fs 7" },
    acru: { z: "Salida lateral", m: "fs 7" },
    afre: { z: "Acelerar y frenar", m: "fs", top: 1 },
    a20: { z: "Aceleración larga", m: "7 11" },
    a30: { z: "Sprint repetido", m: "11" },
    rsa: { z: "Sprint repetido", m: "fs 7" },
    hor: { z: "Potencia de piernas" },
    boun: { z: "Zancada", m: "7 11" },
    rbal: { z: "Reacción", top: 1 },
    cues: { z: "Empuje", m: "7 11" },
    skat: { z: "Salida lateral · rodilla" },
  };
  const ciMod = (id) => !CI_META[id] || !CI_META[id].m || CI_META[id].m.split(" ").includes(state.mode);
  const ciLibre = (id) => !CI_META[id] || !!CI_META[id].top || esPro();
  const ciEj = (id) => CI_EJ.find((x) => x[0] === id);
  const ciEst = (id) => {
    let e = ciEj(id);
    return { e: id, n: e[3], d: e[4] };
  };
  /* Plantillas listas para usar */
  const CI_PLANT = [
    { nombre: "Fuerza básica sin material", trabajo: 30, descanso: 15, series: 3, pausa: 60, est: ["sent", "zanc", "flex", "puen", "plan", "esca"] },
    { nombre: "Coordinación con escalera y conos", trabajo: 30, descanso: 20, series: 2, pausa: 60, est: ["esc1", "esc2", "esc3", "zigz", "val1", "slin"] },
    { nombre: "Velocidad y reacción", trabajo: 20, descanso: 40, series: 3, pausa: 90, est: ["skip", "reac", "5105", "spr1", "ldef"] },
    { nombre: "Prevención de lesiones", trabajo: 30, descanso: 20, series: 2, pausa: 60, est: ["nord", "cope", "plat", "equi", "geme", "puen"] },
    { nombre: "Calentamiento con balón", trabajo: 40, descanso: 10, series: 1, pausa: 0, est: ["trot", "cade", "pata", "talo", "slal", "toqu"] },
    /* v11.64: por modalidad (m). Las de prevención son gratis; las demás, Pro. */
    { nombre: "Prevención fútbol sala: rodilla, aductores y tobillo", m: "fs", trabajo: 30, descanso: 20, series: 2, pausa: 60, est: ["isoq", "copc", "adba", "glmd", "pivx", "tobq"] },
    { nombre: "Arrancada fútbol sala: 3-5 m y cambios de dirección", m: "fs", pro: 1, trabajo: 15, descanso: 45, series: 3, pausa: 90, est: ["a5m", "acai", "agir", "afre", "acru", "rsa"] },
    { nombre: "Prevención fútbol 7: rodilla, isquios y aductores", m: "7", trabajo: 30, descanso: 20, series: 2, pausa: 60, est: ["bajx", "pmu1", "copc", "glmd", "ater", "sole"] },
    { nombre: "Arrancada fútbol 7: salidas cortas y reacción", m: "7", pro: 1, trabajo: 15, descanso: 45, series: 3, pausa: 90, est: ["acai", "a5m", "rbal", "rsa", "a20", "hor"] },
    { nombre: "Prevención fútbol 11 (tipo 11+): isquios, aductores y rodilla", m: "11", trabajo: 30, descanso: 20, series: 2, pausa: 60, est: ["f11p", "nord", "copc", "pmu1", "ninv", "ater"] },
    { nombre: "Arrancada y velocidad fútbol 11: 10-30 m", m: "11", pro: 1, trabajo: 20, descanso: 60, series: 3, pausa: 120, est: ["acai", "a20", "cues", "boun", "a30", "rbal"] },
    { nombre: "Fuerza de tren inferior: cuádriceps, glúteo e isquios", pro: 1, trabajo: 40, descanso: 20, series: 3, pausa: 90, est: ["span", "bulg", "bajx", "pisq", "glmd", "sole"] },
  ].map((p) => ({ ...p, est: p.est.map(ciEst) }));
  const ciPlantLibre = (p) => !p.pro || esPro();
  /* Tiempos libres (en segundos): mínimo y máximo de cada uno */
  const CI_LIM = { trabajo: [5, 1800], descanso: [0, 600], pausa: [0, 900], t: [5, 1800] };
  const ciClamp = (v, f) => Math.min(CI_LIM[f][1], Math.max(CI_LIM[f][0], Math.round(+v || 0)));
  const ciT = (c, s) => (s && s.t ? s.t : c.trabajo);
  const ciCopia = (c) => JSON.parse(JSON.stringify(c));
  const ciSeg = (s) => (s >= 60 ? Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0") + " min" : s + " s");
  function ciTotal(c) {
    let n = (c.est || []).length;
    if (!n) return 0;
    let w = c.est.reduce((a, s) => a + ciT(c, s), 0);
    return c.series * (w + (n - 1) * c.descanso) + (c.series - 1) * c.pausa;
  }
  const ciMeta = (c) =>
    `${c.est.length} ${c.est.length === 1 ? "ejercicio" : "ejercicios"} · ${c.est.some((s) => s.t && s.t !== c.trabajo) ? "trabajo a medida" : ciSeg(c.trabajo) + " trabajo"} / ${ciSeg(c.descanso)} descanso · ${c.series} ${c.series === 1 ? "serie" : "series"} · unos ${Math.max(1, Math.round(ciTotal(c) / 60))} min`;
  function ciLimpio(c) {
    let num = (v, f, d) => (v === undefined || v === null || v === "" || isNaN(+v) ? d : ciClamp(v, f));
    return {
      nombre: String(c.nombre || "").trim().slice(0, 60) || "Circuito",
      trabajo: num(c.trabajo, "trabajo", 30),
      descanso: num(c.descanso, "descanso", 15),
      series: Math.min(6, Math.max(1, +c.series || 1)),
      pausa: num(c.pausa, "pausa", 60),
      est: (c.est || []).slice(0, 20).map((x) => ({
        e: x.e && ciEj(x.e) ? x.e : null,
        n: String(x.n || "").trim().slice(0, 60) || "Ejercicio",
        d: String(x.d || "").trim().slice(0, 300),
        ...(+x.t ? { t: ciClamp(x.t, "t") } : {}),
      })),
    };
  }
  const ciDe = (x) => (x ? ciLimpio(parseJson(x, {})) : null);
  const ciPicDe = (s) => (s.e && ciEj(s.e) ? ciEj(s.e)[2] : "");
  let ciEd = null;
  function ciOpen(t, h) {
    $("infoTitle").textContent = t;
    $("infoBody").innerHTML = h;
    $("info").classList.remove("hidden");
  }
  function ciLimiteHtml() {
    return `<p>En el plan gratuito puedes guardar <b>${CI_MAX} circuitos</b> en «Mis circuitos». Puedes seguir poniendo circuitos en tus entrenos y usar todas las plantillas y la biblioteca.</p><p>Con el <b>plan Pro</b> guardas <b>todos los circuitos que quieras</b>, además de jugadores, partidos y entrenamientos ilimitados y varios equipos.</p>${precioProHtml()}<div class="stack">${proBtn()}${codBtn()}${clubLinkBtn()}</div>`;
  }
  function ciBloque(t) {
    if (!state.ciOk) return "";
    let c = ciDe(t.circuito);
    if (!c)
      return viendo
        ? ""
        : `<div class="btools ci-add"><button type="button" class="secondary small" data-ci="nuevo" data-id="${t.id}">${ic("plus", 18)}Añadir circuito de fuerza o coordinación</button></div>`;
    return `<div class="ci-card"><div class="kicker">Circuito</div><b class="ci-nom">${esc(c.nombre)}</b><p class="muted">${ciMeta(c)}</p><ol class="ci-mini">${c.est.map((s) => `<li>${esc(s.n)}</li>`).join("")}</ol><div class="btools"><button type="button" class="primary small" data-ci="run" data-id="${t.id}">▶ Iniciar</button>${viendo ? "" : `<button type="button" class="secondary small" data-ci="editar" data-id="${t.id}">Editar</button><button type="button" class="secondary small" data-ci="quitar" data-id="${t.id}">Quitar</button>`}</div></div>`;
  }
  /* --- Ejercicios sueltos del entreno (v11.0) ---
     Ejercicios que no son de ningún circuito (rondo, partidillo, finalización…), cada uno con su
     nombre, explicación y tiempo. Van en la columna entrenamientos.ejercicios (supabase-ejercicios.sql)
     como lista: [{"n": nombre, "d": cómo se hace, "t": segundos}]. Gratis hasta LIM.ej por entreno; con Pro sin límite (EJ_MAX es solo un tope de seguridad). */
  const EJ_MAX = 200;
  /* --- Fases del juego (v11.7, idea de un preparador físico) ---
     Cada ejercicio del entreno y cada jugada de la pizarra se puede marcar con su fase:
     ataque (organizado y contraataque), defensa (organizada y reorganización defensiva) y ABP
     (acciones a balón parado). El contraataque es la transición defensa-ataque y la reorganización,
     la de ataque-defensa. [clave, nombre, corto, color, fase] */
  const FASES = [
    ["at", "Ataque organizado", "Ataque organizado", "#2be36a", "Ataque"],
    ["tda", "Contraataque (transición defensa-ataque)", "Contraataque", "#facc15", "Ataque"],
    ["de", "Defensa organizada", "Defensa organizada", "#60a5fa", "Defensa"],
    ["tad", "Reorganización defensiva (transición ataque-defensa)", "Reorganización defensiva", "#f97316", "Defensa"],
    ["abp", "ABP (acciones a balón parado)", "ABP", "#c084fc", "Balón parado"],
  ];
  const FASE = {};
  FASES.forEach((x) => (FASE[x[0]] = x));
  const faseTag = (f) => (FASE[f] ? `<i class="fa-tag" style="--c:${FASE[f][3]}">${esc(FASE[f][2])}</i>` : "");
  /* Botones para elegir la fase (se puede dejar sin fase). act = data-ej="fase" o data-jg="fase" */
  const faseChips = (cur, act) =>
    `<div class="fa-pick"><span>Fase del juego (opcional)</span>${["Ataque", "Defensa", "Balón parado"]
      .map(
        (g) =>
          `<div class="fa-chips" role="group" aria-label="${g}"><small>${g}</small>${FASES.filter((x) => x[4] === g)
            .map(
              (x) =>
                `<button type="button" class="fa-chip${cur === x[0] ? " on" : ""}" style="--c:${x[3]}" data-${act === "jgfa" ? "jg" : "ej"}="fase" data-f="${x[0]}" aria-pressed="${cur === x[0]}" title="${esc(x[1])}">${esc(x[2])}</button>`,
            )
            .join("")}</div>`,
      )
      .join("")}</div>`;
  const ejMax = () => (esPro() ? EJ_MAX : LIM.ej);
  const ejLleno = () =>
    esPro()
      ? note(`Un entreno puede tener hasta ${EJ_MAX} ejercicios.`)
      : proLimite(`En el plan gratuito cada entreno puede tener <b>${LIM.ej} ejercicios</b>. Con el plan Pro, sin límite.`);
  const EG_MAX = 5000; /* tope de seguridad de «Mis ejercicios» con Pro, el mismo que en supabase-limites.sql */
  /* Sin tope a la vista: solo uno de seguridad (24 h) para que no se cuelen números absurdos */
  const EJ_LIM = [5, 86400];
  const ejClamp = (v) => Math.min(EJ_LIM[1], Math.max(EJ_LIM[0], Math.round(+v || 0)));
  function ejDe(x) {
    let l = parseJson(x, []);
    if (!Array.isArray(l)) return [];
    return l.slice(0, EJ_MAX).map((s) => ({
      n: String((s && s.n) || "").trim().slice(0, 60) || "Ejercicio",
      d: String((s && s.d) || "").trim().slice(0, 300),
      t: ejClamp((s && s.t) || 600),
      ...(s && FASE[s.f] ? { f: s.f } : {}),
    }));
  }
  let ejEd = null;
  /* Mantiene lo escrito al repintar el formulario */
  function ejLeeForm() {
    let box = $("infoBody"),
      q = (x) => box.querySelector(x);
    if (!ejEd || !q("[data-ejf=n]")) return;
    ejEd.s.n = q("[data-ejf=n]").value;
    ejEd.s.d = q("[data-ejf=d]").value;
    ejEd.s.t = (+q("[data-ejm=m]").value || 0) * 60 + (+q("[data-ejm=s]").value || 0) || 600;
    if (q("[data-ejg]")) ejEd.guardar = q("[data-ejg]").checked;
  }
  /* Guarda en «Mis ejercicios». Si ya hay uno con el mismo nombre, lo actualiza. */
  async function ejGuardar(s) {
    let ya = state.ejGuard.find((x) => x.s.n.toLowerCase() === s.n.toLowerCase());
    if (ya) {
      let r = await db.from("ejercicios_guardados").update({ datos: s }).eq("id", ya.id);
      if (r.error) return note(r.error.message);
      ya.s = { ...s };
      return;
    }
    if (!esPro() && state.ejGuard.length >= LIM.misEj)
      return proLimite(`En el plan gratuito puedes guardar <b>${LIM.misEj} ejercicios</b> en «Mis ejercicios». Con el plan Pro, sin límite.`);
    if (state.ejGuard.length >= EG_MAX) return note(`Puedes guardar hasta ${EG_MAX} ejercicios en «Mis ejercicios».`);
    let row = { id: crypto.randomUUID(), owner_id: curUser, datos: s };
    let r = await db.from("ejercicios_guardados").insert(row);
    if (r.error) return note(r.error.message);
    state.ejGuard.push({ id: row.id, s: { ...s } });
  }
  function ejBloque(t) {
    let L = ejDe(t.ejercicios);
    if (viendo ? !L.length : !state.ejOk) return "";
    let tot = L.reduce((a, s) => a + s.t, 0);
    return `<div class="ej-box">${
      L.length
        ? `<div class="ci-card ej-card"><div class="kicker">Ejercicios</div><p class="muted">${L.length} ${L.length === 1 ? "ejercicio" : "ejercicios"} · unos ${Math.max(1, Math.round(tot / 60))} min</p>${L.map(
            (s, i) =>
              `<div class="ej-it"><div class="info"><strong>${esc(s.n)}</strong><small>⏱ ${ciSeg(s.t)}${s.f ? " " + faseTag(s.f) : ""}</small>${s.d ? `<p>${esc(s.d)}</p>` : ""}</div><div class="ej-acc"><button type="button" class="primary small" data-ej="run" data-id="${t.id}" data-i="${i}" aria-label="Iniciar ${esc(s.n)}">▶ Iniciar</button>${
                viendo
                  ? ""
                  : `<button type="button" class="secondary small" data-ej="editar" data-id="${t.id}" data-i="${i}">Editar</button><button type="button" class="ib" data-ej="quitar" data-id="${t.id}" data-i="${i}" aria-label="Quitar ${esc(s.n)}">${ic("x", 18)}</button>`
              }</div></div>`,
          ).join("")}</div>`
        : ""
    }${viendo ? "" : `<div class="btools ci-add"><button type="button" class="secondary small" data-ej="nuevo" data-id="${t.id}">${ic("plus", 18)}Añadir ejercicio</button></div>`}</div>`;
  }
  function ejEditorHtml() {
    let s = ejEd.s,
      m = Math.floor(s.t / 60),
      sg = s.t % 60,
      at = (u) => `type="number" inputmode="numeric" pattern="[0-9]*" min="0" ${u === "m" ? "" : 'max="59"'} data-ejm="${u}"`;
    let G = state.egOk ? state.ejGuard : [],
      mis =
        ejEd.i === null && G.length
          ? `<h3 class="ci-h3">Mis ejercicios</h3><p class="muted">Toca uno para ponerlo en este entreno.</p><div class="eg-list">${G.map(
              (g) =>
                `<div class="eg-it"><button type="button" class="ci-opt" data-ej="usar" data-gid="${g.id}"><b>${esc(g.s.n)}</b><small>⏱ ${ciSeg(g.s.t)}${g.s.f ? " · " + FASE[g.s.f][1] : ""}${g.s.d ? " · " + esc(g.s.d.slice(0, 60)) + (g.s.d.length > 60 ? "…" : "") : ""}</small></button><button type="button" class="ib" data-ej="borrarg" data-gid="${g.id}" aria-label="Borrar ${esc(g.s.n)} de Mis ejercicios">${ic("trash", 18)}</button></div>`,
            ).join("")}</div><h3 class="ci-h3">O escribe uno nuevo</h3>`
          : "",
      chk = state.egOk ? `<label class="ci-chk"><input type="checkbox" data-ejg${ejEd.guardar ? " checked" : ""}> Guardar también en «Mis ejercicios» para reutilizarlo</label>` : "";
    return `${mis}${mis ? "" : "<p>Un ejercicio suelto, sin circuito: un rondo, un partidillo, una finalización… Pon lo que quieras con su tiempo.</p>"}<label class="ci-l">Nombre<input data-ejf="n" maxlength="60" placeholder="Ej.: Rondo 4 contra 2" value="${esc(s.n)}" autocomplete="off"></label><label class="ci-l">Cómo se hace (opcional)<textarea data-ejf="d" maxlength="300" rows="3" placeholder="Explícalo en pocas palabras">${esc(s.d)}</textarea></label><div class="ci-tl"><span>Tiempo</span><span class="ci-mmss"><input ${at("m")} aria-label="Minutos del ejercicio" value="${m}"><i>min</i><input ${at("s")} aria-label="Segundos del ejercicio" value="${sg}"><i>s</i></span></div><p class="muted ci-ayt">Escribe los minutos y segundos que quieras, sin límite.</p>${faseChips(s.f, "ejfa")}${chk}<div class="stack"><button type="button" class="primary" data-ej="ok">${ejEd.i === null ? "Añadir al entreno" : "Guardar"}</button></div>`;
  }
  async function ejAct(b) {
    let k = b.dataset.ej,
      t = b.dataset.id && state.trainings.find((x) => x.id === b.dataset.id),
      i = +b.dataset.i;
    if (k === "run" && t) {
      let s = ejDe(t.ejercicios)[i];
      if (s) ciCorre({ nombre: s.n, trabajo: s.t, descanso: 0, series: 1, pausa: 0, est: [{ e: null, n: s.n, d: s.d }] });
      return;
    }
    if (viendo) return note(SOLO_VER);
    if (k === "nuevo" && t) {
      if (ejDe(t.ejercicios).length >= ejMax()) return ejLleno();
      ciEd = null;
      ejEd = { id: t.id, i: null, s: { n: "", d: "", t: 600, f: "" }, guardar: true };
      ciOpen("Añadir ejercicio", ejEditorHtml());
      $("infoBody").scrollTop = 0;
      return;
    }
    if (k === "editar" && t) {
      let s = ejDe(t.ejercicios)[i];
      if (!s) return;
      ciEd = null;
      ejEd = { id: t.id, i, s: { ...s }, guardar: false };
      return ciOpen("Editar ejercicio", ejEditorHtml());
    }
    if (k === "quitar" && t) {
      let L = ejDe(t.ejercicios);
      if (!L[i] || !confirm(`¿Quitar «${L[i].n}» de este entreno?`)) return;
      L.splice(i, 1);
      await trSave(t, { ejercicios: L.length ? L : null });
      render();
      return note("Ejercicio quitado.", true);
    }
    if (k === "fase" && ejEd) {
      ejLeeForm();
      ejEd.s.f = ejEd.s.f === b.dataset.f ? "" : b.dataset.f;
      let y = $("infoBody").scrollTop;
      ciOpen(ejEd.i === null ? "Añadir ejercicio" : "Editar ejercicio", ejEditorHtml());
      $("infoBody").scrollTop = y;
      return;
    }
    if (k === "usar" && ejEd) {
      let g = state.ejGuard.find((x) => x.id === b.dataset.gid),
        tr = state.trainings.find((x) => x.id === ejEd.id);
      if (!g || !tr) return;
      let L = ejDe(tr.ejercicios);
      if (L.length >= ejMax()) return ejLleno();
      L.push({ ...g.s });
      await trSave(tr, { ejercicios: L });
      $("info").classList.add("hidden");
      ejEd = null;
      render();
      return note("Añadido: " + g.s.n + ".", true);
    }
    if (k === "borrarg" && ejEd) {
      let g = state.ejGuard.find((x) => x.id === b.dataset.gid);
      if (!g || !confirm(`¿Borrar «${g.s.n}» de «Mis ejercicios»? Los entrenos que ya lo tienen lo conservan.`)) return;
      let r = await db.from("ejercicios_guardados").delete().eq("id", g.id);
      if (r.error) return note(r.error.message);
      state.ejGuard = state.ejGuard.filter((x) => x !== g);
      ejLeeForm();
      return ciOpen("Añadir ejercicio", ejEditorHtml());
    }
    if (k === "ok" && ejEd) {
      let box = $("infoBody"),
        n = (box.querySelector("[data-ejf=n]").value || "").trim(),
        d = (box.querySelector("[data-ejf=d]").value || "").trim(),
        mm = box.querySelector("[data-ejm=m]").value,
        ss = box.querySelector("[data-ejm=s]").value,
        seg = (+mm || 0) * 60 + (+ss || 0);
      if (!n) return note("Escribe el nombre del ejercicio.");
      if (seg < EJ_LIM[0]) return note("Escribe cuánto dura el ejercicio.");
      let tr = state.trainings.find((x) => x.id === ejEd.id);
      if (!tr) return;
      let L = ejDe(tr.ejercicios),
        s = { n: n.slice(0, 60), d: d.slice(0, 300), t: ejClamp(seg), ...(FASE[ejEd.s.f] ? { f: ejEd.s.f } : {}) };
      if (ejEd.i === null) {
        if (L.length >= ejMax()) return ejLleno();
        L.push(s);
      } else L[ejEd.i] = s;
      let gu = $("infoBody").querySelector("[data-ejg]");
      b.disabled = true;
      try {
        await trSave(tr, { ejercicios: L });
        if (gu && gu.checked) await ejGuardar(s);
      } finally {
        b.disabled = false;
      }
      $("info").classList.add("hidden");
      ejEd = null;
      render();
      return note("Ejercicio guardado.", true);
    }
  }
  $("view").addEventListener("click", (e) => {
    let b = e.target.closest("[data-ej]");
    if (b) ejAct(b).catch((x) => note(x.message || String(x)));
  });
  $("info").addEventListener("click", (e) => {
    let b = e.target.closest("[data-ej]");
    if (b) ejAct(b).catch((x) => note(x.message || String(x)));
  });
  /* --- Límites del plan gratuito (v11.4) ---
     Lo nuevo tiene un tope en el plan gratuito y es ilimitado con el plan Pro. */
  const LIM = { mp: 2, xl: 2, pe: 3, an: 3, vt: 3, cv: 3, tr: 3, vid: 2, pasos: 3, ej: 3, misEj: 5, disp: 3, espTr: 2, espVid: 2, jg: 3, esf: 1, cgSem: 1, rs: 3, rj: 3, at: 2, lg: 4, campos: 3, etv: 2, ext: 2, sig: 2, je: 3, lente: 3 };
  /* Con Pro no hay tope de pasos: este es solo de seguridad (la pizarra se guarda en el móvil) */
  const PASOS_MAX = 200;
  const esPro = () => plan === "pro";
  function proLimite(txt) {
    ciOpen(
      "Plan Pro",
      `<p>${txt}</p><p>Con el <b>plan Pro</b> todo es <b>ilimitado</b>: vídeo de cámara externa (YouTube, Veo, XbotGo) en el enlace del directo, entrenos en directo, mapa de calor y campograma de tiro, «Mis campos» del mapa, pegar la clasificación de la liga, exportar a Excel, la ficha de cada jugador con todos sus partidos, enlaces del directo antes del partido, anotador del directo (también los tiros de cada jugador), ventanas de cambios, convocatorias, envíos de entrenos, resúmenes de partido y de cada jugador compartidos, vídeos de jugadas, jugadas de la pizarra enviadas por WhatsApp, enlace del equipo (y el esfuerzo de los jugadores), enlace del preparador físico, jugadas guardadas, pizarra limpia, jugadas con todos los pasos que quieras, ejercicios, «Mis ejercicios», dispositivos, jugadores, partidos, entrenamientos y equipos.</p>${precioProHtml()}<div class="stack">${proBtn()}${clubLinkBtn()}</div>`,
    );
    $("infoBody").scrollTop = 0;
    return false;
  }
  /* Envíos del mes (convocatorias y entrenos). Cada convocatoria o entreno distinto cuenta una vez:
     volver a mandar el mismo no gasta otro. Se guarda en el dispositivo. */
  const envKey = () => `mf_envios:${curUser || ""}:${ymd(new Date()).slice(0, 7)}`;
  function envLee() {
    try {
      let x = JSON.parse(localStorage.getItem(envKey()) || "{}");
      return x && typeof x === "object" ? x : {};
    } catch (e) {
      return {};
    }
  }
  const envUsados = (tipo) => (envLee()[tipo] || []).length;
  function envPuede(tipo, clave) {
    if (esPro()) return true;
    let x = envLee(),
      L = x[tipo] || [];
    if (L.includes(clave)) return true;
    if (L.length >= LIM[tipo])
      return proLimite(
        tipo === "pe"
          ? `En el plan gratuito puedes preparar los <b>enlaces del directo antes del partido en ${LIM.pe} partidos al mes</b> y este mes ya los has usado. Puedes sacarlos igual en el Directo, cuando vayas a empezar. El mes que viene vuelves a tener ${LIM.pe}.`
          : tipo === "an"
          ? `En el plan gratuito puedes usar el <b>anotador en ${LIM.an} partidos al mes</b> y este mes ya lo has usado. El mes que viene vuelves a tener ${LIM.an}.`
          : tipo === "lg"
          ? `En el plan gratuito puedes pegar la clasificación o los resultados de tu liga <b>${LIM.lg} días al mes</b> y este mes ya los has usado. Verla y apuntar los resultados a mano es siempre gratis. El mes que viene vuelves a tener ${LIM.lg}.`
          : tipo === "rj"
          ? `En el plan gratuito puedes compartir <b>${LIM.rj} resúmenes de jugador al mes</b> (cada jugador de cada partido cuenta una vez) y este mes ya los has usado. Verlos en la app es siempre gratis. El mes que viene vuelves a tener ${LIM.rj}.`
          : tipo === "rs"
          ? `En el plan gratuito puedes compartir <b>${LIM.rs} resúmenes de partido al mes</b> (o de la temporada) y este mes ya los has usado. Verlos en la app es siempre gratis. El mes que viene vuelves a tener ${LIM.rs}.`
          : tipo === "ext"
          ? `En el plan gratuito puedes poner el vídeo de una <b>cámara externa</b> (YouTube, Veo, XbotGo…) en el enlace del directo en <b>${LIM.ext} partidos o entrenos al mes</b> y este mes ya los has usado. El marcador del enlace y el vídeo del móvil siguen igual. El mes que viene vuelves a tener ${LIM.ext}.`
          : tipo === "sig"
          ? `En el plan gratuito puedes usar <b>«🎯 Seguir la jugada»</b> (la cámara que se acerca y sigue el balón) en <b>${LIM.sig} partidos o entrenos al mes</b> y este mes ya los has usado. Grabar y emitir con todo el campo sigue igual. El mes que viene vuelves a tener ${LIM.sig}.`
          : tipo === "lente"
          ? `En el plan gratuito puedes grabar o emitir con la <b>lente 0,5x</b> (todo el campo con el móvil fijo) en <b>${LIM.lente} partidos o entrenos al mes</b> y este mes ya los has usado. Con «🎯 Seguir la jugada» se pone sola, y la lente normal (1x) es siempre gratis. El mes que viene vuelves a tener ${LIM.lente}.`
          : tipo === "je"
          ? `En el plan gratuito puedes enviar por WhatsApp <b>${LIM.je} jugadas de la pizarra al mes</b> (imagen o vídeo; volver a mandar la misma no gasta) y este mes ya las has usado. <b>Guardarlas en el móvil sigue siendo gratis</b>: luego puedes mandarlas tú desde la galería. El mes que viene vuelves a tener ${LIM.je}.`
          : tipo === "etv"
          ? `En el plan gratuito puedes <b>emitir en directo ${LIM.etv} entrenos al mes</b> y este mes ya los has usado. Grabar el entreno en el móvil sigue siendo gratis. El mes que viene vuelves a tener ${LIM.etv}.`
          : tipo === "cv"
          ? `En el plan gratuito puedes enviar <b>${LIM.cv} convocatorias al mes</b> y este mes ya las has usado. El mes que viene vuelves a tener ${LIM.cv}.`
          : `En el plan gratuito puedes enviar <b>${LIM.tr} entrenos al mes</b> a tus jugadores y este mes ya los has usado. El mes que viene vuelves a tener ${LIM.tr}.`,
      );
    L.push(clave);
    x[tipo] = L;
    try {
      localStorage.setItem(envKey(), JSON.stringify(x));
    } catch (e) {}
    return true;
  }
  const envQuedan = (tipo) =>
    esPro() ? "" : `<p class="muted lim-q">Plan gratuito: te quedan ${Math.max(0, LIM[tipo] - envUsados(tipo))} de ${LIM[tipo]} ${tipo === "cv" ? "convocatorias" : tipo === "rs" ? "resúmenes para compartir" : "envíos de entreno"} este mes. Con Pro, ilimitados.</p>`;

  /* ===== Resumen del partido (v11.13) =====
     Ver un partido terminado sin entrar a editarlo: resultado, goles, minutos de cada jugador,
     cambios, tarjetas y estadísticas. Se puede mandar por WhatsApp (texto o imagen) a quien no
     tenga la app. También el resumen de toda la temporada. Ver es gratis; compartir: 3 al mes
     en gratis (cada partido cuenta una vez), ilimitado con Pro. */
  let rsId = "",
    rsTxt = "";
  const rsFind = (id) => state.matches.find((x) => x.id === id);
  function rsDatos(m) {
    let al = m.alineacion || {},
      E = entries(m),
      ids = E.map((e) => e.id),
      r = al.resultado,
      x = liveRows[m.id],
      ev = x && Array.isArray(x.eventos) ? x.eventos : [],
      tj = mdList(al, "tarjetas").filter((z) => z.pid),
      tarj = (pid) => tj.filter((z) => z.pid === pid),
      js = E.map((e) => ({
        e,
        id: e.id,
        n: dname(e.id),
        min: Number(e.minutes) || 0,
        gol: Math.max(0, Number(e.goals) || 0),
        tit: !!e.starter,
        am: tarj(e.id).filter((z) => z.c !== "r").length,
        ro: tarj(e.id).filter((z) => z.c === "r").length,
      })).sort((a, b) => b.min - a.min || b.tit - a.tit || name(a.id).localeCompare(name(b.id), "es")),
      goles = lvOrden(ev.filter((z) => z.t === "f" || z.t === "c"), Number(x && x.parte_min) || 30).map((z) => ({
        m: Number(z.m) || 0,
        n: z.t === "c" ? (z.n ? lvN(z.n, z.d) : m.rival || "Rival") : z.n ? lvN(z.n, z.d) : teamName(m.modalidad, teamOf(m)),
        riv: z.t === "c",
      })),
      st = ESTP.filter((s) => E.some((e) => stv(e, s[0]) > 0)),
      F = al.faltas || {};
    return {
      al,
      js,
      r,
      res: r ? (r.gf > r.gc ? ["w", "Victoria"] : r.gf < r.gc ? ["l", "Derrota"] : ["d", "Empate"]) : null,
      eq: teamName(m.modalidad, teamOf(m)),
      riv: m.rival || "Rival",
      jor: jorTxt(al),
      cap: al.capitan && ids.includes(al.capitan) ? al.capitan : "",
      gk: E.length ? gkOf(al, ids) : "",
      goles,
      cb: mdList(al, "cambios")
        .filter((z) => z.sale || z.entra)
        .slice()
        .sort((a, b) => (Number(a.m) || 0) - (Number(b.m) || 0)),
      tj: tj.slice().sort((a, b) => (Number(a.m) || 0) - (Number(b.m) || 0)),
      cbR: mdList(al, "cambiosR").filter((z) => z.sale || z.entra),
      tjR: mdList(al, "tarjetasR").filter((z) => z.d || z.n),
      tirR: Number((al.estR || {}).tir) || 0,
      st,
      fal: ["n1", "r1", "n2", "r2"].some((k) => Number(F[k]) > 0) ? F : null,
    };
  }
  const rsMin = (z) => (z.ds ? "Desc." : z.m === "" || z.m == null ? "" : (Number(z.m) || 0) + "'");
  function rsTexto(m) {
    let d = rsDatos(m),
      L = [],
      tag = (j) => (j.id === d.cap ? " (C)" : "") + (j.id === d.gk ? " (POR)" : "");
    L.push(`⚽ *${d.eq} ${d.r ? d.r.gf + " - " + d.r.gc : "vs"} ${d.riv}*`);
    L.push(`${MN(m.modalidad)}${d.jor ? " · " + d.jor : ""} · ${fmtDate(m.fecha)}${d.res ? " · " + d.res[1] : ""}`);
    if (d.goles.length) {
      L.push("", "*Goles*");
      d.goles.forEach((g) => L.push(`${g.m}' ${g.riv && g.n !== d.riv ? "(" + d.riv + ") " : ""}${g.n}`));
    } else if (d.js.some((j) => j.gol)) {
      L.push("", "*Goles*");
      d.js.filter((j) => j.gol).forEach((j) => L.push(`${j.n}${j.gol > 1 ? " x" + j.gol : ""}`));
    }
    if (d.js.length) {
      L.push("", "*Minutos jugados*");
      d.js.forEach((j) =>
        L.push(
          `${j.tit ? "⭐ " : ""}${j.n}${tag(j)}: ${j.min}'${j.gol ? " " + "⚽".repeat(Math.max(0, Math.min(j.gol, 5))) : ""}${j.am ? " " + "🟨".repeat(Math.min(j.am, 2)) : ""}${j.ro ? " 🟥" : ""}`,
        ),
      );
      L.push("⭐ = titular");
    }
    if (d.cb.length) {
      L.push("", "*Cambios*");
      d.cb.forEach((z) => L.push(`${rsMin(z)} ▲ ${z.entra ? name(z.entra) : "—"} ▼ ${z.sale ? name(z.sale) : "—"}`));
    }
    if (d.tj.length) {
      L.push("", "*Tarjetas*");
      d.tj.forEach((z) => L.push(`${z.c === "r" ? "🟥" : "🟨"} ${rsMin(z)} ${name(z.pid)}`));
    }
    if (d.st.length) {
      L.push("", "*Estadísticas*");
      d.js.forEach((j) => {
        let v = d.st.filter((s) => stv(j.e, s[0]) > 0).map((s) => `${stv(j.e, s[0])} ${s[2].toLowerCase()}`);
        if (v.length) L.push(`${name(j.id)}: ${v.join(", ")}`);
      });
    }
    if (d.fal) L.push("", `*Faltas acumuladas*: nuestras ${Number(d.fal.n1) || 0} + ${Number(d.fal.n2) || 0} · rival ${Number(d.fal.r1) || 0} + ${Number(d.fal.r2) || 0}`);
    if (d.tirR || d.cbR.length || d.tjR.length) {
      L.push("", `*${d.riv}*`);
      if (d.tirR) L.push(`Tiros: ${d.tirR}`);
      d.tjR.forEach((z) => L.push(`${z.c === "r" ? "🟥" : "🟨"} ${rsMin(z)} ${lvN(z.n, z.d)}`));
      if (d.cbR.length) L.push(`Cambios: ${d.cbR.length}`);
    }
    L.push("", "Hecho con Mi Fútbol JV32 · app.monetizaplus.com");
    return L.join("\n");
  }
  function rsHtml(m) {
    let d = rsDatos(m),
      tag = (j) => (j.id === d.cap ? ' <abbr class="rs-tag" title="Capitán">C</abbr>' : "") + (j.id === d.gk ? ' <abbr class="rs-tag" title="Portero">POR</abbr>' : ""),
      cards = (j) => `${j.am ? '<i class="tj a" aria-label="Amarilla"></i>'.repeat(Math.min(j.am, 2)) : ""}${j.ro ? '<i class="tj r" aria-label="Roja"></i>' : ""}`,
      sec = (t, h) => (h ? `<h3 class="ci-h3">${t}</h3>${h}` : ""),
      li = (L) => (L.length ? `<ul class="rs-l">${L.map((z) => `<li>${z}</li>`).join("")}</ul>` : "");
    let head = `<div class="rs-sc ${d.res ? d.res[0] : ""}"><div class="rs-eq"><b>${esc(d.eq)}</b><span>${esc(d.riv)}</span></div><div class="rs-n">${d.r ? `${d.r.gf}<i>-</i>${d.r.gc}` : "–"}</div></div><p class="muted rs-m">${esc(MN(m.modalidad))}${d.jor ? ` · <b>${esc(d.jor)}</b>` : ""} · ${esc(fmtDate(m.fecha))}${d.res ? ` · <span class="res ${d.res[0]}">${d.res[1]}</span>` : " · sin resultado"}</p>`;
    let goles = d.goles.length
      ? li(d.goles.map((g) => `<b>${g.m}'</b> ⚽ ${esc(g.n)}${g.riv && g.n !== d.riv ? ` <small class="muted">${esc(d.riv)}</small>` : ""}`))
      : li(d.js.filter((j) => j.gol).map((j) => `⚽ ${esc(j.n)}${j.gol > 1 ? ` <b>x${j.gol}</b>` : ""}`));
    let mins = d.js.length
      ? `<div class="mdst rs-t"><table><thead><tr><th scope="col">Jugador</th><th scope="col">Min.</th><th scope="col">Goles</th><th scope="col">Tarj.</th></tr></thead><tbody>${d.js
          .map((j) => `<tr><th scope="row">${j.tit ? '<span class="rs-tit" title="Titular">★</span>' : ""}${esc(j.n)}${tag(j)}</th><td>${j.min}'</td><td>${j.gol || ""}</td><td>${cards(j)}</td></tr>`)
          .join("")}</tbody></table></div><p class="hint">★ = titular. Los minutos salen del Directo o de lo que pusieras al editar el partido.</p>`
      : '<p class="muted">Este partido no tiene convocados.</p>';
    let est = d.st.length
      ? `<div class="mdst rs-t"><table><thead><tr><th scope="col">Jugador</th>${d.st.map((s) => `<th scope="col" title="${s[2]}">${s[3]}</th>`).join("")}</tr></thead><tbody>${d.js
          .filter((j) => d.st.some((s) => stv(j.e, s[0]) > 0))
          .map((j) => `<tr><th scope="row">${esc(j.n)}</th>${d.st.map((s) => `<td>${stv(j.e, s[0]) || ""}</td>`).join("")}</tr>`)
          .join("")}</tbody></table></div>`
      : "";
    let cb = li(d.cb.map((z) => `<b>${rsMin(z)}</b> <span class="rs-in">▲ ${esc(z.entra ? dname(z.entra) : "—")}</span> <span class="rs-out">▼ ${esc(z.sale ? dname(z.sale) : "—")}</span>`)),
      tj = li(d.tj.map((z) => `<b>${rsMin(z)}</b> <i class="tj ${z.c === "r" ? "r" : "a"}"></i> ${esc(dname(z.pid))}`)),
      fal = d.fal ? `<p>Nuestras: <b>${Number(d.fal.n1) || 0}</b> (1ª) + <b>${Number(d.fal.n2) || 0}</b> (2ª) · Rival: <b>${Number(d.fal.r1) || 0}</b> + <b>${Number(d.fal.r2) || 0}</b></p>` : "",
      riv = [d.tirR ? `Tiros: <b>${d.tirR}</b>` : "", ...d.tjR.map((z) => `<b>${rsMin(z)}</b> <i class="tj ${z.c === "r" ? "r" : "a"}"></i> ${esc(lvN(z.n, z.d))}`), ...d.cbR.map((z) => `<b>${rsMin(z)}</b> 🔄 ▲ ${esc(z.entra || "—")} ▼ ${esc(z.sale || "—")}`)].filter(Boolean);
    return `${head}${sec("Goles", goles)}${sec("Minutos jugados", mins)}${sec("Estadísticas de cada jugador", est)}${(() => {
      let L = entries(m).flatMap(locDe);
      return L.length ? mapasHtml(m.modalidad, L, "el equipo") : "";
    })()}${sec("Cambios", cb)}${sec("Tarjetas", tj)}${sec("Faltas acumuladas", fal)}${sec(esc(d.riv) + " (rival)", li(riv))}${rjLista(m)}<h3 class="ci-h3">Compartir</h3><p class="muted">Mándalo a quien quieras aunque no tenga la app: le llega como mensaje o como imagen y le queda guardado en el chat.</p>${envQuedan("rs")}<div class="stack"><a class="primary" data-rsx="wa" href="https://wa.me/?text=${encodeURIComponent(rsTexto(m))}" target="_blank" rel="noopener">${ic("share", 20)}Enviar por WhatsApp</a><button type="button" class="secondary" data-rsx="img">${ic("image", 20)}Imagen del resumen</button>${navigator.share ? '<button type="button" class="secondary" data-rsx="share">Compartir…</button>' : ""}<button type="button" class="secondary" data-rsx="copiar">Copiar el texto</button>${viendo ? "" : `<button type="button" class="secondary" data-rsx="edit">${ic("pencil", 20)}Editar el partido</button>`}</div>`;
  }
  function rsAbre(id) {
    let m = rsFind(id);
    if (!m) return;
    rsId = id;
    rsTxt = rsTexto(m);
    ciOpen(`Resumen · ${m.rival || "Partido"}`, rsHtml(m));
    $("infoBody").scrollTop = 0;
  }
  /* Resumen de toda la temporada (equipo actual): resultados y minutos/goles de cada jugador */
  function tmpTexto() {
    let gs = games().slice().sort((a, b) => a.fecha.localeCompare(b.fecha)),
      rs = gs.filter((m) => m.alineacion && m.alineacion.resultado),
      R = (m) => m.alineacion.resultado,
      W = rs.filter((m) => R(m).gf > R(m).gc).length,
      Lo = rs.filter((m) => R(m).gf < R(m).gc).length,
      GF = rs.reduce((s, m) => s + R(m).gf, 0),
      GC = rs.reduce((s, m) => s + R(m).gc, 0),
      L = [`📋 *${teamName()} · ${MN()}*`, `Temporada hasta el ${fmtDate(ymd(new Date()))}`];
    L.push(`${gs.length} partidos${rs.length ? ` · ${W}V ${rs.length - W - Lo}E ${Lo}D · goles ${GF}-${GC}` : ""}`);
    if (gs.length) {
      L.push("", "*Partidos*");
      gs.forEach((m) => {
        let r = m.alineacion && m.alineacion.resultado,
          k = r ? (r.gf > r.gc ? "✅" : r.gf < r.gc ? "❌" : "➖") : "·";
        let jt = jorTxt(m.alineacion);
        L.push(`${k} ${fmtDate(m.fecha)}${jt ? " · " + jt : ""} · ${m.rival || "Rival"}${r ? " " + r.gf + "-" + r.gc : ""}`);
      });
    }
    let J = roster()
      .map((p) => ({ p, t: totals(p.id) }))
      .filter((x) => x.t.games)
      .sort((a, b) => b.t.minutes - a.t.minutes || b.t.goals - a.t.goals || a.p.nombre.localeCompare(b.p.nombre, "es"));
    if (J.length) {
      L.push("", "*Jugadores* (partidos · minutos · goles)");
      J.forEach((x) =>
        L.push(`${dname(x.p.id)}: ${x.t.games} · ${x.t.minutes}' · ${x.t.goals} ⚽${x.t.amarillas ? " · " + x.t.amarillas + " 🟨" : ""}${x.t.rojas ? " · " + x.t.rojas + " 🟥" : ""}`),
      );
    }
    L.push("", "Hecho con Mi Fútbol JV32 · app.monetizaplus.com");
    return L.join("\n");
  }
  function tmpAbre() {
    if (!games().length) return note("Todavía no hay partidos en este equipo.");
    rsId = "tmp:" + state.mode + ":" + curTeam();
    rsTxt = tmpTexto();
    ciOpen(
      "Resumen de la temporada",
      `<p class="muted">Todos los partidos de <b>${esc(teamName())}</b> y los minutos y goles de cada jugador. Mándalo cuando quieras para que quien no tenga la app lleve el registro.</p>${envQuedan("rs")}<pre class="cv-txt">${esc(rsTxt)}</pre><div class="stack"><a class="primary" data-rsx="wa" href="https://wa.me/?text=${encodeURIComponent(rsTxt)}" target="_blank" rel="noopener">${ic("share", 20)}Enviar por WhatsApp</a>${navigator.share ? '<button type="button" class="secondary" data-rsx="share">Compartir…</button>' : ""}<button type="button" class="secondary" data-rsx="copiar">Copiar el texto</button></div>`,
    );
    $("infoBody").scrollTop = 0;
  }
  /* Imagen del resumen (1080 de ancho, el alto según los jugadores) */
  async function rsImagen(m) {
    let d = rsDatos(m);
    try {
      await Promise.all([document.fonts.load('800 40px "Barlow Condensed"'), document.fonts.load('700 30px "Barlow Condensed"'), document.fonts.load('600 30px "Barlow Condensed"')]);
    } catch (e) {}
    const W = 1080,
      ff = '"Barlow Condensed","Arial Narrow",Impact,system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif',
      INK = "#f1f7ea",
      LIME = "#2be36a",
      MUT = "#a3bdad",
      RC = { w: "#4ade80", d: "#fbbf24", l: "#fb7185" },
      sv = (j, k) => (k === "tir" ? stv(j.e, "tp") + stv(j.e, "tf") : stv(j.e, k)),
      cols = [["min", "MIN"], ["gol", "GOLES"]].concat(
        [["asi", "ASIST."], ["tir", "TIROS"], ["rob", "ROBOS"], ["par", "PARADAS"], ["per", "PÉRD."], ["fal", "FALTAS"]].filter((c) => d.js.some((j) => sv(j, c[0]) > 0)).slice(0, 5),
      ),
      golTxt = d.goles.length
        ? d.goles.map((g) => `${g.m}' ${g.n}`)
        : d.js.filter((j) => j.gol).map((j) => j.n + (j.gol > 1 ? " x" + j.gol : "")),
      RH = 62,
      H = 520 + (golTxt.length ? 70 + Math.ceil(golTxt.length / 2) * 44 : 0) + 90 + Math.max(1, d.js.length) * RH + 130;
    const cv = document.createElement("canvas");
    cv.width = W;
    cv.height = H;
    const g = cv.getContext("2d");
    g.fillStyle = "#050f0a";
    g.fillRect(0, 0, W, H);
    let gr = g.createRadialGradient(W * 0.9, 0, 0, W * 0.9, 0, 1000);
    gr.addColorStop(0, "#173b2a");
    gr.addColorStop(1, "#050f0a");
    g.fillStyle = gr;
    g.fillRect(0, 0, W, H);
    let logo = await new Promise((res) => {
      let u = getComputedStyle(document.documentElement).getPropertyValue("--logo").trim().replace(/^url\(["']?/, "").replace(/["']?\)$/, "");
      if (!u) return res(null);
      let im = new Image();
      im.onload = () => res(im);
      im.onerror = () => res(null);
      im.src = u;
    });
    if (logo) g.drawImage(logo, 70, 40, 80, 80);
    g.textAlign = "left";
    g.fillStyle = INK;
    g.font = `800 46px ${ff}`;
    g.fillText("MI FÚTBOL", 170, 98);
    let mw = g.measureText("MI FÚTBOL ").width;
    g.fillStyle = LIME;
    g.fillText("JV32", 170 + mw, 98);
    g.fillStyle = MUT;
    g.font = `600 34px ${ff}`;
    g.textAlign = "right";
    g.fillText(`RESUMEN · ${(jorTxt(m.alineacion) || MN(m.modalidad)).toUpperCase()} · ${fmtDate(m.fecha)}`, W - 70, 96);
    /* Marcador */
    g.textAlign = "center";
    g.fillStyle = INK;
    g.font = `800 56px ${ff}`;
    g.fillText(clipTxt(g, d.eq.toUpperCase(), 380), 250, 250);
    g.fillText(clipTxt(g, d.riv.toUpperCase(), 380), W - 250, 250);
    g.font = `800 150px ${ff}`;
    g.fillStyle = d.res ? RC[d.res[0]] : INK;
    g.fillText(d.r ? `${d.r.gf}-${d.r.gc}` : "–", W / 2, 290);
    if (d.res) {
      g.font = `700 38px ${ff}`;
      g.fillText(d.res[1].toUpperCase(), W / 2, 350);
    }
    let y = 430;
    g.strokeStyle = "rgba(43,227,106,.35)";
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(70, y);
    g.lineTo(W - 70, y);
    g.stroke();
    if (golTxt.length) {
      y += 60;
      g.textAlign = "left";
      g.fillStyle = LIME;
      g.font = `800 40px ${ff}`;
      g.fillText("GOLES", 70, y);
      g.fillStyle = INK;
      g.font = `600 34px ${ff}`;
      golTxt.forEach((t, i) => {
        if (i % 2 === 0) y += 44;
        g.fillText("⚽ " + clipTxt(g, t, 420), i % 2 ? W / 2 + 10 : 70, y);
      });
      y += 30;
    }
    /* Tabla de minutos */
    y += 70;
    let cx = (i) => W - 70 - (cols.length - 1 - i) * 100 - 50;
    g.font = `700 26px ${ff}`;
    g.fillStyle = MUT;
    g.textAlign = "left";
    g.fillText("JUGADOR", 70, y);
    g.textAlign = "center";
    cols.forEach((c, i) => g.fillText(c[1], cx(i), y));
    y += 18;
    d.js.forEach((j, n) => {
      if (n % 2 === 0) {
        g.fillStyle = "rgba(255,255,255,.04)";
        g.fillRect(56, y, W - 112, RH);
      }
      let by = y + RH / 2 + 12;
      g.textAlign = "left";
      g.fillStyle = j.tit ? LIME : MUT;
      g.font = `800 30px ${ff}`;
      g.fillText(j.tit ? "★" : "·", 72, by);
      g.fillStyle = INK;
      g.font = `600 34px ${ff}`;
      let nm = j.n + (j.id === d.cap ? " (C)" : "");
      g.fillText(clipTxt(g, nm, cx(0) - 60 - 110 - (j.am || j.ro ? 60 : 0)), 110, by);
      let tw = Math.min(g.measureText(nm).width, cx(0) - 60 - 110 - (j.am || j.ro ? 60 : 0));
      [...Array(Math.min(j.am, 2)).fill("#fbbf24"), ...(j.ro ? ["#ef4444"] : [])].forEach((c, k) => {
        g.fillStyle = c;
        g.fillRect(110 + tw + 14 + k * 24, by - 30, 18, 26);
      });
      g.textAlign = "center";
      cols.forEach((c, i) => {
        let v = c[0] === "min" ? j.min + "'" : c[0] === "gol" ? j.gol || "" : sv(j, c[0]) || "";
        g.fillStyle = c[0] === "gol" && j.gol ? LIME : INK;
        g.font = `${c[0] === "min" ? 800 : 700} 34px ${ff}`;
        g.fillText(String(v), cx(i), by);
      });
      y += RH;
    });
    if (!d.js.length) {
      g.textAlign = "left";
      g.fillStyle = MUT;
      g.font = `600 32px ${ff}`;
      g.fillText("Sin convocados", 70, y + 44);
    }
    g.textAlign = "left";
    g.fillStyle = MUT;
    g.font = `600 26px ${ff}`;
    g.fillText("★ titular", 70, H - 50);
    g.textAlign = "right";
    g.fillText("app.monetizaplus.com", W - 70, H - 50);
    return cv;
  }
  async function rsImgExport(m) {
    note("Preparando imagen…", true);
    let cv = await rsImagen(m),
      blob = await new Promise((r) => cv.toBlob(r, "image/png")),
      slug = String(m.rival || "partido")
        .normalize("NFD")
        .replace(/[̀-ͯ]/g, "")
        .replace(/[^a-z0-9]+/gi, "-")
        .replace(/^-|-$/g, "")
        .toLowerCase(),
      fname = `resumen-${MFN(m.modalidad)}-${slug || "partido"}-${m.fecha || ""}.png`,
      file = new File([blob], fname, { type: "image/png" });
    note("");
    if (navigator.canShare && navigator.canShare({ files: [file] }) && window.matchMedia("(pointer:coarse)").matches) {
      try {
        await navigator.share({ files: [file], title: "Resumen del partido" });
        return;
      } catch (e) {
        if (e && e.name === "AbortError") return;
      }
    }
    let a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = fname;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    note("Imagen descargada.", true);
  }
  /* ===== Resumen de cada jugador en un partido (v11.34) =====
     Desde el resumen del partido o desde la ficha del jugador (partido a partido): una tarjeta solo
     con lo de ese jugador (minutos, goles con su minuto, asistencias, tiros, robos, pérdidas,
     paradas, faltas, tarjetas, titular/capitán/portero, cuándo entró o salió y su mapa de calor)
     para mandarla a su familia por WhatsApp o como imagen. Verla es gratis; compartir: LIM.rj
     al mes en gratis (cada jugador de cada partido cuenta una vez), ilimitado con Pro. */
  let rjId = "",
    rjTxt = "";
  function rjDatos(m, pid) {
    let d = rsDatos(m),
      j = d.js.find((z) => z.id === pid);
    if (!j) return null;
    let x = liveRows[m.id],
      ev = x && Array.isArray(x.eventos) ? x.eventos : [],
      p = state.players.find((z) => z.id === pid),
      e = j.e,
      entra = d.cb.filter((z) => z.entra === pid).map(rsMin).filter(Boolean),
      sale = d.cb.filter((z) => z.sale === pid).map(rsMin).filter(Boolean);
    return {
      d,
      j,
      p,
      n: name(pid),
      dor: dorsal(p),
      gm: ev
        .filter((z) => z.t === "f" && z.pid === pid)
        .map((z) => Number(z.m) || 0)
        .sort((a, b) => a - b),
      tj: d.tj.filter((z) => z.pid === pid),
      cap: d.cap === pid,
      gk: d.gk === pid,
      entra,
      sale,
      asi: stv(e, "asi"),
      tp: stv(e, "tp"),
      tf: stv(e, "tf"),
      rob: stv(e, "rob"),
      per: stv(e, "per"),
      par: stv(e, "par"),
      fal: stv(e, "fal"),
      loc: locDe(e),
    };
  }
  const rjRol = (r) => [r.j.tit ? "Titular" : "Suplente", r.cap ? "Capitán" : "", r.gk ? "Portero" : ""].filter(Boolean),
    rjEntSal = (r) => [r.entra.length ? "entró " + r.entra.join(", ") : "", r.sale.length ? "salió " + r.sale.join(", ") : ""].filter(Boolean).join(" · ");
  function rjTexto(m, pid) {
    let r = rjDatos(m, pid);
    if (!r) return "";
    let d = r.d,
      tir = r.tp + r.tf,
      L = [`⚽ *Resumen de ${r.n}*${r.dor ? " (" + r.dor + ")" : ""}`, `${d.eq} ${d.r ? d.r.gf + " - " + d.r.gc : "vs"} ${d.riv}${d.res ? " · " + d.res[1] : ""}`, `${MN(m.modalidad)}${d.jor ? " · " + d.jor : ""} · ${fmtDate(m.fecha)}`, ""];
    L.push(`${r.j.tit ? "⭐ " : ""}${rjRol(r).join(" · ")}`);
    L.push(`⏱️ ${r.j.min} minutos${rjEntSal(r) ? " (" + rjEntSal(r) + ")" : ""}`);
    if (r.j.gol) L.push(`⚽ Goles: ${r.j.gol}${r.gm.length ? " (" + r.gm.map((n) => n + "'").join(", ") + ")" : ""}`);
    if (r.asi) L.push(`🅰️ Asistencias: ${r.asi}`);
    if (tir) L.push(`🎯 Tiros: ${tir}${r.tp ? " (" + r.tp + " a puerta)" : ""}`);
    if (r.rob) L.push(`🛡️ Robos: ${r.rob}`);
    if (r.per) L.push(`↩️ Pérdidas: ${r.per}`);
    if (r.par) L.push(`🧤 Paradas: ${r.par}`);
    if (r.fal) L.push(`✋ Faltas: ${r.fal}`);
    r.tj.forEach((z) => L.push(`${z.c === "r" ? "🟥 Roja" : "🟨 Amarilla"}${rsMin(z) ? " " + rsMin(z) : ""}`));
    L.push("", "Hecho con Mi Fútbol JV32 · app.monetizaplus.com");
    return L.join("\n");
  }
  function rjHtml(m, pid) {
    let r = rjDatos(m, pid);
    if (!r) return '<p class="muted">Este jugador no está convocado en este partido.</p>';
    let d = r.d,
      tir = r.tp + r.tf,
      tile = (a, b, s) => `<div class="stat"><small>${a}</small><b>${b}</b>${s ? `<small class="rj-s">${s}</small>` : ""}</div>`,
      T = [
        ["Minutos", r.j.min + "'", rjEntSal(r)],
        ["Goles", r.j.gol, r.gm.map((n) => n + "'").join(" · ")],
        ["Asistencias", r.asi],
        ["Tiros", tir, tir ? r.tp + " a puerta" : ""],
        ["Robos", r.rob],
        ["Pérdidas", r.per],
      ];
    if (r.par || r.gk) T.push(["Paradas", r.par]);
    if (r.fal) T.push(["Faltas", r.fal]);
    if (r.tj.length) T.push(["Tarjetas", r.tj.map((z) => `<i class="tj ${z.c === "r" ? "r" : "a"}"></i>`).join(" "), r.tj.map(rsMin).filter(Boolean).join(" · ")]);
    let cab = `<div class="fi-cab">${r.p ? avatar(r.p) : ""}<div><b class="fi-nom">${r.dor ? `<span class="dor">${r.dor}</span>` : ""}${esc(r.n)}</b><p class="muted">${rjRol(r)
      .map((t) => `<b>${t}</b>`)
      .join(" · ")}</p></div></div><div class="rs-sc rj-sc ${d.res ? d.res[0] : ""}"><div class="rs-eq"><b>${esc(d.eq)}</b><span>${esc(d.riv)}</span></div><div class="rs-n">${d.r ? `${d.r.gf}<i>-</i>${d.r.gc}` : "–"}</div></div><p class="muted rs-m">${esc(MN(m.modalidad))}${d.jor ? ` · <b>${esc(d.jor)}</b>` : ""} · ${esc(fmtDate(m.fecha))}${d.res ? ` · <span class="res ${d.res[0]}">${d.res[1]}</span>` : ""}</p>`;
    let st = `<div class="tstats fi-st rj-st">${T.map((x) => tile(x[0], x[1], x[2])).join("")}</div>`;
    let mp = r.loc.length ? mapasHtml(m.modalidad, r.loc, r.n) : "";
    return `${cab}${st}${mp}<h3 class="ci-h3">Compartir con su familia</h3><p class="muted">Solo sale lo de <b>${esc(r.n)}</b> en este partido. Mándalo por WhatsApp o como imagen aunque no tengan la app.</p><div id="rjPrev" class="rj-prev" aria-hidden="true"></div>${rjQuedan()}<div class="stack"><a class="primary" data-rjx="wa" href="https://wa.me/?text=${encodeURIComponent(rjTexto(m, pid))}" target="_blank" rel="noopener">${ic("share", 20)}Enviar por WhatsApp</a><button type="button" class="secondary" data-rjx="img">${ic("image", 20)}Imagen del jugador</button>${navigator.share ? '<button type="button" class="secondary" data-rjx="share">Compartir…</button>' : ""}<button type="button" class="secondary" data-rjx="copiar">Copiar el texto</button><button type="button" class="secondary" data-rs="${m.id}">${ic("chart", 20)}Resumen de todo el partido</button>${r.p ? `<button type="button" class="secondary" data-ficha="${pid}">Ficha de ${esc(r.n)}</button>` : ""}</div>`;
  }
  const rjQuedan = () => (esPro() ? "" : `<p class="muted lim-q">Plan gratuito: te quedan ${Math.max(0, LIM.rj - envUsados("rj"))} de ${LIM.rj} resúmenes de jugador para compartir este mes. Con Pro, ilimitados.</p>`);
  /* Lista de convocados dentro del resumen del partido para abrir el de cada uno */
  function rjLista(m) {
    let d = rsDatos(m);
    if (!d.js.length) return "";
    return `<h3 class="ci-h3">Resumen de cada jugador</h3><p class="muted">Toca un jugador para ver y mandar solo lo suyo (por ejemplo, a su familia).</p><div class="rj-l">${d.js
      .map((j) => {
        let dr = dorsal(state.players.find((p) => p.id === j.id));
        return `<button type="button" class="rj-b" data-rj="${m.id}|${j.id}">${dr ? `<span class="dor">${dr}</span>` : ""}${esc(name(j.id))}<small>${j.min}'${j.gol ? " · ⚽" + (j.gol > 1 ? j.gol : "") : ""}</small></button>`;
      })
      .join("")}</div>`;
  }
  function rjAbre(mid, pid) {
    let m = rsFind(mid);
    if (!m || !entries(m).some((e) => e.id === pid)) return;
    rjId = mid + "|" + pid;
    rjTxt = rjTexto(m, pid);
    ciOpen("Resumen de " + name(pid), rjHtml(m, pid));
    $("infoBody").scrollTop = 0;
    /* Vista previa de la imagen (la misma que se descarga) */
    let id = rjId;
    rjImagen(m, pid)
      .then((cv) => {
        let w = $("rjPrev");
        if (!w || rjId !== id) return;
        let im = new Image();
        im.alt = "";
        im.src = cv.toDataURL("image/jpeg", 0.8);
        w.appendChild(im);
      })
      .catch(() => {});
  }
  /* Campo dibujado en el canvas (mismas medidas que campoSvg), con el mapa de calor y los tiros */
  function rjCampo(g, mod, L, x0, y0, fw) {
    let c = campoDe(mod),
      k = fw / c.w,
      fh = c.h * k,
      X = (v) => x0 + v * k,
      Y = (v) => y0 + v * k,
      cy = c.h / 2,
      pt = c.pt / 2,
      s = c.w / 105;
    g.save();
    /* Mismo aspecto que el mapa de calor de la app: césped a rayas y manchas azul → verde */
    let nr = c.sala ? 10 : 20;
    g.fillStyle = "#3f8f2c";
    g.fillRect(x0, y0, fw, fh);
    g.fillStyle = "rgba(0,0,0,.1)";
    for (let i = 0; i < nr; i += 2) g.fillRect(x0 + (fw / nr) * i, y0, fw / nr, fh);
    let hc = L.length ? mcDensidad(mod, L) : null;
    if (hc) {
      g.imageSmoothingEnabled = true;
      g.drawImage(hc, x0, y0, fw, fh);
    }
    g.strokeStyle = "rgba(255,255,255,.75)";
    g.lineWidth = Math.max(2, 0.3 * k);
    g.strokeRect(x0, y0, fw, fh);
    g.beginPath();
    g.moveTo(X(c.w / 2), y0);
    g.lineTo(X(c.w / 2), y0 + fh);
    g.stroke();
    g.beginPath();
    g.arc(X(c.w / 2), Y(cy), c.cc * k, 0, Math.PI * 2);
    g.stroke();
    [0, 1].forEach((lado) => {
      let XX = (v) => X(lado ? c.w - v : v);
      if (c.sala) {
        g.beginPath();
        if (!lado) {
          g.arc(XX(0), Y(cy - pt), 6 * k, -Math.PI / 2, 0);
          g.lineTo(XX(6), Y(cy + pt));
          g.arc(XX(0), Y(cy + pt), 6 * k, 0, Math.PI / 2);
        } else {
          g.arc(XX(0), Y(cy - pt), 6 * k, -Math.PI / 2, -Math.PI, true);
          g.lineTo(XX(6), Y(cy + pt));
          g.arc(XX(0), Y(cy + pt), 6 * k, Math.PI, Math.PI / 2, true);
        }
        g.stroke();
      } else {
        [c.ar, c.ap].forEach((a) => g.strokeRect(lado ? X(c.w - a[0]) : X(0), Y(cy - a[1] / 2), a[0] * k, a[1] * k));
      }
      g.fillStyle = "rgba(255,255,255,.85)";
      let gd = Math.max(6, 1.6 * s * k);
      g.fillRect(lado ? X(c.w) : X(0) - gd, Y(cy - pt), gd, c.pt * k);
    });
    let P = (z) => [X((z[1] / 100) * c.w), Y((z[2] / 100) * c.h)];
    let rr2 = Math.max(9, 1.3 * s * k);
    L.forEach((z) => {
      let p = P(z);
      if (TIRO_K.includes(z[0])) {
        g.beginPath();
        g.arc(p[0], p[1], rr2, 0, Math.PI * 2);
        if (z[0] === "tf") {
          g.lineWidth = 4;
          g.strokeStyle = "#fb7185";
          g.stroke();
        } else {
          g.fillStyle = z[0] === "gol" ? "#2be36a" : "#fbbf24";
          g.fill();
          g.lineWidth = 3;
          g.strokeStyle = "#04140b";
          g.stroke();
        }
      }
    });
    g.restore();
    return fh;
  }
  /* Imagen del jugador (1080 de ancho) */
  async function rjImagen(m, pid) {
    let r = rjDatos(m, pid);
    if (!r) throw new Error("Este jugador no está en el partido.");
    let d = r.d;
    try {
      await Promise.all([document.fonts.load('800 40px "Barlow Condensed"'), document.fonts.load('700 30px "Barlow Condensed"'), document.fonts.load('600 30px "Barlow Condensed"')]);
    } catch (e) {}
    const W = 1080,
      ff = '"Barlow Condensed","Arial Narrow",Impact,system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif',
      INK = "#f1f7ea",
      LIME = "#2be36a",
      MUT = "#a3bdad",
      RC = { w: "#4ade80", d: "#fbbf24", l: "#fb7185" },
      tir = r.tp + r.tf,
      T = [
        ["MINUTOS", r.j.min + "'", rjEntSal(r)],
        ["GOLES", r.j.gol, r.gm.map((n) => n + "'").join(" · ")],
        ["ASISTENCIAS", r.asi, ""],
        ["TIROS", tir, tir ? r.tp + " a puerta" : ""],
        ["ROBOS", r.rob, ""],
        ["PÉRDIDAS", r.per, ""],
      ];
    if (r.par || r.gk) T.push(["PARADAS", r.par, ""]);
    if (r.fal) T.push(["FALTAS", r.fal, ""]);
    if (r.tj.length) T.push(["TARJETAS", "", r.tj.map(rsMin).filter(Boolean).join(" · "), r.tj]);
    const c = campoDe(m.modalidad),
      FW = 940,
      FH = r.loc.length ? (c.h / c.w) * FW : 0,
      TH = 190,
      filas = Math.ceil(T.length / 3),
      H = 640 + filas * (TH + 24) + (r.loc.length ? 110 + FH + 70 : 0) + 120;
    const cv = document.createElement("canvas");
    cv.width = W;
    cv.height = H;
    const g = cv.getContext("2d");
    g.fillStyle = "#050f0a";
    g.fillRect(0, 0, W, H);
    let gr = g.createRadialGradient(W * 0.9, 0, 0, W * 0.9, 0, 1100);
    gr.addColorStop(0, "#173b2a");
    gr.addColorStop(1, "#050f0a");
    g.fillStyle = gr;
    g.fillRect(0, 0, W, H);
    let logo = await new Promise((res) => {
      let u = getComputedStyle(document.documentElement).getPropertyValue("--logo").trim().replace(/^url\(["']?/, "").replace(/["']?\)$/, "");
      if (!u) return res(null);
      let im = new Image();
      im.onload = () => res(im);
      im.onerror = () => res(null);
      im.src = u;
    });
    if (logo) g.drawImage(logo, 70, 40, 80, 80);
    g.textAlign = "left";
    g.fillStyle = INK;
    g.font = `800 46px ${ff}`;
    g.fillText("MI FÚTBOL", 170, 98);
    let mw = g.measureText("MI FÚTBOL ").width;
    g.fillStyle = LIME;
    g.fillText("JV32", 170 + mw, 98);
    g.fillStyle = MUT;
    g.font = `600 34px ${ff}`;
    g.textAlign = "right";
    g.fillText("RESUMEN DEL JUGADOR", W - 70, 96);
    /* Jugador */
    let y = 250;
    g.fillStyle = LIME;
    g.beginPath();
    g.arc(160, y - 20, 90, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "#04140b";
    g.textAlign = "center";
    g.font = `800 ${r.dor ? 104 : 90}px ${ff}`;
    g.fillText(r.dor || (r.n.trim()[0] || "?").toUpperCase(), 160, y + 16);
    g.textAlign = "left";
    g.fillStyle = INK;
    g.font = `800 86px ${ff}`;
    g.fillText(clipTxt(g, r.n.toUpperCase(), W - 70 - 290), 290, y - 4);
    let bx = 290;
    g.font = `700 30px ${ff}`;
    rjRol(r).forEach((t, i) => {
      let tw = g.measureText(t.toUpperCase()).width + 36;
      rr(g, bx, y + 22, tw, 48, 24);
      g.fillStyle = i === 0 && r.j.tit ? LIME : "rgba(255,255,255,.12)";
      g.fill();
      g.fillStyle = i === 0 && r.j.tit ? "#04140b" : INK;
      g.fillText(t.toUpperCase(), bx + 18, y + 57);
      bx += tw + 14;
    });
    /* Partido */
    y = 400;
    rr(g, 56, y, W - 112, 150, 28);
    g.fillStyle = "rgba(255,255,255,.05)";
    g.fill();
    g.textAlign = "center";
    g.font = `800 50px ${ff}`;
    g.fillStyle = INK;
    g.fillText(clipTxt(g, d.eq.toUpperCase(), 330), 260, y + 76);
    g.fillText(clipTxt(g, d.riv.toUpperCase(), 330), W - 260, y + 76);
    g.font = `800 92px ${ff}`;
    g.fillStyle = d.res ? RC[d.res[0]] : INK;
    g.fillText(d.r ? `${d.r.gf}-${d.r.gc}` : "–", W / 2, y + 96);
    g.font = `600 30px ${ff}`;
    g.fillStyle = MUT;
    g.fillText(`${d.res ? d.res[1].toUpperCase() + " · " : ""}${(d.jor || MN(m.modalidad)).toUpperCase()} · ${fmtDate(m.fecha)}`, W / 2, y + 135);
    /* Datos */
    y = 600;
    const TW = (W - 140 - 2 * 30) / 3;
    T.forEach((t, i) => {
      let tx = 70 + (i % 3) * (TW + 30),
        ty = y + Math.floor(i / 3) * (TH + 24),
        on = t[3] ? 1 : Number(String(t[1]).replace("'", "")) > 0;
      rr(g, tx, ty, TW, TH, 24);
      g.fillStyle = on ? "rgba(43,227,106,.10)" : "rgba(255,255,255,.04)";
      g.fill();
      g.textAlign = "center";
      g.fillStyle = MUT;
      g.font = `700 28px ${ff}`;
      g.fillText(t[0], tx + TW / 2, ty + 46);
      if (t[3]) {
        let n = t[3].length,
          cw = 46,
          sx = tx + TW / 2 - (n * cw + (n - 1) * 16) / 2;
        t[3].forEach((z, k) => {
          g.fillStyle = z.c === "r" ? "#ef4444" : "#fbbf24";
          rr(g, sx + k * (cw + 16), ty + 66, cw, 66, 8);
          g.fill();
        });
      } else {
        g.fillStyle = t[0] === "GOLES" && r.j.gol ? LIME : on ? INK : "rgba(241,247,234,.45)";
        g.font = `800 84px ${ff}`;
        g.fillText(String(t[1] || 0), tx + TW / 2, ty + 128);
      }
      if (t[2]) {
        g.fillStyle = MUT;
        g.font = `600 26px ${ff}`;
        g.fillText(clipTxt(g, t[2], TW - 24), tx + TW / 2, ty + 170);
      }
    });
    y += filas * (TH + 24);
    /* Mapa de calor */
    if (r.loc.length) {
      y += 70;
      g.textAlign = "left";
      g.fillStyle = LIME;
      g.font = `800 40px ${ff}`;
      g.fillText("MAPA DE CALOR", 70, y);
      g.textAlign = "right";
      g.fillStyle = MUT;
      g.font = `600 28px ${ff}`;
      g.fillText("ATACANDO HACIA →", W - 70, y);
      y += 30;
      rjCampo(g, m.modalidad, r.loc, 70, y, FW);
      y += FH + 50;
      let Tn = r.loc.filter((z) => TIRO_K.includes(z[0])),
        ley = [
          ["", `${r.loc.length} ${r.loc.length === 1 ? "acción" : "acciones"}`, 3],
          ["#2be36a", `Gol ${Tn.filter((z) => z[0] === "gol").length}`, 1],
          ["#fbbf24", `A puerta ${Tn.filter((z) => z[0] === "tp").length}`, 1],
          ["#fb7185", `Fuera ${Tn.filter((z) => z[0] === "tf").length}`, 2],
        ];
      let lx = 70;
      g.textAlign = "left";
      g.font = `600 28px ${ff}`;
      ley.forEach((l) => {
        if (l[2] === 3) {
          /* Escala del mapa de calor: azul (pocas) → verde claro (muchas) */
          let gg = g.createLinearGradient(lx, 0, lx + 56, 0);
          gg.addColorStop(0, "#1950d2");
          gg.addColorStop(0.4, "#1e78e6");
          gg.addColorStop(0.7, "#28bed7");
          gg.addColorStop(1, "#96ffa0");
          g.fillStyle = gg;
          g.fillRect(lx, y - 17, 56, 16);
          g.fillStyle = INK;
          g.fillText(l[1], lx + 68, y);
          lx += g.measureText(l[1]).width + 112;
          return;
        }
        g.beginPath();
        g.arc(lx + 12, y - 9, l[2] ? 12 : 6, 0, Math.PI * 2);
        if (l[2] === 2) {
          g.lineWidth = 4;
          g.strokeStyle = l[0];
          g.stroke();
        } else {
          g.fillStyle = l[0];
          g.fill();
        }
        g.fillStyle = INK;
        g.fillText(l[1], lx + 34, y);
        lx += g.measureText(l[1]).width + 80;
      });
    }
    g.textAlign = "left";
    g.fillStyle = MUT;
    g.font = `600 26px ${ff}`;
    g.fillText(d.eq.toUpperCase(), 70, H - 50);
    g.textAlign = "right";
    g.fillText("app.monetizaplus.com", W - 70, H - 50);
    return cv;
  }
  async function rjImgExport(m, pid) {
    note("Preparando imagen…", true);
    let cv = await rjImagen(m, pid),
      blob = await new Promise((r) => cv.toBlob(r, "image/png")),
      sl = (t) =>
        String(t || "")
          .normalize("NFD")
          .replace(/[̀-ͯ]/g, "")
          .replace(/[^a-z0-9]+/gi, "-")
          .replace(/^-|-$/g, "")
          .toLowerCase(),
      fname = `resumen-${sl(name(pid)) || "jugador"}-${sl(m.rival) || "partido"}-${m.fecha || ""}.png`,
      file = new File([blob], fname, { type: "image/png" });
    note("");
    if (navigator.canShare && navigator.canShare({ files: [file] }) && window.matchMedia("(pointer:coarse)").matches) {
      try {
        await navigator.share({ files: [file], title: "Resumen de " + name(pid) });
        return;
      } catch (e) {
        if (e && e.name === "AbortError") return;
      }
    }
    let a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = fname;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    note("Imagen descargada.", true);
  }
  document.addEventListener("click", (e) => {
    let b = e.target.closest && e.target.closest("[data-rj]");
    if (!b) return;
    e.preventDefault();
    let k = b.dataset.rj.split("|");
    rjAbre(k[0], k[1]);
  });
  $("info").addEventListener("click", async (e) => {
    let b = e.target.closest("[data-rjx]");
    if (!b || !rjId) return;
    let k = b.dataset.rjx,
      q = rjId.split("|"),
      m = rsFind(q[0]);
    if (!m) return;
    if (!envPuede("rj", rjId)) return e.preventDefault();
    if (k === "wa") return;
    if (k === "img") return rjImgExport(m, q[1]).catch((x) => note(x.message || String(x)));
    if (k === "share") {
      try {
        await navigator.share({ text: rjTxt });
      } catch (x) {}
    } else if (k === "copiar") copiaTexto(rjTxt, "Resumen copiado. Pégalo en WhatsApp.");
  });
  document.addEventListener("click", (e) => {
    let b = e.target.closest && e.target.closest("[data-rs]");
    if (!b) return;
    e.preventDefault();
    if (b.dataset.rs === "tmp") tmpAbre();
    else rsAbre(b.dataset.rs);
  });
  $("info").addEventListener("click", async (e) => {
    let b = e.target.closest("[data-rsx]");
    if (!b || !rsId) return;
    let k = b.dataset.rsx,
      m = rsId.indexOf("tmp:") === 0 ? null : rsFind(rsId);
    if (k === "edit") {
      if (!m) return;
      $("info").classList.add("hidden");
      state.editing = m.id;
      resetDraft(m);
      return;
    }
    if (!envPuede("rs", rsId)) return e.preventDefault();
    if (k === "wa") return;
    if (k === "img") return m && rsImgExport(m).catch((x) => note(x.message || String(x)));
    if (k === "share") {
      try {
        await navigator.share({ text: rsTxt });
      } catch (x) {}
    } else if (k === "copiar") copiaTexto(rsTxt, "Resumen copiado. Pégalo en WhatsApp.");
  });

  /* --- Dispositivos (supabase-limites.sql) ---
     Plan gratuito: la misma cuenta en 3 dispositivos. Pro: sin límite.
     Sin el SQL puesto, la app sigue funcionando igual (no se limita). */
  function dispId() {
    let id = "";
    try {
      id = localStorage.getItem("mf_disp") || "";
    } catch (e) {}
    if (!/^[\w-]{8,64}$/.test(id)) {
      id = "d" + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
      try {
        localStorage.setItem("mf_disp", id);
      } catch (e) {}
    }
    return id;
  }
  function dispNombre() {
    let u = navigator.userAgent || "",
      tactil = navigator.maxTouchPoints > 1;
    if (/iPad/.test(u) || (/Macintosh/.test(u) && tactil)) return "iPad";
    if (/iPhone/.test(u)) return "iPhone";
    if (/Android/.test(u)) return /Mobile/.test(u) ? "Móvil Android" : "Tablet Android";
    if (/Windows/.test(u)) return "Ordenador Windows";
    if (/Macintosh/.test(u)) return "Mac";
    return "Ordenador";
  }
  let dispOk = false,
    dispBloq = false;
  /* true = puede seguir. false = ha llegado al tope y se le enseña la lista. */
  async function dispRevisa() {
    let r;
    try {
      r = await db.rpc("registrar_dispositivo", { p_id: dispId(), p_nombre: dispNombre() });
    } catch (e) {
      return true;
    }
    if (!r || r.error || !r.data || typeof r.data !== "object") return true;
    dispOk = true;
    if (r.data.ok !== false) return true;
    dispBloq = true;
    dispBloqueo(Array.isArray(r.data.lista) ? r.data.lista : []);
    return false;
  }
  const dispFila = (d, quitar) =>
    `<div class="vj-it disp-it"><div class="ci-opt"><span><b>${esc(d.nombre || "Dispositivo")}${d.id === dispId() ? " · este" : ""}</b><small>Abierta por última vez: ${esc(fmtDate(String(d.visto || "").slice(0, 10)))}</small></span></div>${d.id === dispId() ? "" : `<button type="button" class="secondary small" data-dsp="quitar" data-id="${esc(d.id)}">${quitar}</button>`}</div>`;
  function dispBloqueo(L) {
    ciOpen(
      `Ya usas la app en ${LIM.disp} dispositivos`,
      `<p>En el plan gratuito puedes usar tu cuenta en <b>${LIM.disp} dispositivos</b> (móvil, tablet u ordenador). Para entrar en este, cierra la sesión en uno de estos:</p><div class="vj-list">${L.map((d) => dispFila(d, "Cerrar la sesión allí")).join("")}</div><p>Con el <b>plan Pro</b> puedes usarla en <b>todos los dispositivos que quieras</b>.</p>${precioProHtml()}<div class="stack">${proBtn()}<button type="button" class="secondary" data-dsp="salir">Salir</button></div>`,
    );
    $("closeInfo").textContent = "Salir";
  }
  async function dispLista() {
    let r = await db.from("dispositivos").select("*");
    if (r.error) throw new Error(r.error.message);
    return (r.data || []).sort((a, b) => String(b.visto).localeCompare(String(a.visto)));
  }
  async function dispVer() {
    let L = await dispLista();
    ciOpen(
      "Mis dispositivos",
      `<p>Aquí están los dispositivos donde has abierto la app con tu cuenta.${esPro() ? " Con el plan Pro no tienes límite." : ` En el plan gratuito puedes usar <b>${LIM.disp}</b>; ahora tienes <b>${L.length} de ${LIM.disp}</b>.`}</p><div class="vj-list">${L.map((d) => dispFila(d, "Quitar")).join("") || '<p class="muted">Ninguno todavía.</p>'}</div><p class="muted">Al cerrar sesión, ese dispositivo deja libre su sitio. Los que lleven 60 días sin abrir la app se quitan solos.</p>`,
    );
  }
  $("info").addEventListener("click", (e) => {
    if (e.target.closest("[data-dsp-ver]")) dispVer().catch((x) => note(x.message));
  });
  $("info").addEventListener("click", async (e) => {
    let b = e.target.closest("[data-dsp]");
    if (!b) return;
    if (b.dataset.dsp === "salir") return doLogout();
    if (b.dataset.dsp === "quitar") {
      b.disabled = true;
      let r = await db.from("dispositivos").delete().eq("id", b.dataset.id);
      if (r.error) return note(r.error.message);
      if (dispBloq) {
        if (await dispRevisa()) {
          dispBloq = false;
          $("closeInfo").textContent = "Cerrar";
          $("info").classList.add("hidden");
          note("Listo. Ya puedes usar la app en este dispositivo.", true);
          enterApp();
        }
      } else dispVer().catch((x) => note(x.message));
    }
  });
  /* --- Enlace del equipo (v11.5, supabase-equipo.sql) ---
     Una página para los jugadores (?equipo=<código>, sin cuenta): convocatoria, próximos entrenos
     y vídeos de jugadas. Cada jugador elige su nombre y avisa «Voy» o «No puedo ir» (con motivo).
     La app del entrenador sube un resumen («datos») cada vez que cambia algo de ese equipo. */
  const ESP_TR_PRO = 30,
    ESP_VID_MB = 50,
    ESP_VID_DIAS = 30,
    /* v11.6: los jugadores anotan su esfuerzo de las sesiones de los últimos 7 días (gratis: solo la última) */
    ESF_DIAS = 7,
    ESF_PRO = 20,
    CG_SEM_PRO = 6;
  /* Cada vídeo compartido se borra solo a los 30 días (del almacén y del enlace) */
  const vidCad = (v) => {
    let d = new Date(String(v.f || "").slice(0, 10) + "T12:00:00");
    if (isNaN(d)) d = new Date();
    d.setDate(d.getDate() + ESP_VID_DIAS);
    return ymd(d);
  };
  const vidVivo = (v) => vidCad(v) > ymd(new Date());
  let espOk = false,
    espL = [],
    espR = [],
    espE = [],
    espEsfOk = false,
    espPfOk = false,
    espPub = {},
    espT = null;
  const espDe = () => espL.find((e) => e.modalidad === state.mode && (e.equipo_id || "") === (curTeam() || ""));
  const espUrl = (e) => location.origin + location.pathname + "?equipo=" + e.id;
  const pfUrl = (e) => location.origin + location.pathname + "?carga=" + e.codigo_pf;
  /* ¿Se pide el esfuerzo a los jugadores en este enlace? (por defecto, sí) */
  const espEsfOn = (e) => !!(state.cgOk && espEsfOk && e && (e.datos || {}).pideEsf !== false);
  const diasAntes = (n) => {
    let d = new Date();
    d.setDate(d.getDate() - n);
    return ymd(d);
  };
  /* Sesiones de los últimos días en las que los jugadores pueden anotar su esfuerzo.
     j = quién puede (los que vinieron / jugaron); null = todos. */
  function espEsfLista() {
    let hoy = ymd(new Date()),
      desde = diasAntes(ESF_DIAS),
      R = roster().map((p) => p.id),
      L = [];
    trainings()
      .filter((t) => t.fecha >= desde && t.fecha <= hoy)
      .forEach((t) => {
        let a = t.asistencia || {},
          vin = R.filter((id) => a[id] === "si" || a[id] === "tarde");
        L.push({ t: "entreno", ref: t.id, f: t.fecha, h: t.hora || "", n: "Entreno", j: vin.length ? vin : null });
      });
    games()
      .filter((m) => m.fecha >= desde && m.fecha <= hoy)
      .forEach((m) => {
        let E = entries(m),
          con = E.filter((x) => Number(x.minutes) > 0).map((x) => x.id);
        L.push({ t: "partido", ref: m.id, f: m.fecha, h: "", n: "Partido vs " + m.rival, j: con.length ? con : E.length ? E.map((x) => x.id) : null });
      });
    L.sort((a, b) => (b.f + (b.h || "99")).localeCompare(a.f + (a.h || "99")));
    return L.slice(0, esPro() ? ESF_PRO : LIM.esf);
  }
  /* Lo que ve el preparador físico: sesiones de las últimas semanas con lo que anota el entrenador
     (lo de los jugadores se suma en su página). Gratis: la semana actual. Pro: 6 semanas. */
  function espCgDatos() {
    let sem = esPro() ? CG_SEM_PRO : LIM.cgSem,
      d = new Date(cgLunes(ymd(new Date())) + "T12:00:00");
    d.setDate(d.getDate() - 7 * (sem - 1));
    let desde = ymd(d),
      hoy = ymd(new Date());
    let cat = catOf(state.mode, curTeam()),
      fa = {},
      lun = cgLunes(hoy);
    trainings()
      .filter((t) => t.fecha >= lun && t.fecha <= hoy)
      .forEach((t) => ejDe(t.ejercicios).forEach((x) => x.f && (fa[x.f] = (fa[x.f] || 0) + Math.round(x.t / 60))));
    return {
      sem,
      pro: esPro(),
      dd: cgDur(),
      cx: { ...cxOf(), cat: cat ? cat[0] : "" },
      fa,
      s: cgBase()
        .filter((x) => x.f >= desde && x.f <= hoy)
        .map((x) => {
          let o = { t: x.t, ref: x.ref, f: x.f, n: x.n };
          if (x.t === "entreno") o.dur = x.dur || 0;
          else o.min = x.min;
          o.rpe = x.rpe;
          return o;
        }),
    };
  }
  const espVids = (e) => (e && e.datos && Array.isArray(e.datos.videos) ? e.datos.videos : []);
  async function espCarga() {
    let r;
    try {
      r = await db.from("espacios").select("id,modalidad,equipo_id,datos,actualizado,codigo_pf");
      espPfOk = !r.error;
      /* Sin supabase-esfuerzo.sql no existe codigo_pf: el enlace sigue funcionando igual */
      if (r.error) r = await db.from("espacios").select("id,modalidad,equipo_id,datos,actualizado");
    } catch (e) {
      r = { error: e };
    }
    espOk = !r.error;
    espL = ((r && r.data) || []).map((x) => ({ ...x, datos: parseJson(x.datos, {}) }));
    await espResp();
    if (!viendo) espCaducados().catch(() => {});
  }
  async function espCaducados() {
    for (let e of espL) {
      let V = espVids(e),
        viejos = V.filter((v) => !vidVivo(v));
      if (!viejos.length) continue;
      await db.storage.from("jugadas").remove(viejos.map((v) => v.id));
      let datos = { ...e.datos, videos: V.filter(vidVivo) },
        r = await db.from("espacios").update({ datos }).eq("id", e.id);
      if (!r.error) {
        e.datos = datos;
        delete espPub[e.id];
      }
    }
  }
  /* Al entrar en Entrenos o Partidos: trae lo último que han contestado los jugadores */
  async function espRefresca() {
    let antes = JSON.stringify([espR, espE]);
    await espResp();
    let f = document.activeElement;
    if (JSON.stringify([espR, espE]) !== antes && !(f && /^(INPUT|TEXTAREA|SELECT)$/.test(f.tagName)) && $("info").classList.contains("hidden")) render();
  }
  async function espResp() {
    if (!espOk || !espL.length) return (espR = espE = []);
    try {
      let [r, f] = await Promise.all([
        db.from("espacio_respuestas").select("*"),
        db.from("espacio_esfuerzos").select("espacio_id,tipo,ref,jugador_id,rpe"),
      ]);
      if (!r.error) espR = r.data || [];
      espEsfOk = !!f && !f.error;
      if (espEsfOk) espE = f.data || [];
    } catch (e) {}
  }
  /* Esfuerzo (1-10) que han anotado los jugadores desde el enlace: {id: rpe} */
  function cgJug(tipo, ref) {
    let e = espOk && espDe(),
      o = {};
    if (e) espE.forEach((x) => x.espacio_id === e.id && x.tipo === tipo && x.ref === ref && cgRpe(x.rpe) && (o[x.jugador_id] = cgRpe(x.rpe)));
    return o;
  }
  /* Lo que contestan los jugadores de este equipo para un entreno o el partido */
  function espAvisos(tipo, ref) {
    let e = espDe();
    return e ? espR.filter((r) => r.espacio_id === e.id && r.tipo === tipo && r.ref === ref) : [];
  }
  function espDatos(e) {
    let hoy = ymd(new Date()),
      c = cvLee(),
      T = trainings()
        .filter((t) => t.fecha >= hoy)
        .slice(0, esPro() ? ESP_TR_PRO : LIM.espTr);
    return {
      v: 1,
      equipo: teamName(),
      modalidad: state.mode,
      jugadores: roster().map((p) => ({ id: p.id, n: p.nombre, d: dorsal(p) || "" })),
      partido:
        c && c.fecha && c.fecha >= hoy && (c.ids.length || c.rival)
          ? { ref: c.fecha, rival: c.rival || "", fecha: c.fecha, hora: c.hora || "", cita: c.cita || "", lugar: c.lugar || "", ...(ubGeo(c.geo) ? { geo: ubGeo(c.geo) } : {}), nota: c.nota || "", conv: cvJug(c).map((p) => p.id) }
          : null,
      entrenos: T.map((t) => {
        let ci = state.ciOk ? ciDe(t.circuito) : null;
        return {
          id: t.id,
          fecha: t.fecha,
          hora: t.hora || "",
          ...(ubDeTr(t) ? { lugar: { n: ubDeTr(t).n || "", ...(ubGeo(ubDeTr(t)) || {}) } } : {}),
          nota: t.nota || "",
          ej: ejDe(t.ejercicios).map((s) => ({ n: s.n, t: s.t, d: s.d || "" })),
          circ: ci ? { n: ci.nombre, s: ci.series, est: ci.est.map((x) => x.n) } : null,
        };
      }),
      videos: espVids(e),
      pideEsf: !e || !e.datos || e.datos.pideEsf !== false,
      ...(espEsfOn(e) ? { esf: espEsfLista() } : {}),
      ...(state.cgOk && e && e.codigo_pf ? { cg: espCgDatos() } : {}),
    };
  }
  /* Se llama en cada render: si algo ha cambiado, sube el resumen (como mucho cada 1,5 s) */
  function espSync(ya) {
    if (!espOk || viendo || PUB || EQ || PF || AN) return;
    let e = espDe();
    if (!e) return;
    clearTimeout(espT);
    espT = setTimeout(() => espSube(e).catch(() => {}), ya ? 0 : 1500);
  }
  async function espSube(e) {
    if (espDe() !== e) return;
    let d = espDatos(e),
      s = JSON.stringify(d);
    if (espPub[e.id] === s) return;
    let r = await db.from("espacios").update({ datos: d }).eq("id", e.id);
    if (r.error) throw new Error(r.error.message);
    espPub[e.id] = s;
    e.datos = d;
  }
  function espTextoWa(e) {
    return `🔗 *Enlace del equipo · ${teamName()}*\nAquí tenéis la convocatoria, los entrenos y las jugadas. Elegid vuestro nombre y avisad si no podéis ir:\n${espUrl(e)}`;
  }
  function espAvisosHtml(e) {
    let d = e.datos || {},
      nom = (id) => (state.players.find((p) => p.id === id) || {}).nombre || "Jugador",
      fila = (tit, tipo, ref) => {
        let L = espR.filter((r) => r.espacio_id === e.id && r.tipo === tipo && r.ref === ref),
          no = L.filter((r) => r.estado === "no"),
          si = L.filter((r) => r.estado === "voy").length;
        return `<div class="esp-av-it"><b>${esc(tit)}</b><small>✓ ${si} ${si === 1 ? "va" : "van"} · ✗ ${no.length} no ${no.length === 1 ? "puede" : "pueden"}</small>${no.map((r) => `<span class="esp-no">✗ ${esc(nom(r.jugador_id))}${r.motivo ? " · " + esc(r.motivo) : ""}</span>`).join("")}</div>`;
      },
      h = [];
    if (d.partido) h.push(fila(`Partido${d.partido.rival ? " vs " + d.partido.rival : ""} · ${fmtDate(d.partido.fecha)}`, "partido", d.partido.ref));
    (d.entrenos || []).forEach((t) => h.push(fila(`Entreno · ${fmtDate(t.fecha)}${t.hora ? " " + t.hora : ""}`, "entreno", t.id)));
    return h.length ? h.join("") : '<p class="muted">Cuando hagas una convocatoria o crees entrenos de los próximos días, aquí verás quién va y quién no puede.</p>';
  }
  async function espAbre() {
    if (!espOk)
      return ciOpen(
        "Enlace del equipo",
        "<p>El enlace del equipo se está activando en el servidor. Vuelve a probar en un rato.</p>",
      );
    let e = espDe();
    if (!e)
      return ciOpen(
        "Enlace del equipo",
        `<p>Un enlace para el grupo de WhatsApp de <b>${esc(teamName())}</b>. Los jugadores lo abren <b>sin crearse cuenta</b>, eligen su nombre y ven:</p><ul class="esp-ul"><li>📋 La <b>convocatoria</b> del próximo partido (hora, citación y lugar)</li><li>🏃 Los <b>próximos entrenos</b> con la hora y qué se va a trabajar</li><li>🎬 Los <b>vídeos de las jugadas</b>, para repasarlas antes del partido</li></ul><p>Y en cada entreno y partido pueden decir <b>«Voy»</b> o <b>«No puedo ir»</b> con el motivo. Tú lo ves aquí, en el entreno y en la convocatoria.</p>${esPro() ? "" : `<p class="muted lim-q">Plan gratuito: el próximo partido, los ${LIM.espTr} próximos entrenos y ${LIM.espVid} vídeos. Con Pro, ilimitado.</p>`}<div class="stack"><button type="button" class="primary" data-esp="crear">${ic("link", 20)}Crear el enlace del equipo</button></div>`,
      );
    await espResp();
    let V = espVids(e),
      wa = "https://wa.me/?text=" + encodeURIComponent(espTextoWa(e));
    ciOpen(
      "Enlace del equipo",
      `<p class="muted">Compártelo en el grupo de <b>${esc(teamName())}</b>. Se pone al día solo cada vez que cambias la convocatoria o los entrenos.</p><input class="esp-url" readonly value="${esc(espUrl(e))}" aria-label="Enlace del equipo"><div class="stack"><a class="primary" href="${wa}" target="_blank" rel="noopener">${ic("share", 20)}Enviar por WhatsApp</a><button type="button" class="secondary" data-esp="copiar">Copiar el enlace</button><a class="secondary" href="${esc(espUrl(e))}" target="_blank" rel="noopener">${ic("eye", 20)}Ver lo que ven los jugadores</a></div>${esPro() ? "" : `<p class="muted lim-q">Plan gratuito: los jugadores ven el próximo partido y los ${LIM.espTr} próximos entrenos, y puedes compartir ${LIM.espVid} vídeos. Con Pro, todos los entrenos y vídeos ilimitados.</p>`}<h3 class="ci-h3">Quién va y quién no puede</h3><div class="esp-av">${espAvisosHtml(e)}</div>${espEsfHtml(e)}<h3 class="ci-h3">Vídeos de jugadas para el equipo</h3><p class="muted">Sube el vídeo de una jugada (por ejemplo, la que preparas en el ordenador) y los jugadores la ven desde el enlace. Máximo ${ESP_VID_MB} MB cada uno. Se borran solos a los ${ESP_VID_DIAS} días.</p><label class="primary vj-up">${ic("plus", 20)}Subir un vídeo<input type="file" accept="video/*" data-espf hidden></label>${
        V.length
          ? `<div class="vj-list">${V.map(
              (v) =>
                `<div class="vj-it"><a class="ci-opt" href="${esc(v.url)}" target="_blank" rel="noopener">${ic("play", 20)}<span><b>${esc(v.n)}</b><small>${esc(fmtDate(v.f))} · ${vjMb(v.size || 0)} · se borra el ${esc(fmtDate(vidCad(v)))}</small></span></a><button type="button" class="ib" data-esp="quitar" data-id="${esc(v.id)}" aria-label="Quitar ${esc(v.n)}">${ic("trash", 18)}</button></div>`,
            ).join("")}</div>`
          : '<p class="muted vj-vacio">Todavía no has compartido vídeos.</p>'
      }<div class="btools esp-fin"><button type="button" class="danger small" data-esp="borrar">Desactivar el enlace</button></div>`,
    );
    $("infoBody").scrollTop = 0;
  }
  /* v11.6: esfuerzo que anotan los jugadores y enlace para el preparador físico */
  function espEsfHtml(e) {
    if (!state.cgOk) return "";
    let h = `<h3 class="ci-h3">💪 Esfuerzo y carga física</h3>`;
    if (!espEsfOk) return h + '<p class="muted">Esto se está activando en el servidor. Vuelve a probar en un rato.</p>';
    let on = espEsfOn(e),
      L = on ? espEsfLista() : [],
      nom = (id) => (state.players.find((p) => p.id === id) || {}).nombre || "Jugador";
    h += `<label class="chk esp-esf"><input type="checkbox" data-esp="esf"${on ? " checked" : ""}><span>Pedir a los jugadores su <b>esfuerzo (del 1 al 10)</b> después de cada entreno y partido</span></label>`;
    if (on) {
      h += `<p class="muted">Al terminar, en el enlace les sale «¿Cuánto te ha costado?». Se suma solo a tu <b>Carga física</b> (en Entrenos) con un 📱. Si tú apuntas otro número, vale el tuyo.</p>`;
      h += L.length
        ? `<div class="esp-av">${L.map((x) => {
            let J = cgJug(x.t, x.ref),
              ids = Object.keys(J),
              tot = x.j ? x.j.length : roster().length;
            return `<div class="esp-av-it"><b>${esc(x.n)} · ${esc(fmtDate(x.f))}</b><small>📱 ${ids.length} de ${tot} han anotado su esfuerzo</small>${ids.length ? `<span class="esp-esf-l">${ids.map((id) => `<i style="--c:${cgCol(J[id])}">${esc(nom(id))} ${J[id]}</i>`).join("")}</span>` : ""}</div>`;
          }).join("")}</div>`
        : '<p class="muted">Cuando haya un entreno o un partido de los últimos días, les saldrá para anotar.</p>';
      if (!esPro()) h += `<p class="muted lim-q">Plan gratuito: anotan solo la <b>última sesión</b>. Con Pro, todas las de los últimos ${ESF_DIAS} días.</p>`;
    }
    if (!espPfOk) return h;
    h += `<h3 class="ci-h3">Enlace para el preparador físico</h3>`;
    if (!e.codigo_pf)
      return (
        h +
        `<p class="muted">Un enlace aparte, <b>solo para mirar</b>: el preparador físico ve la carga de cada jugador (esfuerzo × minutos) y el esfuerzo de cada sesión, sin cuenta y sin poder cambiar nada. Los jugadores no lo ven.</p>${esPro() ? "" : `<p class="muted lim-q">Plan gratuito: ve la semana actual. Con Pro, las últimas ${CG_SEM_PRO} semanas con el gráfico y los avisos de sobrecarga.</p>`}<div class="stack"><button type="button" class="secondary" data-esp="pf-crear">${ic("link", 20)}Crear enlace para el preparador físico</button></div>`
      );
    let wa = "https://wa.me/?text=" + encodeURIComponent(`💪 *Carga física · ${teamName()}*\nAquí ves el esfuerzo y la carga de cada jugador:\n${pfUrl(e)}`);
    return (
      h +
      `<input class="esp-url" readonly value="${esc(pfUrl(e))}" aria-label="Enlace del preparador físico"><div class="stack"><a class="secondary" href="${wa}" target="_blank" rel="noopener">${ic("share", 20)}Enviar al preparador por WhatsApp</a><button type="button" class="secondary" data-esp="pf-copiar">Copiar el enlace del preparador</button><a class="secondary" href="${esc(pfUrl(e))}" target="_blank" rel="noopener">${ic("eye", 20)}Ver lo que ve el preparador</a><button type="button" class="danger small" data-esp="pf-quitar">Quitar el enlace del preparador</button></div>${esPro() ? "" : `<p class="muted lim-q">Plan gratuito: el preparador ve la semana actual. Con Pro, las últimas ${CG_SEM_PRO} semanas con el gráfico y los avisos de sobrecarga.</p>`}`
    );
  }
  function espVidTotal() {
    return espL.reduce((n, e) => n + espVids(e).length, 0);
  }
  async function espSubeVideo(f, nombre) {
    let e = espDe();
    if (!e) return espAbre();
    if (!f) return;
    if (!/^video\//.test(f.type || "video/")) return note("Eso no parece un vídeo.");
    if (!esPro() && espVidTotal() >= LIM.espVid)
      return proLimite(`En el plan gratuito puedes compartir <b>${LIM.espVid} vídeos de jugadas</b> con tus equipos. Quita alguno para subir otro.`);
    if (f.size > ESP_VID_MB * 1048576)
      return note(`El vídeo pesa más de ${ESP_VID_MB} MB. Recórtalo o grábalo con menos calidad y vuelve a subirlo.`);
    let n = nombre;
    if (!n) {
      let def = String(f.name || "").replace(/\.[a-z0-9]+$/i, "").slice(0, 60);
      if (!def || /^(img|vid|mov|trim|video|pxl)[_-]?\d/i.test(def)) def = "Jugada " + fmtDate(ymd(new Date()));
      n = prompt("Ponle un nombre a la jugada:", def);
      if (n === null) return;
      n = n.trim().slice(0, 60) || def;
    }
    note("Subiendo el vídeo… no cierres la app hasta que termine.", true);
    let t = f.type || "video/mp4",
      ext = /quicktime/.test(t) ? "mov" : /webm/.test(t) ? "webm" : "mp4",
      path = `${curUser}/${e.id}/${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}.${ext}`,
      r = await db.storage.from("jugadas").upload(path, f, { contentType: t, upsert: false });
    if (r.error)
      return note(
        /row-level|policy|403|Unauthorized/i.test(r.error.message || "")
          ? "Has llegado al límite de vídeos compartidos de tu plan."
          : /size|large|413/i.test(r.error.message || "")
            ? `El vídeo pesa más de ${ESP_VID_MB} MB.`
            : "No se pudo subir el vídeo: " + r.error.message,
      );
    let url = db.storage.from("jugadas").getPublicUrl(path).data.publicUrl;
    e.datos = { ...(e.datos || {}), videos: [{ id: path, n, url, f: ymd(new Date()), size: f.size }, ...espVids(e)] };
    delete espPub[e.id];
    await espSube(e);
    note("Vídeo compartido con el equipo.", true);
    espAbre();
  }
  async function espAct(b) {
    let k = b.dataset.esp,
      e = espDe();
    if (k === "abrir") return espAbre();
    if (k === "crear") {
      if (viendo) return note(SOLO_VER);
      b.disabled = true;
      let r = await db.from("espacios").insert({ modalidad: state.mode, equipo_id: curTeam() || "" }).select("id,modalidad,equipo_id,datos,actualizado");
      b.disabled = false;
      if (r.error) return note(r.error.message);
      espL.push({ ...r.data[0], datos: {} });
      await espResp();
      await espSube(espDe());
      espAbre();
      return note("Enlace creado. Compártelo en el grupo del equipo.", true);
    }
    if (!e) return;
    if (k === "copiar") return copiaTexto(espTextoWa(e), "Enlace copiado. Pégalo en el grupo del equipo.");
    if (k === "esf") {
      if (viendo) return note(SOLO_VER);
      e.datos = { ...(e.datos || {}), pideEsf: !!b.checked };
      delete espPub[e.id];
      await espSube(e);
      let y = $("infoBody").scrollTop;
      espAbre().then(() => ($("infoBody").scrollTop = y));
      return note(b.checked ? "Listo: los jugadores podrán anotar su esfuerzo en el enlace." : "Ya no se pide el esfuerzo en el enlace.", true);
    }
    if (k === "pf-crear" || k === "pf-quitar") {
      if (viendo) return note(SOLO_VER);
      if (k === "pf-quitar" && !confirm("¿Quitar el enlace del preparador físico? Ese enlace dejará de funcionar.")) return;
      let cod = k === "pf-crear" ? crypto.randomUUID() : null;
      b.disabled = true;
      let r = await db.from("espacios").update({ codigo_pf: cod }).eq("id", e.id);
      b.disabled = false;
      if (r.error) return note(r.error.message);
      e.codigo_pf = cod;
      delete espPub[e.id];
      await espSube(e);
      let y = $("infoBody").scrollTop;
      await espAbre();
      $("infoBody").scrollTop = y;
      return note(cod ? "Enlace del preparador creado. Mándaselo por WhatsApp." : "Enlace del preparador quitado.", true);
    }
    if (k === "pf-copiar") return copiaTexto(pfUrl(e), "Enlace del preparador copiado.");
    if (k === "quitar") {
      let v = espVids(e).find((x) => x.id === b.dataset.id);
      if (!v || !confirm(`¿Quitar «${v.n}» del enlace del equipo?`)) return;
      await db.storage.from("jugadas").remove([v.id]);
      e.datos = { ...e.datos, videos: espVids(e).filter((x) => x.id !== v.id) };
      await espSube(e);
      return espAbre();
    }
    if (k === "borrar") {
      if (!confirm("¿Desactivar el enlace del equipo? Los jugadores ya no podrán abrirlo y se borran sus avisos y los vídeos compartidos.")) return;
      let V = espVids(e).map((x) => x.id);
      if (V.length) await db.storage.from("jugadas").remove(V);
      let r = await db.from("espacios").delete().eq("id", e.id);
      if (r.error) return note(r.error.message);
      espL = espL.filter((x) => x !== e);
      $("info").classList.add("hidden");
      render();
      return note("Enlace desactivado.", true);
    }
  }
  $("info").addEventListener("click", (e) => {
    let b = e.target.closest("[data-esp]");
    if (b) espAct(b).catch((x) => note(x.message || String(x)));
  });
  document.addEventListener("click", (e) => {
    let b = e.target.closest("#teams [data-esp], #view [data-esp]");
    if (b) espAct(b).catch((x) => note(x.message || String(x)));
  });
  $("info").addEventListener("change", (e) => {
    if (!e.target.matches("[data-espf]")) return;
    let f = e.target.files && e.target.files[0];
    e.target.value = "";
    espSubeVideo(f).catch((x) => note(x.message || String(x)));
  });
  /* Etiqueta junto al jugador: lo que ha contestado desde el enlace */
  function espTag(tipo, ref, pid) {
    let r = espAvisos(tipo, ref).find((x) => x.jugador_id === pid);
    if (!r) return "";
    return r.estado === "no"
      ? `<small class="esp-no">Avisó: no puede${r.motivo ? " · " + esc(r.motivo) : ""}</small>`
      : '<small class="esp-si">Dijo que va</small>';
  }
  function espResumen(tipo, ref) {
    let L = espAvisos(tipo, ref);
    if (!L.length) return "";
    let no = L.filter((r) => r.estado === "no").length;
    return `<p class="muted esp-res">Desde el enlace del equipo: <b class="w">${L.length - no}</b> ${L.length - no === 1 ? "va" : "van"} · <b class="l">${no}</b> no ${no === 1 ? "puede" : "pueden"}</p>`;
  }

  /* --- Mis jugadas (v11.5): la pizarra guardada con nombre, en la cuenta (móvil y ordenador) --- */
  let jgOk = false,
    jgL = [];
  async function jgCarga() {
    try {
      let r = await db.from("jugadas_guardadas").select("id,modalidad,nombre,datos,creado").order("creado", { ascending: false });
      jgOk = !r.error;
      jgL = ((r && r.data) || []).map((x) => ({ ...x, datos: parseJson(x.datos, {}) }));
    } catch (e) {
      jgOk = false;
    }
  }
  const jgMode = () => jgL.filter((x) => x.modalidad === state.mode);
  let jgFil = "";
  function jgAbre() {
    if (!jgOk) return ciOpen("Mis jugadas", "<p>Guardar jugadas se está activando en el servidor. Vuelve a probar en un rato.</p>");
    let T = jgMode(),
      hayF = T.some((j) => FASE[j.datos.f]);
    if (!hayF) jgFil = "";
    let L = T.filter((j) => !jgFil || j.datos.f === jgFil);
    ciOpen(
      "Mis jugadas",
      `<p class="muted">Guarda con un nombre la jugada que tienes en la pizarra y vuelve a abrirla cuando quieras, también desde el ordenador o la tablet entrando con tu cuenta.</p>${esPro() ? "" : `<p class="muted lim-q">Plan gratuito: ${jgL.length} de ${LIM.jg} jugadas guardadas. Con Pro, ilimitadas.</p>`}${faseChips(bd().f || "", "jgfa")}<div class="stack"><button type="button" class="primary" data-jg="guardar">${ic("download", 20)}Guardar la jugada de la pizarra</button></div>${
        hayF
          ? `<div class="est-chips fa-fil" role="group" aria-label="Ver por fase"><button type="button" class="est-chip" data-jg="filtro" data-f="" aria-pressed="${!jgFil}">Todas</button>${FASES.filter((x) => T.some((j) => j.datos.f === x[0]))
              .map((x) => `<button type="button" class="est-chip" data-jg="filtro" data-f="${x[0]}" aria-pressed="${jgFil === x[0]}">${esc(x[2])}</button>`)
              .join("")}</div>`
          : ""
      }${
        L.length
          ? `<div class="vj-list">${L.map(
              (j) =>
                `<div class="vj-it"><button type="button" class="ci-opt" data-jg="abrir" data-id="${esc(j.id)}">${ic("play", 20)}<span><b>${esc(j.nombre)}</b><small>${Math.max(1, parseInt(j.datos.steps) || 1)} ${(parseInt(j.datos.steps) || 1) === 1 ? "paso" : "pasos"} · ${esc(fmtDate(String(j.creado || "").slice(0, 10)))}${FASE[j.datos.f] ? " " + faseTag(j.datos.f) : ""}</small></span></button><button type="button" class="ib" data-jg="enviar" data-id="${esc(j.id)}" aria-label="Enviar o guardar ${esc(j.nombre)}" title="Enviar por WhatsApp o guardar en el móvil">${ic("share", 18)}</button><button type="button" class="ib" data-jg="borrar" data-id="${esc(j.id)}" aria-label="Borrar ${esc(j.nombre)}">${ic("trash", 18)}</button></div>`,
            ).join("")}</div>`
          : `<p class="muted vj-vacio">${jgFil ? "No tienes jugadas de esta fase." : `Todavía no tienes jugadas guardadas en ${esc(MN())}.`}</p>`
      }`,
    );
    $("infoBody").scrollTop = 0;
  }
  async function jgGuarda() {
    if (viendo) return note(SOLO_VER);
    if (!jgOk) return jgAbre();
    let b = bd();
    if (!b.strokes.length && !b.items.length) return note("La pizarra está vacía: pon jugadores o dibuja la jugada y luego guárdala.");
    let e = b.est ? estDe(b.est) : null,
      def = (e && e.n) || "Jugada " + fmtDate(ymd(new Date())),
      n = prompt("Nombre de la jugada:", def);
    if (n === null) return;
    n = n.trim().slice(0, 60) || def;
    let datos = { strokes: b.strokes, items: b.items, steps: b.steps, tcol: b.tcol, bg: b.bg || "", clean: !!b.clean, ts: tszOk(b.ts), est: b.est || "", f: FASE[b.f] ? b.f : e ? estFase(e) : "" },
      ya = jgMode().find((x) => x.nombre.toLowerCase() === n.toLowerCase());
    if (ya) {
      if (!confirm(`Ya tienes una jugada llamada «${ya.nombre}». ¿Cambiarla por la de ahora?`)) return;
      let r = await db.from("jugadas_guardadas").update({ datos }).eq("id", ya.id);
      if (r.error) return note(r.error.message);
      ya.datos = datos;
    } else {
      if (!esPro() && jgL.length >= LIM.jg)
        return proLimite(`En el plan gratuito puedes guardar <b>${LIM.jg} jugadas</b>. Borra alguna para guardar otra.`);
      let row = { id: crypto.randomUUID(), modalidad: state.mode, nombre: n, datos },
        r = await db.from("jugadas_guardadas").insert(row);
      if (r.error) return note(/plan gratuito/.test(r.error.message) ? r.error.message : "No se pudo guardar: " + r.error.message);
      jgL.unshift({ ...row, creado: new Date().toISOString() });
    }
    b.jn = n;
    saveBoard();
    note(`Jugada «${n}» guardada en «Mis jugadas».`, true);
    if (!$("info").classList.contains("hidden") && $("infoTitle").textContent === "Mis jugadas") jgAbre();
  }
  function jgCargaEnPizarra(j) {
    let b = bd(),
      d = j.datos || {};
    let mismo = b.jn === j.nombre && JSON.stringify(b.items) === JSON.stringify(cleanItems(d.items, Math.min(PASOS_MAX, Math.max(1, parseInt(d.steps) || 1))));
    if (!mismo && (b.strokes.length || b.items.length) && !confirm("Se cambia lo que tienes en la pizarra por esta jugada. Si te arrepientes, pulsa «Deshacer». ¿Seguir?")) return false;
    stopAnim();
    pushHist(b);
    let n = Math.min(PASOS_MAX, Math.max(1, parseInt(d.steps) || 1));
    b.strokes = Array.isArray(d.strokes) ? d.strokes.filter((s) => s && Array.isArray(s.p)) : [];
    b.items = cleanItems(d.items, n);
    b.steps = n;
    b.step = 0;
    b.tcol = d.tcol && typeof d.tcol === "object" ? d.tcol : {};
    b.bg = d.bg || "";
    b.clean = !!d.clean;
    if (d.ts) b.ts = tszOk(d.ts);
    b.est = typeof d.est === "string" && estDe(d.est) ? d.est : "";
    b.f = FASE[d.f] ? d.f : "";
    b.jn = j.nombre;
    b.tool = "move";
    state.boardPick = null;
    saveBoard();
    $("info").classList.add("hidden");
    render();
    note(`Jugada «${j.nombre}» en la pizarra.`, true);
    return true;
  }
  $("info").addEventListener("click", async (e) => {
    let b = e.target.closest("[data-jg]");
    if (!b) return;
    let k = b.dataset.jg,
      j = jgL.find((x) => x.id === b.dataset.id);
    try {
      if (k === "guardar") return await jgGuarda();
      if (k === "fase") {
        let bb = bd();
        bb.f = bb.f === b.dataset.f ? "" : b.dataset.f;
        saveBoard();
        return jgAbre();
      }
      if (k === "filtro") {
        jgFil = b.dataset.f || "";
        return jgAbre();
      }
      if (k === "abrir" && j) return jgCargaEnPizarra(j);
      if (k === "enviar" && j) return jgCargaEnPizarra(j) && jeAbre();
      if (k === "borrar" && j) {
        if (!confirm(`¿Borrar la jugada «${j.nombre}»?`)) return;
        let r = await db.from("jugadas_guardadas").delete().eq("id", j.id);
        if (r.error) return note(r.error.message);
        jgL = jgL.filter((x) => x !== j);
        jgAbre();
      }
    } catch (x) {
      note(x.message || String(x));
    }
  });

  /* --- Enviar o guardar la jugada (v11.61) ---
     Desde la pizarra («Enviar») o desde «Mis jugadas»: la imagen o el vídeo de la jugada se
     manda por WhatsApp (hoja de compartir del móvil, con WhatsApp en ella) o se guarda en el móvil
     (en iPhone/iPad, «Guardar imagen/vídeo» de la hoja de compartir para que vaya a Fotos; en
     Android y ordenador, descarga). Guardar en el móvil es gratis siempre; enviar por WhatsApp:
     3 jugadas distintas al mes en el plan gratuito (volver a mandar la misma no gasta), Pro ilimitado.
     Crear el vídeo tarda lo que dura la jugada y el navegador ya no deja abrir la hoja de compartir
     sin otro toque: por eso el vídeo se prepara primero y luego se pulsa «Enviar» o «Guardar». */
  let jeF = { img: null, vid: null },
    jeSig = "",
    jeVidPrep = false;
  const jeLisa = (b) => b.strokes.length || b.items.length;
  const jeVidPuede = (b) => b.steps > 1 && b.items.length > 0;
  function jeFirma(b) {
    let t = JSON.stringify([state.mode, b.strokes, b.items, b.steps, b.tcol, b.bg || "", !!b.clean && esPro(), b.ts || 1]),
      h = 0;
    for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36) + t.length.toString(36);
  }
  function jeNombre(b) {
    let e = b.est ? estDe(b.est) : null;
    return (b.jn || (e && e.n) || "").slice(0, 60);
  }
  const jeArch = (b, f) => {
    let n = jeNombre(b)
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^\w -]+/g, "")
      .trim()
      .replace(/\s+/g, "-")
      .toLowerCase();
    return n ? f.fname.replace(/^(pizarra|jugada)-[^.]*/, "jugada-" + n.slice(0, 40)) : f.fname;
  };
  const jeShareOk = (f) => {
    try {
      return !!(navigator.canShare && navigator.canShare({ files: [f] }));
    } catch (e) {
      return false;
    }
  };
  const jeTactil = () => window.matchMedia("(pointer:coarse)").matches;
  function jeAbre() {
    let b = bd();
    if (boardAnim) stopAnim(true);
    if (!jeLisa(b)) return note("La pizarra está vacía: pon jugadores o dibuja la jugada y luego envíala.");
    let sig = jeFirma(b);
    if (sig !== jeSig) {
      jeSig = sig;
      jeF = { img: null, vid: null };
    }
    let n = jeNombre(b),
      vidOk = jeVidPuede(b),
      vidNav = boardVidOk(),
      ios = luzIOS,
      quedan = esPro() ? "" : `<p class="muted lim-q">Plan gratuito: te quedan ${Math.max(0, LIM.je - envUsados("je"))} de ${LIM.je} jugadas para enviar por WhatsApp este mes (volver a mandar la misma no gasta). Guardarlas en el móvil es gratis siempre. Con Pro, ilimitado.</p>`,
      vid = !vidOk
        ? `<p class="muted">Para el vídeo, pon fichas en el campo y añade al menos un paso más moviéndolas (botón <b>+</b> de «Paso»).</p>`
        : !vidNav
        ? `<p class="muted">Este navegador no permite crear vídeos. Prueba con Chrome o con Safari actualizado.</p>`
        : jeVidPrep
        ? `<p class="je-prep" role="status">⏳ Creando el vídeo de la jugada… tarda lo que dura la jugada (unos ${Math.max(2, Math.round((animTotal(b) + 1700) / 1000))} s). No cierres esta ventana.</p>`
        : jeF.vid
        ? `<p class="je-ok">✅ El vídeo está listo. Toca para enviarlo o guardarlo.</p><div class="stack"><button type="button" class="primary" data-je="wa" data-t="vid">${ic("share", 20)}Enviar el vídeo por WhatsApp</button><button type="button" class="secondary" data-je="save" data-t="vid">${ic("download", 20)}${ios ? "Guardar el vídeo en Fotos" : "Guardar el vídeo en el móvil"}</button></div>`
        : `<p class="muted">La jugada se mueve sola, paso a paso (${b.steps} pasos). Primero se crea el vídeo y luego eliges enviarlo o guardarlo.</p><div class="stack"><button type="button" class="primary" data-je="prep">${ic("film", 20)}Crear el vídeo de la jugada</button></div>`;
    ciOpen(
      "Enviar la jugada",
      `<p class="muted">${n ? `<b>${esc(n)}</b>. ` : ""}Mándala por WhatsApp a tus jugadores, al cuerpo técnico o a quien quieras (le llega aunque no tenga la app), o guárdala en el móvil.</p>${quedan}<h3 class="ci-h3">🖼️ Imagen</h3><p class="muted">Cómo está ahora la pizarra${b.steps > 1 ? ` (paso ${b.step + 1} de ${b.steps})` : ""}.</p><div class="stack"><button type="button" class="primary" data-je="wa" data-t="img">${ic("share", 20)}Enviar la imagen por WhatsApp</button><button type="button" class="secondary" data-je="save" data-t="img">${ic("download", 20)}${ios ? "Guardar la imagen en Fotos" : "Guardar la imagen en el móvil"}</button></div><h3 class="ci-h3">🎬 Vídeo de la jugada</h3>${vid}<p class="muted je-tip">${
        ios
          ? "En iPhone y iPad se abre la ventana de compartir: para WhatsApp toca su icono; para guardar, elige «Guardar imagen» o «Guardar vídeo» y va a la app Fotos."
          : jeTactil()
          ? "Se abre la ventana de compartir del móvil: toca WhatsApp y elige el chat o el grupo. Al guardar, va a la galería (carpeta Descargas)."
          : "En el ordenador se descarga el archivo y se abre WhatsApp: adjúntalo en el chat con el clip 📎."
      }</p>`,
    );
  }
  async function jeArchivo(t) {
    let b = bd();
    if (jeFirma(b) !== jeSig) {
      jeSig = jeFirma(b);
      jeF = { img: null, vid: null };
    }
    /* La imagen es la del paso que se ve; el vídeo, la jugada entera */
    if (t === "img" && (!jeF.img || jeF.img.paso !== b.step)) jeF.img = { ...(await boardImgFile(b)), paso: b.step };
    return jeF[t];
  }
  function jeDescarga(f, done) {
    let a = document.createElement("a");
    a.href = URL.createObjectURL(f.blob);
    a.download = f.fname;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 8000);
    if (done) note(done, true);
  }
  async function jeComparte(f, titulo) {
    let file = new File([f.blob], f.fname, { type: f.blob.type });
    if (!jeShareOk(file)) return false;
    try {
      await navigator.share({ files: [file], title: titulo });
      return true;
    } catch (e) {
      if (e && e.name === "AbortError") return true;
      return false;
    }
  }
  async function jeAct(k, t) {
    let b = bd();
    if (!jeLisa(b)) return note("La pizarra está vacía.");
    if (k === "prep") {
      if (jeVidPrep || !jeVidPuede(b)) return;
      jeVidPrep = true;
      jeAbre();
      try {
        let sig = jeFirma(b),
          f = await boardVidFile(b);
        if (f && jeFirma(bd()) === sig) {
          jeSig = sig;
          jeF.vid = { ...f, fname: jeArch(b, f) };
        }
      } catch (x) {
        note("No se pudo crear el vídeo: " + (x.message || x));
      } finally {
        jeVidPrep = false;
      }
      if (!$("info").classList.contains("hidden") && $("infoTitle").textContent === "Enviar la jugada") jeAbre();
      return;
    }
    let f0 = await jeArchivo(t);
    if (!f0) return jeAbre();
    let f = { ...f0, fname: jeArch(b, f0) },
      n = jeNombre(b),
      titulo = n ? "Jugada «" + n + "»" : "Jugada";
    if (k === "save") {
      /* iPhone/iPad: la descarga va a Archivos; con la hoja de compartir sale «Guardar imagen/vídeo» (Fotos) */
      if (luzIOS && (await jeComparte(f, titulo))) return;
      return jeDescarga(f, t === "vid" ? "Vídeo guardado en el móvil (Descargas)." : "Imagen guardada en el móvil (Descargas).");
    }
    if (k === "wa") {
      if (!envPuede("je", jeSig)) return;
      const reabre = () => !$("info").classList.contains("hidden") && $("infoTitle").textContent === "Enviar la jugada" && !esPro() && jeAbre();
      if (jeTactil() && (await jeComparte(f, titulo))) return reabre();
      /* Ordenador o navegador sin compartir archivos: se descarga y se abre WhatsApp con un texto */
      jeDescarga(f, "");
      window.open("https://wa.me/?text=" + encodeURIComponent("⚽ " + titulo + " (te la adjunto). Hecha con Mi Fútbol JV32."), "_blank", "noopener");
      note(`Se ha descargado ${t === "vid" ? "el vídeo" : "la imagen"}: en WhatsApp, adjúntal${t === "vid" ? "o" : "a"} con el clip 📎.`, true);
      reabre();
    }
  }
  $("info").addEventListener("click", (e) => {
    let x = e.target.closest("[data-je]");
    if (!x) return;
    jeAct(x.dataset.je, x.dataset.t).catch((y) => note("No se pudo: " + (y.message || String(y))));
  });

  /* --- Convocatoria (v11.3) ---
     Antes del partido: eliges a los convocados, rival, lugar, día, hora y citación, y la app
     escribe el mensaje para el grupo de WhatsApp. Se guarda en este dispositivo (una por equipo),
     sin servidor. «Crear el partido» abre el partido nuevo con esos convocados ya marcados. */
  const cvKey = () => `mf_conv:${curUser || ""}:${state.mode}:${curTeam() || ""}`;
  let cv = null;
  function cvLee() {
    try {
      let x = JSON.parse(localStorage.getItem(cvKey()) || "null");
      if (x && typeof x === "object") return { ...cvNuevo(), ...x, ids: Array.isArray(x.ids) ? x.ids : [] };
    } catch (e) {}
    return null;
  }
  function cvNuevo() {
    return { rival: "", fecha: ymd(new Date()), hora: "", cita: "", lugar: "", nota: "", ids: [] };
  }
  function cvGuarda() {
    if (!cv) return;
    try {
      localStorage.setItem(cvKey(), JSON.stringify(cv));
    } catch (e) {}
    espSync();
  }
  function cvBorra() {
    try {
      localStorage.removeItem(cvKey());
    } catch (e) {}
  }
  /* Sólo los jugadores que siguen en la plantilla, en el orden de la plantilla */
  const cvJug = (c) => roster().filter((p) => c.ids.includes(p.id));
  function cvTexto(c) {
    let J = cvJug(c),
      L = [`⚽ *CONVOCATORIA* · ${teamName()}`];
    if (c.rival) L.push(`🆚 Rival: ${c.rival}`);
    {
      let pm = cvPartido(c),
        jt = c.deDraft && state.draft ? jorTxt(state.draft.alineacion) : pm ? jorTxt(pm.alineacion) : "";
      if (jt) L.push(`🏆 ${jt}`);
    }
    if (c.fecha) L.push(`📅 ${trDayLabel(c.fecha).replace(/^./, (x) => x.toUpperCase())}`);
    if (c.hora || c.cita)
      L.push(`⏰ ${[c.hora ? "Partido: " + c.hora : "", c.cita ? "Citación: " + c.cita : ""].filter(Boolean).join(" · ")}`);
    L.push(...ubLineas(c.lugar, c.geo));
    L.push("", `👥 *Convocados (${J.length}):*`);
    J.forEach((p, i) => L.push(`${i + 1}. ${p.nombre}${dorsal(p) ? " (" + dorsal(p) + ")" : ""}`));
    if (c.nota) L.push("", `📝 ${c.nota}`);
    if ((c.deDraft || c.dirId) && c.dirUrl) L.push("", "📺 *Síguelo en directo* (marcador, goles, cambios y tarjetas, sin cuenta):", c.dirUrl);
    return L.join("\n");
  }
  function cvResumen(c) {
    return [c.rival ? "vs " + c.rival : "", c.fecha ? fmtDate(c.fecha) : "", c.cita ? "citación " + c.cita : c.hora ? c.hora : ""]
      .filter(Boolean)
      .join(" · ");
  }
  /* Tarjeta en Partidos con la convocatoria guardada */
  function cvCard() {
    let c = cvLee();
    if (viendo || !c || (!c.ids.length && !c.rival)) return "";
    return `<div class="cv-card"><div class="info"><div class="kicker">Convocatoria</div><strong>${esc(cvResumen(c) || "Sin datos")}</strong><small>${cvJug(c).length} convocados${c.lugar ? " · " + esc(c.lugar) : ""}${(() => {
      let L = espAvisos("partido", c.fecha),
        no = L.filter((r) => r.estado === "no").length;
      return L.length ? ` · ✓ ${L.length - no} ${L.length - no === 1 ? "va" : "van"} · ✗ ${no} no ${no === 1 ? "puede" : "pueden"}` : "";
    })()}</small></div><div class="btools"><button type="button" class="primary small" data-cv="abrir">${ic("users", 18)}Ver y enviar</button></div></div>`;
  }
  function cvAbre(desde) {
    cv = cvLee() || cvNuevo();
    delete cv.deDraft;
    delete cv.dirId;
    delete cv.dirUrl;
    if (desde) {
      cv = { ...cv, ...desde };
      cvGuarda();
    } else {
      let m = cvPartido(cv);
      if (m) {
        cv.dirId = m.id;
        if (liveRows[m.id]) cv.dirUrl = liveUrl(liveRows[m.id]);
      }
    }
    ciOpen("Convocatoria", cvHtml());
    $("infoBody").scrollTop = 0;
  }
  /* Partido guardado al que corresponde la convocatoria (mismo día y, si hay varios, mismo rival) */
  function cvPartido(c) {
    if (!c || !c.fecha) return null;
    let n = (t) => String(t || "").trim().toLowerCase(),
      L = games().filter((m) => m.fecha === c.fecha && pePuede(m)),
      R = L.filter((m) => n(m.rival) && n(m.rival) === n(c.rival));
    return R[0] || (L.length === 1 ? L[0] : null);
  }
  function cvHtml() {
    let r = roster(),
      cap = MODES[state.mode].cap,
      J = cvJug(cv),
      f = (k, lab, ty, ph, ml) =>
        `<label class="ci-l">${lab}<input data-cvf="${k}" type="${ty}"${ph ? ` placeholder="${ph}"` : ""}${ml ? ` maxlength="${ml}"` : ""} value="${esc(cv[k] || "")}" autocomplete="off"></label>`;
    return `<p class="muted">${cv.deDraft ? "Los convocados salen del partido. Si cambias alguno aquí, cambia solo en el mensaje: en el partido se marcan en la lista «Conv.»." : "Elige a los convocados y los datos del partido. La app te escribe el mensaje para el grupo de WhatsApp."}</p><div class="cv-grid">${f("rival", "Rival", "text", "Ej.: CD Alhambra", 100)}${f("fecha", "Día", "date")}${f("hora", "Hora del partido", "time")}${f("cita", "Hora de citación", "time")}</div>${ubHtml(
      ubReg(
        "cv",
        () => ({ n: (cv && cv.lugar) || "", geo: cv && cv.geo }),
        (n, g) => {
          if (!cv) return;
          cv.lugar = n;
          if (g) cv.geo = g;
          else delete cv.geo;
          cvRefresca();
        },
        { lab: "📍 Lugar (campo o dirección)", inp: 'data-cvf="lugar"' },
      ),
    )}${
      cv.deDraft || cv.dirId
        ? cv.dirId
          ? `<label class="cv-j cv-dir"><input type="checkbox" data-cvdir${cv.dirUrl ? " checked" : ""}><span>📺 Añadir el enlace del directo, para que la familia siga el partido en vivo</span></label>`
          : '<p class="hint">Guarda el partido y podrás añadir aquí el enlace del directo.</p>'
        : ""
    }<label class="ci-l">Nota (opcional)<input data-cvf="nota" maxlength="200" placeholder="Ej.: equipación azul, traed la ficha" value="${esc(cv.nota || "")}" autocomplete="off"></label><div class="cv-h"><h3 class="ci-h3">Convocados <b data-cvn>${J.length}</b>${cap ? ` <small class="muted">(máx. ${cap})</small>` : ""}</h3><span><button type="button" class="secondary small" data-cv="todos">Todos</button><button type="button" class="secondary small" data-cv="ninguno">Ninguno</button></span></div>${
      r.length
        ? `<div class="cv-list">${r
            .map(
              (p) =>
                `<label class="cv-j"><input type="checkbox" data-cvp="${p.id}"${cv.ids.includes(p.id) ? " checked" : ""}>${avatar(p)}<span>${dorsal(p) ? `<i class="bdn">${dorsal(p)}</i>` : ""}${esc(p.nombre)}${espTag("partido", cv.fecha, p.id)}</span></label>`,
            )
            .join("")}</div>`
        : '<p class="muted">Añade primero a tus jugadores en Plantilla.</p>'
    }<h3 class="ci-h3">Mensaje</h3>${envQuedan("cv")}<pre class="cv-txt" data-cvt>${esc(cvTexto(cv))}</pre><div class="stack"><a class="primary" data-cv="wa" href="${cvWa()}" target="_blank" rel="noopener">${ic("share", 20)}Enviar por WhatsApp</a>${navigator.share ? `<button type="button" class="secondary" data-cv="share">Compartir…</button>` : ""}<button type="button" class="secondary" data-cv="copiar">Copiar el mensaje</button>${cv.deDraft ? "" : `<button type="button" class="secondary" data-cv="partido">${ic("plus", 20)}Crear el partido con estos convocados</button><button type="button" class="danger" data-cv="borrar">Empezar una convocatoria nueva</button>`}</div>`;
  }
  const cvWa = () => "https://wa.me/?text=" + encodeURIComponent(cvTexto(cv));
  /* Repinta sólo el contador y el mensaje: así no se pierde lo que se está escribiendo */
  function cvRefresca() {
    let box = $("infoBody"),
      t = box.querySelector("[data-cvt]"),
      n = box.querySelector("[data-cvn]"),
      a = box.querySelector("[data-cv=wa]");
    if (t) t.textContent = cvTexto(cv);
    if (n) n.textContent = cvJug(cv).length;
    if (a) a.href = cvWa();
    if (cv.deDraft && state.draft) state.draft.alineacion.conv = cvConvDe(cv);
    cvGuarda();
  }
  async function cvAct(b) {
    let k = b.dataset.cv;
    if (k === "abrir") return cvAbre();
    if (k === "desde") {
      /* Desde «Editar / Nuevo partido»: la convocatoria se rellena con lo que hay en el partido */
      let d = state.draft;
      if (!d) return;
      if ($("date")) d.fecha = $("date").value;
      if ($("rival")) d.rival = $("rival").value.trim();
      let c = d.alineacion.conv || {},
        x = { rival: d.rival, fecha: d.fecha, ids: d.players.map((p) => p.id), deDraft: 1 };
      ["hora", "cita", "lugar"].forEach((q) => c[q] && (x[q] = c[q]));
      x.geo = ubGeo(c.geo);
      /* Partido ya guardado: se puede meter el enlace del directo en el mensaje (si ya está preparado, va marcado) */
      if (state.editing) {
        x.dirId = state.editing;
        if (liveRows[state.editing]) x.dirUrl = liveUrl(liveRows[state.editing]);
      }
      return cvAbre(x);
    }
    if (!cv) return;
    let cap = MODES[state.mode].cap;
    if (k === "todos") {
      cv.ids = roster().map((p) => p.id);
      if (cap && cv.ids.length > cap) {
        cv.ids = cv.ids.slice(0, cap);
        note(`Máximo ${cap} convocados en ${MN().toLowerCase()}. He marcado los ${cap} primeros.`);
      }
      $("infoBody").querySelectorAll("[data-cvp]").forEach((x) => (x.checked = cv.ids.includes(x.dataset.cvp)));
      return cvRefresca();
    }
    if (k === "ninguno") {
      cv.ids = [];
      $("infoBody").querySelectorAll("[data-cvp]").forEach((x) => (x.checked = false));
      return cvRefresca();
    }
    if (k === "wa") {
      if (!cvJug(cv).length) note("Aún no has marcado a ningún convocado.");
      return;
    }
    if ((k === "share" || k === "copiar") && !envPuede("cv", cvClave())) return;
    if (k === "share") {
      try {
        await navigator.share({ text: cvTexto(cv) });
      } catch (e) {}
      return;
    }
    if (k === "copiar") return copiaTexto(cvTexto(cv), "Mensaje copiado. Pégalo en el grupo de WhatsApp.");
    if (k === "borrar") {
      if (!confirm("¿Empezar una convocatoria nueva? Se borra la que tienes ahora.")) return;
      cvBorra();
      cv = cvNuevo();
      $("infoBody").innerHTML = cvHtml();
      render();
      return;
    }
    if (k === "partido") {
      if (viendo) return note(SOLO_VER);
      if (!cv.rival.trim() || !cv.fecha) return note("Pon el rival y el día para crear el partido.");
      $("info").classList.add("hidden");
      if (full("m")) return showInfo("pro");
      state.tab = "partidos";
      state.editing = null;
      resetDraft();
      let d = state.draft;
      d.fecha = cv.fecha;
      d.rival = cv.rival.trim();
      d.players = cvJug(cv).map((p) => ({ id: p.id, nombre: p.nombre, minutes: 0, goals: 0, starter: false }));
      d.alineacion.conv = cvConvDe(cv);
      render();
      note("Partido creado con los convocados. Elige los titulares y guárdalo.", true);
    }
  }
  /* Lo de la convocatoria que se guarda en el partido (con el punto del mapa, v11.44) */
  function cvConvDe(c) {
    let o = { hora: c.hora, cita: c.cita, lugar: c.lugar },
      g = ubGeo(c.geo);
    if (g) o.geo = g;
    return o;
  }
  const cvClave = () => `${cv.fecha}|${String(cv.rival || "").trim().toLowerCase()}`;
  $("info").addEventListener("click", (e) => {
    let b = e.target.closest("[data-cv]");
    if (b && b.dataset.cv === "wa" && cv && !envPuede("cv", cvClave())) {
      e.preventDefault();
      return;
    }
    if (b) cvAct(b).catch((x) => note(x.message || String(x)));
  });
  $("view").addEventListener("click", (e) => {
    let b = e.target.closest("[data-cv]");
    if (b) cvAct(b).catch((x) => note(x.message || String(x)));
  });
  $("info").addEventListener("input", (e) => {
    let k = e.target.dataset.cvf;
    if (!k || !cv) return;
    cv[k] = e.target.value;
    cvRefresca();
  });
  $("info").addEventListener("change", async (e) => {
    if (e.target.hasAttribute("data-cvdir") && cv && cv.dirId) {
      let on = e.target.checked,
        x = liveRows[cv.dirId],
        m = state.matches.find((z) => z.id === cv.dirId);
      if (on && !x) {
        if (!m || !envPuede("pe", cv.dirId)) return (e.target.checked = false);
        x = await liveCrea(m);
        if (!x) return (e.target.checked = false);
      }
      cv.dirUrl = on && x ? liveUrl(x) : "";
      return cvRefresca();
    }
    let id = e.target.dataset.cvp;
    if (!id || !cv) return;
    let cap = MODES[state.mode].cap;
    if (e.target.checked) {
      if (cap && cvJug(cv).length >= cap) {
        e.target.checked = false;
        return note(`Máximo ${cap} convocados en ${MN().toLowerCase()}.`);
      }
      if (!cv.ids.includes(id)) cv.ids.push(id);
    } else cv.ids = cv.ids.filter((x) => x !== id);
    cvRefresca();
  });
  /* --- Vídeos de jugadas (v11.3) ---
     El entrenador sube desde el móvil el vídeo de una jugada (de un partido, de YouTube grabado,
     de otro equipo…) y lo tiene junto a la pizarra para enseñarlo a pantalla completa.
     Se guardan SOLO en este dispositivo (IndexedDB «mf_videos»), sin servidor: no cuestan nada. */
  const VJ_MAX = 500 * 1024 * 1024;
  let vjDbP = null,
    vjUrl = "",
    vjVer = null;
  function vjDb() {
    if (vjDbP) return vjDbP;
    vjDbP = new Promise((ok, ko) => {
      if (!window.indexedDB) return ko(new Error("Este navegador no deja guardar vídeos."));
      let r = indexedDB.open("mf_videos", 1);
      r.onupgradeneeded = () => {
        let s = r.result.createObjectStore("v", { keyPath: "id" });
        s.createIndex("mode", "mode");
      };
      r.onsuccess = () => ok(r.result);
      r.onerror = () => ko(r.error || new Error("No se pudo abrir el almacén de vídeos."));
    });
    vjDbP.catch(() => (vjDbP = null));
    return vjDbP;
  }
  function vjTx(modo, fn) {
    return vjDb().then(
      (db) =>
        new Promise((ok, ko) => {
          let tx = db.transaction("v", modo),
            st = tx.objectStore("v"),
            res;
          let r = fn(st);
          if (r) r.onsuccess = () => (res = r.result);
          tx.oncomplete = () => ok(res);
          tx.onerror = tx.onabort = () => ko(tx.error || new Error("No se pudo guardar el vídeo (¿falta espacio en el móvil?)."));
        }),
    );
  }
  const vjDue = () => `${curUser || ""}:${state.mode}`;
  async function vjLista() {
    let L = (await vjTx("readonly", (st) => st.index("mode").getAll(vjDue()))) || [];
    return L.sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)));
  }
  const vjMb = (n) => (n >= 1048576 ? (n / 1048576).toFixed(n >= 104857600 ? 0 : 1).replace(".", ",") + " MB" : Math.max(1, Math.round(n / 1024)) + " KB");
  function vjSuelta() {
    if (vjUrl) URL.revokeObjectURL(vjUrl);
    vjUrl = "";
    vjVer = null;
  }
  async function vjAbre() {
    vjSuelta();
    let L;
    try {
      L = await vjLista();
    } catch (e) {
      return ciOpen("Vídeos de jugadas", `<p>${esc(e.message || String(e))}</p>`);
    }
    ciOpen(
      "Vídeos de jugadas",
      `<p class="muted">Sube desde el móvil el vídeo de una jugada y enséñalo a pantalla completa cuando quieras. Se guardan <b>solo en este dispositivo</b>${MODES[state.mode] ? " (en " + esc(MN()) + ")" : ""}.</p>${esPro() ? "" : `<p class="muted lim-q">Plan gratuito: ${L.length} de ${LIM.vid} vídeos. Con Pro, ilimitados.</p>`}<label class="primary vj-up">${ic("plus", 20)}Subir un vídeo<input type="file" accept="video/*" data-vjf hidden></label>${
        L.length
          ? `<div class="vj-list">${L.map(
              (v) =>
                `<div class="vj-it"><button type="button" class="ci-opt" data-vj="ver" data-id="${esc(v.id)}">${ic("play", 20)}<span><b>${esc(v.nombre)}</b><small>${esc(fmtDate(String(v.fecha).slice(0, 10)))} · ${vjMb(v.size || 0)}</small></span></button><button type="button" class="ib" data-vj="borrar" data-id="${esc(v.id)}" aria-label="Borrar ${esc(v.nombre)}">${ic("trash", 18)}</button></div>`,
            ).join("")}</div>`
          : `<p class="muted vj-vacio">Todavía no tienes vídeos de jugadas.</p>`
      }`,
    );
  }
  async function vjVerUno(id) {
    let v = await vjTx("readonly", (st) => st.get(id));
    if (!v) return vjAbre();
    vjSuelta();
    vjVer = v;
    vjUrl = URL.createObjectURL(v.blob);
    ciOpen(
      v.nombre,
      `<video class="vj-video" src="${vjUrl}" controls playsinline autoplay></video><div class="stack"><button type="button" class="primary" data-vj="full">${ic("maximize", 20)}Pantalla completa</button><button type="button" class="secondary" data-vj="share">${ic("share", 20)}Compartir o guardar</button>${viendo ? "" : `<button type="button" class="secondary" data-vj="eq">${ic("link", 20)}Compartir con el equipo</button>`}<button type="button" class="secondary" data-vj="lista">${ic("back", 20)}Volver a mis vídeos</button></div>`,
    );
  }
  async function vjSube(f) {
    if (!f) return;
    if (!/^video\//.test(f.type || "video/")) return note("Eso no parece un vídeo.");
    if (!esPro() && (await vjLista()).length >= LIM.vid)
      return proLimite(`En el plan gratuito puedes guardar <b>${LIM.vid} vídeos de jugadas</b> en cada modalidad. Borra alguno para subir otro.`);
    if (f.size > VJ_MAX) return note("El vídeo es muy grande (más de 500 MB). Recórtalo en el móvil y vuelve a subirlo.");
    let def = String(f.name || "").replace(/\.[a-z0-9]+$/i, "").slice(0, 60);
    if (!def || /^(img|vid|mov|trim|video|pxl)[_-]?\d/i.test(def)) def = "Jugada " + fmtDate(ymd(new Date()));
    let n = prompt("Ponle un nombre a la jugada:", def);
    if (n === null) return;
    n = n.trim().slice(0, 60) || def;
    note("Guardando el vídeo…", true);
    let v = { id: "v" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), mode: vjDue(), nombre: n, fecha: new Date().toISOString(), size: f.size, type: f.type || "video/mp4", blob: f };
    await vjTx("readwrite", (st) => st.put(v));
    note("Vídeo guardado en este dispositivo.", true);
    vjAbre();
  }
  async function vjAct(b) {
    let k = b.dataset.vj,
      id = b.dataset.id;
    if (k === "ver") return vjVerUno(id);
    if (k === "lista") return vjAbre();
    if (k === "borrar") {
      if (!confirm("¿Borrar este vídeo de este dispositivo?")) return;
      await vjTx("readwrite", (st) => st.delete(id));
      note("Vídeo borrado.", true);
      return vjAbre();
    }
    let vd = $("infoBody").querySelector(".vj-video");
    if (k === "full" && vd) {
      let fn = vd.requestFullscreen || vd.webkitRequestFullscreen || vd.webkitEnterFullscreen;
      if (fn)
        try {
          await fn.call(vd);
        } catch (e) {}
      try {
        await vd.play();
      } catch (e) {}
      return;
    }
    if (k === "eq" && vjVer) return espSubeVideo(vjVer.blob, vjVer.nombre);
    if (k === "share" && vjVer) {
      let ext = /webm/.test(vjVer.type) ? "webm" : /quicktime/.test(vjVer.type) ? "mov" : "mp4",
        nom = vjVer.nombre.replace(/[^\wáéíóúñü -]+/gi, "").trim().replace(/\s+/g, "-").toLowerCase() || "jugada";
      return shareOrSave(new Blob([vjVer.blob], { type: vjVer.type }), `${nom}.${ext}`, vjVer.nombre, "Vídeo descargado.");
    }
  }
  $("info").addEventListener("click", (e) => {
    let b = e.target.closest("[data-vj]");
    if (b) vjAct(b).catch((x) => note(x.message || String(x)));
  });
  $("info").addEventListener("change", (e) => {
    if (!e.target.matches("[data-vjf]")) return;
    let f = e.target.files && e.target.files[0];
    e.target.value = "";
    vjSube(f).catch((x) => note(x.message || String(x)));
  });
  $("closeInfo").addEventListener("click", () => {
    if (dispBloq) return doLogout();
    let vd = $("infoBody").querySelector(".vj-video");
    if (vd) vd.pause();
    vjSuelta();
    /* La tarjeta de la convocatoria en Partidos se pone al día al cerrar */
    if ($("infoBody").querySelector("[data-cvt]")) render();
  });
  function ciPanel() {
    if (!state.ciOk) return "";
    let L = state.circs;
    return `<section class="panel ci-panel"><div class="bar"><div><div class="kicker">Fuerza · coordinación · velocidad</div><h2 class="h2s">Circuitos</h2><p class="muted">${viendo ? "Ejercicios con el peso del cuerpo, aptos para fútbol base." : `Mis circuitos guardados${plan === "pro" ? "" : ": " + L.length + " / " + CI_MAX}`}</p></div>${viendo ? "" : `<button type="button" class="primary small" data-ci="nuevomis">${ic("plus", 18)}Circuito</button>`}</div><div class="btools"><button type="button" class="secondary small" data-ci="biblio">Biblioteca de ejercicios</button></div>${
      viendo
        ? ""
        : L.length
          ? L.map(
              (x) =>
                `<div class="row ci-row"><div class="info"><strong>${esc(x.c.nombre)}</strong><small>${ciMeta(x.c)}</small></div><div class="ci-acc"><button type="button" class="ib" data-ci="runmis" data-cid="${x.id}" aria-label="Iniciar ${esc(x.c.nombre)}">▶</button><button type="button" class="ib" data-ci="editmis" data-cid="${x.id}" aria-label="Editar ${esc(x.c.nombre)}">${ic("pencil", 18)}</button><button type="button" class="ib" data-ci="delmis" data-cid="${x.id}" aria-label="Borrar ${esc(x.c.nombre)}">${ic("trash", 18)}</button></div></div>`,
            ).join("")
          : `<p class="muted">Aún no tienes circuitos guardados. Crea uno o empieza con una plantilla: fuerza básica, coordinación, velocidad, prevención de lesiones o calentamiento.</p>`
    }</section>`;
  }
  /* --- Editor (en la ventana de información) --- */
  function ciEditorHtml() {
    let e = ciEd,
      c = e.c,
      sel = (f, L, suf) =>
        `<select data-cif="${f}">${L.map((v) => `<option value="${v}"${+c[f] === v ? " selected" : ""}>${v}${suf}</option>`).join("")}</select>`;
    if (e.vista === "lib") return ciBiblioHtml(true);
    if (e.vista === "propio")
      return `<p>Escribe un ejercicio tuyo. Se guarda dentro de este circuito.</p><label class="ci-l">Nombre<input data-cip="n" maxlength="60" placeholder="Ej.: Saltos a la comba" autocomplete="off"></label><label class="ci-l">Cómo se hace (opcional)<textarea data-cip="d" maxlength="300" rows="3" placeholder="Explícalo en pocas palabras"></textarea></label><div class="stack"><button type="button" class="primary" data-ci="propiook">Añadir al circuito</button><button type="button" class="secondary" data-ci="volver">Volver al circuito</button></div>`;
    if (e.vista === "plant")
      return `<p>Elige una plantilla o uno de tus circuitos. Se copian sus ejercicios y tiempos, y luego puedes cambiarlos.</p><h3 class="ci-h3">Plantillas</h3>${CI_PLANT.map((p, i) => [p, i])
        .filter((x) => !x[0].m || x[0].m === state.mode)
        .sort((a, b) => (b[0].m ? 1 : 0) - (a[0].m ? 1 : 0))
        .map(([p, i]) => `<button type="button" class="ci-opt${ciPlantLibre(p) ? "" : " lock"}" data-ci="usaplant" data-i="${i}"><b>${p.m ? `<i class="ci-mod">${esc(MN(p.m))}</i> ` : ""}${esc(p.nombre)}${ciPlantLibre(p) ? "" : ' <i class="est-pro">PRO</i>'}</b><small>${ciMeta(p)}</small></button>`)
        .join("")}${state.circs.length ? `<h3 class="ci-h3">Mis circuitos</h3>${state.circs.map((x) => `<button type="button" class="ci-opt" data-ci="usamis" data-cid="${x.id}"><b>${esc(x.c.nombre)}</b><small>${ciMeta(x.c)}</small></button>`).join("")}` : ""}<div class="stack"><button type="button" class="secondary" data-ci="volver">Volver al circuito</button></div>`;
    return `<label class="ci-l">Nombre del circuito<input data-cif="nombre" maxlength="60" value="${esc(c.nombre)}" autocomplete="off"></label><div class="ci-tiempos"><div class="ci-tl"><span>Trabajo de cada ejercicio</span>${ciMmss("trabajo", c.trabajo)}</div><div class="ci-tl"><span>Descanso</span>${ciMmss("descanso", c.descanso)}</div><label>Series${sel("series", [1, 2, 3, 4, 5, 6], "")}</label><div class="ci-tl"><span>Pausa entre series</span>${ciMmss("pausa", c.pausa)}</div></div><p class="muted ci-ayt">Escribe los minutos y segundos que quieras. Si un ejercicio necesita otro tiempo, cámbialo en su ⏱.</p><p class="muted" data-ci-meta>${c.est.length ? ciMeta(c) : "Añade ejercicios al circuito."}</p>${
      c.est.length
        ? `<ol class="ci-est">${c.est
            .map(
              (s, i) =>
                `<li>${ciPicDe(s) ? ciPic(ciPicDe(s), 40) : '<span class="ci-num">' + (i + 1) + "</span>"}<div class="info"><strong>${esc(s.n)}</strong>${s.d ? `<small>${esc(s.d)}</small>` : ""}</div><div class="ci-acc"><button type="button" class="ib" data-ci="sube" data-i="${i}" aria-label="Subir"${i ? "" : " disabled"}>↑</button><button type="button" class="ib" data-ci="baja" data-i="${i}" aria-label="Bajar"${i < c.est.length - 1 ? "" : " disabled"}>↓</button><button type="button" class="ib" data-ci="fuera" data-i="${i}" aria-label="Quitar ${esc(s.n)}">${ic("x", 18)}</button></div><div class="ci-et${s.t ? " mio" : ""}"><span>⏱ Tiempo</span>${ciMmss("t", s.t, i, c.trabajo)}<button type="button" class="ci-et0" data-ci="tgen" data-i="${i}">Usar el general</button></div></li>`,
            )
            .join("")}</ol>`
        : ""
    }<div class="btools ci-tools"><button type="button" class="secondary small" data-ci="lib">${ic("plus", 18)}Ejercicio de la biblioteca</button><button type="button" class="secondary small" data-ci="propio">${ic("plus", 18)}Ejercicio propio</button><button type="button" class="secondary small" data-ci="plant">Usar una plantilla</button></div>${
      e.dest === "tr" ? `<label class="ci-chk"><input type="checkbox" data-cif="guardar"${e.guardar ? " checked" : ""}> Guardar también en «Mis circuitos» para reutilizarlo</label>` : ""
    }<div class="stack"><button type="button" class="primary" data-ci="ok">${e.dest === "tr" ? "Guardar en el entreno" : "Guardar circuito"}</button></div>`;
  }
  /* Campo de tiempo libre: minutos + segundos. f = trabajo | descanso | pausa | t (de un ejercicio) */
  function ciMmss(f, v, i, gen) {
    let nom = { trabajo: "trabajo", descanso: "descanso", pausa: "pausa entre series", t: "este ejercicio" }[f],
      vacio = f === "t" && !v,
      ref = vacio ? gen : v,
      m = Math.floor(ref / 60),
      sg = ref % 60,
      di = i === undefined ? "" : ` data-i="${i}"`,
      at = (u) => `type="number" inputmode="numeric" pattern="[0-9]*" min="0" max="${u === "m" ? 30 : 59}" data-cim="${f}" data-u="${u}"${di}`;
    return `<span class="ci-mmss${vacio ? " gen" : ""}"><input ${at("m")} aria-label="Minutos de ${nom}" ${vacio ? `value="" placeholder="${m}"` : `value="${m}"`}><i>min</i><input ${at("s")} aria-label="Segundos de ${nom}" ${vacio ? `value="" placeholder="${sg}"` : `value="${sg}"`}><i>s</i></span>`;
  }
  function ciLeeMmss(inp) {
    let box = inp.closest(".ci-mmss"),
      m = box.querySelector('[data-u="m"]'),
      s = box.querySelector('[data-u="s"]');
    if (m.value === "" && s.value === "") return null;
    return (+m.value || 0) * 60 + (+s.value || 0);
  }
  function ciPintaMmss(inp, v) {
    let box = inp.closest(".ci-mmss");
    box.querySelector('[data-u="m"]').value = Math.floor(v / 60);
    box.querySelector('[data-u="s"]').value = v % 60;
    box.classList.remove("gen");
  }
  function ciBiblioHtml(conAdd) {
    let cat = (ciEd && ciEd.cat) || ciCat;
    return `<p>${conAdd ? "Toca «Añadir» para meter un ejercicio en el circuito." : "Ejercicios con el peso del cuerpo, aptos para fútbol base. Ajusta el tiempo a la edad: con los pequeños, menos tiempo y más descanso."}</p><div class="ci-cats" role="group" aria-label="Tipo de ejercicio">${CI_CAT.map((k) => `<button type="button" class="chip${k[0] === cat ? " on" : ""}" data-ci="cat" data-k="${k[0]}" aria-pressed="${k[0] === cat}">${k[1]}</button>`).join("")}</div>${ciPrevIntro(cat)}<div class="ci-lib">${CI_EJ.filter((x) => x[1] === cat && ciMod(x[0]))
      .map((x) => {
        let M = CI_META[x[0]],
          ok = ciLibre(x[0]);
        return `<div class="ci-ej${ok ? "" : " lock"}">${ciPic(x[2])}<div class="info"><strong>${esc(x[3])}${M && M.top && !esPro() ? ' <i class="est-top">TOP</i>' : ""}${ok ? "" : ' <i class="est-pro">PRO</i>'}</strong>${M ? `<span class="ci-zona">${esc(M.z)}${M.m ? " · " + esc(M.m.split(" ").map((k) => MN(k)).join(", ")) : ""}</span>` : ""}<small>${ok ? esc(x[4]) : "Disponible con el plan Pro."}</small></div>${conAdd ? `<button type="button" class="secondary small" data-ci="add" data-e="${x[0]}">${ok ? (ciEd.c.est.some((s) => s.e === x[0]) ? "✓ Otra vez" : "Añadir") : "🔒 Pro"}</button>` : ""}</div>`;
      })
      .join("")}</div>${conAdd ? `<div class="stack"><button type="button" class="primary" data-ci="volver">Volver al circuito (${ciEd.c.est.length})</button></div>` : ""}`;
  }
  let ciCat = "fuerza";
  /* Cabecera de las categorías nuevas (v11.64): para qué modalidad son y qué es gratis. */
  function ciPrevIntro(cat) {
    if (cat !== "prev" && cat !== "arr") return "";
    let L = CI_EJ.filter((x) => x[1] === cat && ciMod(x[0])),
      top = L.filter((x) => CI_META[x[0]] && CI_META[x[0]].top).length;
    return `<p class="hint ci-prev">${
      cat === "prev"
        ? `Ejercicios para <b>evitar lesiones</b> de rodilla, cuádriceps, aductores, isquios y tobillo, elegidos para <b>${esc(MN())}</b>. Haz 2 o 3 a la semana, mejor al principio del entreno o en el calentamiento.`
        : `Ejercicios para <b>arrancar más rápido</b>, elegidos para <b>${esc(MN())}</b>${state.mode === "fs" ? ": salidas de 3-5 m, frenadas y cambios de dirección, como en la pista" : state.mode === "11" ? ": aceleraciones de 10 a 30 m y sprints repetidos" : ": salidas cortas, reacción y sprints repetidos"}. Siempre con el cuerpo fresco, después de calentar.`
    }${esPro() ? "" : ` Gratis: los ${top} marcados TOP; con el plan Pro, los ${L.length}.`} Los de las otras modalidades salen al cambiar de modalidad.</p>`;
  }
  function ciPinta(scroll) {
    let t = ciEd.dest === "tr" ? "Circuito del entreno" : ciEd.id ? "Editar circuito" : "Nuevo circuito";
    if (ciEd.vista === "lib") t = "Biblioteca de ejercicios";
    if (ciEd.vista === "propio") t = "Ejercicio propio";
    if (ciEd.vista === "plant") t = "Plantillas";
    let y = $("infoBody").scrollTop;
    ciOpen(t, ciEditorHtml());
    $("infoBody").scrollTop = scroll ? 0 : y;
  }
  function ciNuevoBorrador() {
    return { nombre: "Circuito", trabajo: 30, descanso: 15, series: 3, pausa: 60, est: [] };
  }
  async function ciGuardarMis(c, id) {
    if (!id && plan !== "pro" && state.circs.length >= CI_MAX) {
      ciOpen("Plan Pro", ciLimiteHtml());
      return false;
    }
    if (id) {
      let r = await db.from("circuitos").update({ nombre: c.nombre, datos: c }).eq("id", id);
      if (r.error) return note(r.error.message), false;
      let x = state.circs.find((x) => x.id === id);
      if (x) x.c = c;
      return true;
    }
    let row = { id: crypto.randomUUID(), owner_id: curUser, nombre: c.nombre, datos: c };
    let r = await db.from("circuitos").insert(row);
    if (r.error) {
      if (/LIMITE_PLAN/.test(r.error.message || "")) ciOpen("Plan Pro", ciLimiteHtml());
      else note(r.error.message);
      return false;
    }
    state.circs.push({ id: row.id, c });
    return true;
  }
  async function ciAct(b) {
    let k = b.dataset.ci,
      t = b.dataset.id && state.trainings.find((x) => x.id === b.dataset.id),
      m = b.dataset.cid && state.circs.find((x) => x.id === b.dataset.cid);
    if (k === "biblio") {
      ciEd = null;
      return ciOpen("Biblioteca de ejercicios", ciBiblioHtml(false));
    }
    if (k === "cat") {
      ciCat = b.dataset.k;
      if (ciEd) {
        ciEd.cat = ciCat;
        return ciPinta(true);
      }
      return ciOpen("Biblioteca de ejercicios", ciBiblioHtml(false));
    }
    if (k === "run" && t) return ciCorre(ciDe(t.circuito));
    if (k === "runmis" && m) return ciCorre(m.c);
    if (viendo) return note(SOLO_VER);
    if (k === "nuevo" && t) {
      ciEd = { dest: "tr", id: t.id, c: ciNuevoBorrador(), vista: "plant", cat: ciCat, guardar: false };
      return ciPinta(true);
    }
    if (k === "editar" && t) {
      ciEd = { dest: "tr", id: t.id, c: ciDe(t.circuito), vista: "edit", cat: ciCat, guardar: false };
      return ciPinta(true);
    }
    if (k === "quitar" && t) {
      if (!confirm("¿Quitar el circuito de este entreno? Si lo tienes en «Mis circuitos», allí sigue.")) return;
      await trSave(t, { circuito: null });
      render();
      return note("Circuito quitado del entreno.", true);
    }
    if (k === "nuevomis") {
      if (plan !== "pro" && state.circs.length >= CI_MAX) return ciOpen("Plan Pro", ciLimiteHtml());
      ciEd = { dest: "mis", id: null, c: ciNuevoBorrador(), vista: "plant", cat: ciCat };
      return ciPinta(true);
    }
    if (k === "editmis" && m) {
      ciEd = { dest: "mis", id: m.id, c: ciCopia(m.c), vista: "edit", cat: ciCat };
      return ciPinta(true);
    }
    if (k === "delmis" && m) {
      if (!confirm(`¿Borrar el circuito «${m.c.nombre}»? Los entrenos que ya lo tienen lo conservan.`)) return;
      let r = await db.from("circuitos").delete().eq("id", m.id);
      if (r.error) return note(r.error.message);
      state.circs = state.circs.filter((x) => x !== m);
      render();
      return note("Circuito borrado.", true);
    }
    if (!ciEd) return;
    let c = ciEd.c,
      i = +b.dataset.i;
    if (k === "lib" || k === "propio" || k === "plant") {
      ciEd.vista = k;
      return ciPinta(true);
    }
    if (k === "volver") {
      ciEd.vista = "edit";
      return ciPinta(true);
    }
    if (k === "add") {
      if (!ciLibre(b.dataset.e)) return note(`«${ciEj(b.dataset.e)[3]}» es del plan Pro. Gratis tienes los marcados como TOP; con Pro, todos los de prevención y arrancada.`);
      if (c.est.length >= 20) return note("Un circuito puede tener hasta 20 ejercicios.");
      c.est.push(ciEst(b.dataset.e));
      ciPinta(false);
      return note("Añadido: " + ciEj(b.dataset.e)[3] + ".", true);
    }
    if (k === "propiook") {
      let n = ($("infoBody").querySelector("[data-cip=n]").value || "").trim(),
        d = ($("infoBody").querySelector("[data-cip=d]").value || "").trim();
      if (!n) return note("Escribe el nombre del ejercicio.");
      if (c.est.length >= 20) return note("Un circuito puede tener hasta 20 ejercicios.");
      c.est.push({ e: null, n: n.slice(0, 60), d: d.slice(0, 300) });
      ciEd.vista = "edit";
      return ciPinta(true);
    }
    if (k === "usaplant" || k === "usamis") {
      let src = k === "usaplant" ? CI_PLANT[i] : m && m.c;
      if (!src) return;
      if (k === "usaplant" && !ciPlantLibre(src)) return note(`«${src.nombre}» es del plan Pro. En el plan gratuito tienes las plantillas de prevención de cada modalidad; con Pro, todas.`);
      ciEd.c = ciLimpio(ciCopia(src));
      ciEd.vista = "edit";
      return ciPinta(true);
    }
    if (k === "sube" || k === "baja") {
      let j = k === "sube" ? i - 1 : i + 1;
      if (j < 0 || j >= c.est.length) return;
      [c.est[i], c.est[j]] = [c.est[j], c.est[i]];
      return ciPinta(false);
    }
    if (k === "tgen") {
      if (c.est[i]) delete c.est[i].t;
      return ciPinta(false);
    }
    if (k === "fuera") {
      c.est.splice(i, 1);
      return ciPinta(false);
    }
    if (k === "ok") {
      let v = ciLimpio(c);
      if (!v.est.length) return note("Añade al menos un ejercicio al circuito.");
      b.disabled = true;
      try {
        if (ciEd.dest === "tr") {
          let tr = state.trainings.find((x) => x.id === ciEd.id);
          if (!tr) return;
          await trSave(tr, { circuito: v });
          if (ciEd.guardar && !(await ciGuardarMis(ciCopia(v), null))) return render();
        } else if (!(await ciGuardarMis(v, ciEd.id))) return;
      } finally {
        b.disabled = false;
      }
      $("info").classList.add("hidden");
      ciEd = null;
      render();
      return note("Circuito guardado.", true);
    }
  }
  $("view").addEventListener("click", (e) => {
    let b = e.target.closest("[data-ci]");
    if (b) ciAct(b).catch((x) => note(x.message || String(x)));
  });
  $("info").addEventListener("click", (e) => {
    let b = e.target.closest("[data-ci]");
    if (b) ciAct(b).catch((x) => note(x.message || String(x)));
  });
  $("info").addEventListener("change", (e) => {
    let f = e.target.dataset.cif;
    if (!f || !ciEd) return;
    if (f === "guardar") return (ciEd.guardar = e.target.checked);
    ciEd.c[f] = f === "nombre" ? e.target.value.slice(0, 60) : +e.target.value;
    let mt = $("infoBody").querySelector("[data-ci-meta]");
    if (mt && ciEd.c.est.length) mt.textContent = ciMeta(ciEd.c);
  });
  $("info").addEventListener("input", (e) => {
    if (e.target.dataset.cif === "nombre" && ciEd) ciEd.c.nombre = e.target.value.slice(0, 60);
  });
  /* Tiempos libres: se guardan al salir del campo (change) */
  $("info").addEventListener("change", (e) => {
    let inp = e.target,
      f = inp.dataset && inp.dataset.cim;
    if (!f || !ciEd) return;
    let c = ciEd.c,
      v = ciLeeMmss(inp);
    if (f === "t") {
      let s = c.est[+inp.dataset.i];
      if (!s) return;
      if (v === null || v === 0) delete s.t;
      else (s.t = ciClamp(v, "t")), ciPintaMmss(inp, s.t);
      inp.closest(".ci-et").classList.toggle("mio", !!s.t);
    } else {
      c[f] = ciClamp(v === null ? CI_LIM[f][0] : v, f);
      ciPintaMmss(inp, c[f]);
      if (f === "trabajo")
        $("infoBody").querySelectorAll('.ci-mmss.gen [data-cim="t"]').forEach((x) => {
          x.placeholder = x.dataset.u === "m" ? Math.floor(c.trabajo / 60) : c.trabajo % 60;
        });
    }
    let mt = $("infoBody").querySelector("[data-ci-meta]");
    if (mt && c.est.length) mt.textContent = ciMeta(c);
  });
  /* --- Cronómetro del circuito (pantalla completa, pita al cambiar) --- */
  let ciRun = null;
  function ciFases(c) {
    let F = [{ k: "prep", d: 10, i: 0, s: 0 }],
      n = c.est.length;
    for (let s = 0; s < c.series; s++) {
      for (let i = 0; i < n; i++) {
        F.push({ k: "work", d: ciT(c, c.est[i]), i, s });
        if (i < n - 1 && c.descanso) F.push({ k: "rest", d: c.descanso, i: i + 1, s });
      }
      if (s < c.series - 1 && c.pausa) F.push({ k: "pausa", d: c.pausa, i: 0, s: s + 1 });
    }
    F.push({ k: "fin", d: 0, i: n - 1, s: c.series - 1 });
    return F;
  }
  function ciSon() {
    try {
      return localStorage.getItem("mf_ci_son") !== "0";
    } catch (e) {
      return true;
    }
  }
  function ciPita(f, ms) {
    let r = ciRun;
    if (!r || !r.ac || !ciSon()) return;
    try {
      let o = r.ac.createOscillator(),
        g = r.ac.createGain(),
        t0 = r.ac.currentTime;
      o.frequency.value = f;
      o.type = "square";
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.25, t0 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + ms / 1000);
      o.connect(g);
      g.connect(r.ac.destination);
      o.start(t0);
      o.stop(t0 + ms / 1000 + 0.02);
    } catch (e) {}
  }
  function ciCorre(c) {
    if (!c || !c.est.length) return;
    ciPara();
    let box = document.createElement("div");
    box.className = "cto";
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-modal", "true");
    box.setAttribute("aria-label", "Circuito: " + c.nombre);
    document.body.appendChild(box);
    document.body.classList.add("cam-on");
    let AC = window.AudioContext || window.webkitAudioContext;
    ciRun = { c, F: ciFases(c), p: 0, box, fin: 0, pausa: false, resto: 0, ult: -1, ac: null };
    try {
      if (AC) {
        ciRun.ac = new AC();
        if (ciRun.ac.resume) ciRun.ac.resume();
      }
    } catch (e) {}
    ciLuz();
    box.addEventListener("click", (e) => {
      let b = e.target.closest("[data-cto]");
      if (b) ciBoton(b.dataset.cto);
    });
    ciFase(0);
    ciRun.tm = setInterval(ciTic, 200);
  }
  function ciFase(p, desde) {
    let r = ciRun;
    r.p = Math.max(0, Math.min(p, r.F.length - 1));
    let f = r.F[r.p];
    r.fin = (desde || Date.now()) + f.d * 1000;
    r.ult = -1;
    if (f.k === "fin") {
      ciPita(1320, 250);
      setTimeout(() => ciPita(1320, 250), 350);
      setTimeout(() => ciPita(1760, 600), 700);
      if (navigator.vibrate) try { navigator.vibrate([200, 100, 200, 100, 400]); } catch (e) {}
    } else if (f.k === "work") {
      ciPita(1320, 500);
      if (navigator.vibrate) try { navigator.vibrate(300); } catch (e) {}
    } else if (r.p) ciPita(660, 400);
    ciPintaRun();
  }
  function ciTic() {
    let r = ciRun;
    if (!r || r.pausa) return;
    let f = r.F[r.p];
    if (f.k === "fin") return;
    let q = r.fin - Date.now();
    if (q <= 0) {
      let fin = r.fin;
      /* si el móvil se ha dormido un rato, avanza las fases que ya han pasado */
      let p = r.p + 1;
      while (p < r.F.length - 1 && fin + r.F[p].d * 1000 <= Date.now()) fin += r.F[p++].d * 1000;
      return ciFase(p, fin);
    }
    let s = Math.ceil(q / 1000);
    if (s !== r.ult) {
      r.ult = s;
      if (s <= 3 && f.d > 3) ciPita(880, 120);
      let t = r.box.querySelector("[data-cto-t]"),
        bar = r.box.querySelector("[data-cto-b]");
      if (t) t.textContent = s >= 60 ? Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0") : String(s);
      if (bar) bar.style.width = Math.max(0, Math.min(100, 100 - (q * 100) / (f.d * 1000))) + "%";
    }
  }
  function ciPintaRun() {
    let r = ciRun,
      c = r.c,
      f = r.F[r.p],
      s = c.est[f.i] || c.est[0],
      sigF = r.F.slice(r.p + 1).find((x) => x.k === "work"),
      sig = sigF && (f.k === "work" ? c.est[sigF.i] : null),
      lab = { prep: "Prepárate", work: "¡Vamos!", rest: "Descansa", pausa: "Pausa entre series", fin: "¡Circuito terminado!" }[f.k],
      pic = ciPicDe(s);
    r.box.className = "cto ph-" + f.k + (r.pausa ? " parado" : "");
    if (f.k === "fin") {
      r.box.innerHTML = `<div class="cto-in"><div class="cto-ph">${lab}</div><p class="cto-fin">${esc(c.nombre)}<br>${c.est.length} ejercicios · ${c.series} ${c.series === 1 ? "serie" : "series"} · ${ciSeg(ciTotal(c))}</p><div class="cto-btns"><button type="button" class="secondary" data-cto="otra">Repetir</button><button type="button" class="primary" data-cto="x">Cerrar</button></div></div>`;
      return;
    }
    r.box.innerHTML = `<div class="cto-in"><div class="cto-top"><span>Serie <b>${f.s + 1}</b>/${c.series} · Ejercicio <b>${f.i + 1}</b>/${c.est.length}</span><button type="button" class="ib cto-x" data-cto="x" aria-label="Terminar el circuito">${ic("x", 22)}</button></div><div class="cto-ph">${r.pausa ? "En pausa" : lab}</div><div class="cto-t" data-cto-t aria-live="off">${f.d >= 60 ? Math.floor(f.d / 60) + ":" + String(f.d % 60).padStart(2, "0") : f.d}</div><div class="cto-bar" aria-hidden="true"><i data-cto-b></i></div><div class="cto-ej">${f.k === "work" ? "" : '<div class="kicker">' + (f.k === "rest" || f.k === "prep" || f.k === "pausa" ? "Ahora viene" : "") + "</div>"}${pic ? ciPic(pic, 84) : ""}<b>${esc(s.n)}</b>${s.d ? `<p>${esc(s.d)}</p>` : ""}</div>${sig ? `<p class="cto-sig">Después: ${esc(sig.n)}</p>` : ""}<div class="cto-btns"><button type="button" class="secondary" data-cto="prev" aria-label="Fase anterior">« Atrás</button><button type="button" class="primary" data-cto="pausa">${r.pausa ? "▶ Seguir" : "❚❚ Pausa"}</button><button type="button" class="secondary" data-cto="next" aria-label="Saltar a la siguiente fase">Saltar »</button></div><button type="button" class="cto-son" data-cto="son" aria-pressed="${ciSon()}">${ciSon() ? "🔊 Sonido activado" : "🔇 Sin sonido"}</button></div>`;
    r.ult = -1;
    if (r.pausa) {
      let q = r.resto,
        s2 = Math.ceil(q / 1000),
        t = r.box.querySelector("[data-cto-t]"),
        bar = r.box.querySelector("[data-cto-b]");
      t.textContent = s2 >= 60 ? Math.floor(s2 / 60) + ":" + String(s2 % 60).padStart(2, "0") : String(s2);
      bar.style.width = 100 - (q * 100) / (f.d * 1000) + "%";
    } else ciTic();
  }
  function ciBoton(k) {
    let r = ciRun;
    if (!r) return;
    if (r.ac && r.ac.state === "suspended" && r.ac.resume) r.ac.resume();
    if (k === "x") {
      if (r.F[r.p].k !== "fin" && r.p > 0 && !confirm("¿Terminar el circuito?")) return;
      return ciPara();
    }
    if (k === "otra") return ciFase(0);
    if (k === "son") {
      try {
        localStorage.setItem("mf_ci_son", ciSon() ? "0" : "1");
      } catch (e) {}
      return ciPintaRun();
    }
    if (k === "pausa") {
      if (r.pausa) {
        r.pausa = false;
        r.fin = Date.now() + r.resto;
      } else {
        r.pausa = true;
        r.resto = Math.max(0, r.fin - Date.now());
      }
      return ciPintaRun();
    }
    if (k === "next" || k === "prev") {
      r.pausa = false;
      return ciFase(r.p + (k === "next" ? 1 : -1));
    }
  }
  function ciPara() {
    let r = ciRun;
    if (!r) return;
    clearInterval(r.tm);
    luzQuita("ci");
    try {
      if (r.ac && r.ac.close) r.ac.close();
    } catch (e) {}
    r.box.remove();
    if (!document.querySelector(".cam")) document.body.classList.remove("cam-on");
    ciRun = null;
  }
  /* ===== Pantalla siempre encendida (v11.43) =====
     Mientras está abierta la cámara (grabar el partido o el entreno, emitir) o corre un circuito.
     Usa el Wake Lock del navegador y, si no existe (iPhone/iPad con iOS antiguo) o falla (ahorro de
     batería en Android), un vídeo mudo y diminuto en bucle, que también evita que se bloquee.
     En iPhone/iPad se usan los dos, porque en la app de la pantalla de inicio el Wake Lock no siempre funciona.
     Al volver a la app (el sistema suelta el bloqueo al salir) se pide otra vez. */
  /* Vídeo negro de 64×64, 2 s, con audio en silencio (3 KB). Va dentro del código y se abre como blob:
     así funciona sin cobertura y lo permite la política de seguridad (media-src blob:). */
  const LUZ_MP4 = "AAAAIGZ0eXBpc29tAAACAGlzb21pc28yYXZjMW1wNDEAAAdRbW9vdgAAAGxtdmhkAAAAAAAAAAAAAAAAAAAD6AAAB9AAAQAAAQAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAwAAAup0cmFrAAAAXHRraGQAAAADAAAAAAAAAAAAAAABAAAAAAAAB9AAAAAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAAEAAAABAAAAAAAAkZWR0cwAAABxlbHN0AAAAAAAAAAEAAAfQAAAAAAABAAAAAAJibWRpYQAAACBtZGhkAAAAAAAAAAAAAAAAAAAoAAAAUABVxAAAAAAALWhkbHIAAAAAAAAAAHZpZGUAAAAAAAAAAAAAAABWaWRlb0hhbmRsZXIAAAACDW1pbmYAAAAUdm1oZAAAAAEAAAAAAAAAAAAAACRkaW5mAAAAHGRyZWYAAAAAAAAAAQAAAAx1cmwgAAAAAQAAAc1zdGJsAAAAuXN0c2QAAAAAAAAAAQAAAKlhdmMxAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAAAAEAAQABIAAAASAAAAAAAAAABFUxhdmM2MC4zMS4xMDIgbGlieDI2NAAAAAAAAAAAAAAAGP//AAAAL2F2Y0MBQsAK/+EAF2dCwArZBCbARAAAAwAEAAADAFA8SJkgAQAFaMuDyyAAAAAQcGFzcAAAAAEAAAABAAAAFGJ0cnQAAAAAAAANNAAADTQAAAAYc3R0cwAAAAAAAAABAAAAFAAABAAAAAAUc3RzcwAAAAAAAAABAAAAAQAAABxzdHNjAAAAAAAAAAEAAAABAAAAAQAAAAEAAABkc3RzegAAAAAAAAAAAAAAFAAAAo8AAAAKAAAACgAAAAoAAAAKAAAACgAAAAoAAAAKAAAACgAAAAoAAAAKAAAACgAAAAoAAAAKAAAACgAAAAoAAAAKAAAACgAAAAoAAAAKAAAAYHN0Y28AAAAAAAAAFAAAB5YAAAoxAAAKQwAAClUAAApnAAAKeQAACosAAAqhAAAKswAACsUAAArXAAAK6QAACvsAAAsNAAALIwAACzUAAAtHAAALWQAAC2sAAAt9AAADkXRyYWsAAABcdGtoZAAAAAMAAAAAAAAAAAAAAAIAAAAAAAAH0AAAAAAAAAAAAAAAAQEAAAAAAQAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAACRlZHRzAAAAHGVsc3QAAAAAAAAAAQAAB9AAAAQAAAEAAAAAAwltZGlhAAAAIG1kaGQAAAAAAAAAAAAAAAAAAFYiAACwRFXEAAAAAAAtaGRscgAAAAAAAAAAc291bgAAAAAAAAAAAAAAAFNvdW5kSGFuZGxlcgAAAAK0bWluZgAAABBzbWhkAAAAAAAAAAAAAAAkZGluZgAAABxkcmVmAAAAAAAAAAEAAAAMdXJsIAAAAAEAAAJ4c3RibAAAAH5zdHNkAAAAAAAAAAEAAABubXA0YQAAAAAAAAABAAAAAAAAAAAAAQAQAAAAAFYiAAAAAAA2ZXNkcwAAAAADgICAJQACAASAgIAXQBUAAAAAAD6AAAADAgWAgIAFE4hW5QAGgICAAQIAAAAUYnRydAAAAAAAAD6AAAADAgAAACBzdHRzAAAAAAAAAAIAAAAsAAAEAAAAAAEAAABEAAAAcHN0c2MAAAAAAAAACAAAAAEAAAABAAAAAQAAAAIAAAADAAAAAQAAAAMAAAACAAAAAQAAAAgAAAADAAAAAQAAAAkAAAACAAAAAQAAAA8AAAADAAAAAQAAABAAAAACAAAAAQAAABUAAAADAAAAAQAAAMhzdHN6AAAAAAAAAAAAAAAtAAAAFQAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAAZHN0Y28AAAAAAAAAFQAAB4EAAAolAAAKOwAACk0AAApfAAAKcQAACoMAAAqVAAAKqwAACr0AAArPAAAK4QAACvMAAAsFAAALFwAACy0AAAs/AAALUQAAC2MAAAt1AAALhwAAABpzZ3BkAQAAAHJvbGwAAAACAAAAAf//AAAAHHNiZ3AAAAAAcm9sbAAAAAEAAAAtAAAAAQAAAGJ1ZHRhAAAAWm1ldGEAAAAAAAAAIWhkbHIAAAAAAAAAAG1kaXJhcHBsAAAAAAAAAAAAAAAALWlsc3QAAAAlqXRvbwAAAB1kYXRhAAAAAQAAAABMYXZmNjAuMTYuMTAwAAAACGZyZWUAAAQabWRhdN4CAExhdmM2MC4zMS4xMDIAAjBADgAAAnEGBf//bdxF6b3m2Ui3lizYINkj7u94MjY0IC0gY29yZSAxNjQgcjMxMDggMzFlMTlmOSAtIEguMjY0L01QRUctNCBBVkMgY29kZWMgLSBDb3B5bGVmdCAyMDAzLTIwMjMgLSBodHRwOi8vd3d3LnZpZGVvbGFuLm9yZy94MjY0Lmh0bWwgLSBvcHRpb25zOiBjYWJhYz0wIHJlZj0zIGRlYmxvY2s9MTowOjAgYW5hbHlzZT0weDE6MHgxMTEgbWU9aGV4IHN1Ym1lPTcgcHN5PTEgcHN5X3JkPTEuMDA6MC4wMCBtaXhlZF9yZWY9MSBtZV9yYW5nZT0xNiBjaHJvbWFfbWU9MSB0cmVsbGlzPTEgOHg4ZGN0PTAgY3FtPTAgZGVhZHpvbmU9MjEsMTEgZmFzdF9wc2tpcD0xIGNocm9tYV9xcF9vZmZzZXQ9LTIgdGhyZWFkcz0yIGxvb2thaGVhZF90aHJlYWRzPTEgc2xpY2VkX3RocmVhZHM9MCBucj0wIGRlY2ltYXRlPTEgaW50ZXJsYWNlZD0wIGJsdXJheV9jb21wYXQ9MCBjb25zdHJhaW5lZF9pbnRyYT0wIGJmcmFtZXM9MCB3ZWlnaHRwPTAga2V5aW50PTI1MCBrZXlpbnRfbWluPTEwIHNjZW5lY3V0PTQwIGludHJhX3JlZnJlc2g9MCByY19sb29rYWhlYWQ9NDAgcmM9Y3JmIG1idHJlZT0xIGNyZj0yMy4wIHFjb21wPTAuNjAgcXBtaW49MCBxcG1heD02OSBxcHN0ZXA9NCBpcF9yYXRpbz0xLjQwIGFxPTE6MS4wMACAAAAAFmWIhA/yYoAAw+ycnJ1111111111114BGCAHARggBwEYIAcAAAAGQZo4H+EYARggBwEYIAcAAAAGQZpUB/hGARggBwEYIAcAAAAGQZpgP8IwARggBwEYIAcAAAAGQZqAP8IwARggBwEYIAcAAAAGQZqgP8IwARggBwEYIAcAAAAGQZrAP8IwARggBwEYIAcBGCAHAAAABkGa4D/CMAEYIAcBGCAHAAAABkGbAD/CMAEYIAcBGCAHAAAABkGbID/CMAEYIAcBGCAHAAAABkGbQD/CMAEYIAcBGCAHAAAABkGbYD/CMAEYIAcBGCAHAAAABkGbgD/CMAEYIAcBGCAHAAAABkGboD/CMAEYIAcBGCAHARggBwAAAAZBm8A/wjABGCAHARggBwAAAAZBm+A/wjABGCAHARggBwAAAAZBmgA/wjABGCAHARggBwAAAAZBmiA/wjABGCAHARggBwAAAAZBmkA7wjABGCAHARggBwAAAAZBmmA3wjABGCAHARggBwEYIAc=";
  const luz = { quien: new Set(), lock: null, vid: null, pide: null, video: false, vig: null };
  const luzIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  function luzVideo(on) {
    luz.video = !!on;
    if (!on) {
      if (luz.vid) {
        luz.vid.pause();
        luz.vid.muted = true;
      }
      return;
    }
    let v = luz.vid;
    if (!v) {
      v = luz.vid = document.createElement("video");
      /* v11.50: sin «loop» y con el sonido puesto (la pista de audio es silencio). El iPhone no cuenta
         como «viendo un vídeo» uno en bucle ni uno silenciado, y entonces deja que se bloquee la pantalla.
         El bucle se hace a mano. */
      v.muted = true;
      v.playsInline = true;
      ["playsinline", "webkit-playsinline"].forEach((a) => v.setAttribute(a, ""));
      v.addEventListener("timeupdate", () => {
        if (v.currentTime > 1.5) v.currentTime = 0.05;
      });
      v.addEventListener("ended", () => {
        v.currentTime = 0;
        if (luz.video) luzJuega(v);
      });
      ["playing", "pause", "volumechange"].forEach((ev) => v.addEventListener(ev, () => setTimeout(luzAviso, 50)));
      v.setAttribute("aria-hidden", "true");
      v.className = "luz-vid";
      try {
        let b = atob(LUZ_MP4),
          u = new Uint8Array(b.length);
        for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
        v.src = URL.createObjectURL(new Blob([u], { type: "video/mp4" }));
      } catch (e) {}
      document.body.appendChild(v);
    }
    luzJuega(v);
  }
  /* Reproduce el vídeo de la luz con sonido (silencio); si el móvil no lo deja sin un toque, en silencio
     hasta el próximo toque en la pantalla */
  function luzJuega(v) {
    v.volume = 0;
    v.muted = false;
    let mudo = () => {
      v.muted = true;
      if (!luz.video) return;
      try {
        let r2 = v.play();
        if (r2 && r2.catch) r2.catch(() => {});
      } catch (e) {}
    };
    try {
      let r = v.play();
      if (r && r.catch) r.catch(mudo);
    } catch (e) {
      mudo();
    }
  }
  /* Vigilante: cada 4 s comprueba que el bloqueo sigue y que el vídeo no se ha parado */
  function luzVigila() {
    if (!luz.quien.size) {
      clearInterval(luz.vig);
      luz.vig = null;
      return;
    }
    if (document.hidden) return;
    if (!(luz.lock && !luz.lock.released)) luzPon();
    else if (luz.video && luz.vid && (luz.vid.paused || luz.vid.muted)) luzJuega(luz.vid);
    luzAviso();
  }
  /* Cualquier toque en la pantalla vale para poner el vídeo con sonido (el móvil lo exige) */
  ["touchend", "click"].forEach((ev) =>
    document.addEventListener(
      ev,
      () => {
        if (luz.quien.size && luz.video && luz.vid && (luz.vid.paused || luz.vid.muted)) luzJuega(luz.vid);
        setTimeout(luzAviso, 300);
      },
      true,
    ),
  );
  function luzPon(k) {
    if (k) luz.quien.add(k);
    if (luz.quien.size && !luz.vig) luz.vig = setInterval(luzVigila, 4000);
    if (!luz.quien.size || document.hidden) return Promise.resolve();
    /* El vídeo se pone ya (dentro del toque del usuario, para que el móvil lo deje reproducir) */
    if (luzIOS || !navigator.wakeLock || !(luz.lock && !luz.lock.released)) luzVideo(true);
    if (luz.pide) return luz.pide;
    luz.pide = (async () => {
      let ok = !!(luz.lock && !luz.lock.released);
      if (!ok && navigator.wakeLock)
        try {
          let l = await navigator.wakeLock.request("screen");
          if (!luz.quien.size) {
            l.release().catch(() => {});
          } else {
            luz.lock = l;
            ok = true;
            l.addEventListener("release", () => {
              if (luz.lock !== l) return;
              luz.lock = null;
              /* Si lo suelta el sistema con la app delante, se vuelve a pedir (o se usa el vídeo) */
              if (luz.quien.size && !document.hidden) setTimeout(() => luzPon(), 300);
            });
          }
        } catch (e) {}
      luzVideo(luz.quien.size && (!ok || luzIOS));
      setTimeout(luzAviso, 300);
    })().finally(() => (luz.pide = null));
    return luz.pide;
  }
  /* v11.65: ¿está de verdad la pantalla protegida? En iPhone/iPad hace falta el vídeo sonando (sin silenciar) */
  function luzOk() {
    let lk = !!(luz.lock && !luz.lock.released),
      vd = !!(luz.video && luz.vid && !luz.vid.paused && !luz.vid.muted);
    return luzIOS ? vd : lk || vd;
  }
  /* Línea de la cámara: «Pantalla encendida» o, si el móvil aún no lo deja, que se toque la pantalla una vez */
  function luzAviso() {
    let el = document.querySelector(".cam [data-camluz], .tri [data-camluz]");
    if (!el) return;
    let ok = luzOk(),
      c = cam,
      x = c && !c.tr && liveRows[c.id],
      espera = (c && !c.rec && !c.listo && x && x.anotador) || tri;
    el.className = "cam-luz" + (ok ? "" : " no");
    el.textContent = ok
      ? tri
        ? "🔆 Pantalla encendida: no se apagará mientras esperas al anotador."
        : "🔆 Pantalla encendida: no se apagará mientras la cámara esté abierta" + (espera ? ". Deja el móvil en el trípode, el anotador puede empezar a grabar desde su enlace." : ".")
      : "👆 Toca la pantalla una vez para que no se apague mientras esperas" + (espera ? " al anotador." : ".");
  }
  function luzQuita(k) {
    luz.quien.delete(k);
    if (luz.quien.size) return;
    clearInterval(luz.vig);
    luz.vig = null;
    luzVideo(false);
    let l = luz.lock;
    luz.lock = null;
    if (l) l.release().catch(() => {});
  }
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && luz.quien.size) luzPon();
  });
  /* Que no se apague la pantalla mientras corre el circuito */
  function ciLuz() {
    if (ciRun) luzPon("ci");
  }
  /* ===== Carga física por jugador (v10.5) =====
     Esfuerzo percibido de 1 a 10 (RPE) × minutos = carga. Entrenos: entrenamientos.carga
     {dur: minutos, rpe: {id: 1-10}}. Partidos: rpe dentro de cada participación (sus minutos ya están).
     Gratis: anotar y ver la carga de la semana. Pro: gráfico de 6 semanas y avisos de sobrecarga. */
  const CG_ESF = ["", "Muy, muy fácil", "Muy fácil", "Fácil", "Moderado", "Algo duro", "Duro", "Muy duro", "Muy, muy duro", "Casi al máximo", "Máximo"];
  const cgCol = (n) => ["", "#4ade80", "#4ade80", "#86efac", "#bef264", "#fde047", "#fbbf24", "#fb923c", "#f97316", "#fb7185", "#f43f5e"][n] || "var(--s3)";
  let cgEd = null;
  const cgRpe = (v) => {
    let n = Math.round(Number(v));
    return n >= 1 && n <= 10 ? n : 0;
  };
  function cgDeTr(t) {
    let c = parseJson(t && t.carga, null);
    if (!c) return null;
    let dur = Math.min(300, Math.max(0, Math.round(Number(c.dur) || 0))),
      rpe = {};
    Object.entries(c.rpe || {}).forEach(([k, v]) => {
      if (cgRpe(v)) rpe[k] = cgRpe(v);
    });
    return { dur, rpe };
  }
  /* Lunes de la semana de una fecha "aaaa-mm-dd" */
  function cgLunes(f) {
    let d = new Date(f + "T12:00:00");
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    return ymd(d);
  }
  /* Sesiones del equipo elegido tal como las anota el entrenador (v11.6):
     [{t: "entreno"|"partido", ref, f, n, dur, min: {id: minutos}, rpe: {id: 1-10}}] */
  function cgBase() {
    let S = [];
    trainings().forEach((t) => {
      let c = cgDeTr(t) || { dur: 0, rpe: {} };
      S.push({ t: "entreno", ref: t.id, f: t.fecha, n: "Entreno", dur: c.dur, rpe: c.rpe });
    });
    games().forEach((m) => {
      let min = {},
        rpe = {};
      entries(m).forEach((e) => {
        let mi = Number(e.minutes) || 0;
        if (mi > 0) min[e.id] = mi;
        if (cgRpe(e.rpe)) rpe[e.id] = cgRpe(e.rpe);
      });
      S.push({ t: "partido", ref: m.id, f: m.fecha, n: "vs " + m.rival, min, rpe });
    });
    return S;
  }
  /* Junta lo del entrenador con lo que anotan los jugadores desde el enlace (manda el entrenador).
     J(tipo, ref) → {id: 1-10}. dd = minutos del entreno si el entrenador no los ha puesto.
     Devuelve [{f, tipo, nombre, por: {id: {rpe, min}}}] */
  function cgMezcla(S, J, dd) {
    let hoy = ymd(new Date()),
      R = [];
    S.forEach((s) => {
      let j = s.f <= hoy && J ? J(s.t, s.ref) || {} : {},
        rpe = { ...j, ...(s.rpe || {}) },
        dur = s.t === "entreno" ? s.dur || (Object.keys(j).length ? dd || 75 : 0) : 0,
        por = {};
      Object.entries(rpe).forEach(([id, r]) => {
        r = cgRpe(r);
        let mi = s.t === "entreno" ? dur : Number((s.min || {})[id]) || 0;
        if (r && mi > 0) por[id] = { rpe: r, min: mi };
      });
      if (Object.keys(por).length) R.push({ f: s.f, tipo: s.t === "entreno" ? "e" : "p", nombre: s.n, ref: s.ref, por });
    });
    return R;
  }
  function cgSesiones() {
    return cgMezcla(cgBase(), cgJug, cgDur());
  }
  /* Carga por jugador y semana: las 6 últimas semanas (la última es la actual) */
  function cgSemanas(S) {
    let hoy = cgLunes(ymd(new Date())),
      W = [];
    for (let i = 5; i >= 0; i--) {
      let d = new Date(hoy + "T12:00:00");
      d.setDate(d.getDate() - 7 * i);
      W.push(ymd(d));
    }
    let por = {},
      eq = W.map(() => 0);
    (S || cgSesiones()).forEach((s) => {
      let w = W.indexOf(cgLunes(s.f));
      if (w < 0) return;
      Object.entries(s.por).forEach(([id, x]) => {
        let c = x.rpe * x.min;
        (por[id] = por[id] || W.map(() => 0))[w] += c;
        eq[w] += c;
      });
    });
    return { W, por, eq };
  }
  /* Aviso: semana actual frente a la media de las 4 anteriores (con al menos 2 semanas con datos) */
  /* v11.7: x = {lim, P} del contexto (cxAvisoX): tope según la edad y periodo de cada semana */
  function cgAviso(L, x) {
    let prev = L.slice(1, 5).filter((x) => x > 0);
    if (prev.length < 2) return null;
    let media = L.slice(1, 5).reduce((a, b) => a + b, 0) / 4,
      r = media ? L[5] / media : 0,
      lim = (x && x.lim) || 1.5,
      P = (x && x.P) || [];
    if (P[5] === "paron") return r > lim ? { k: "d", t: "Parón: está subiendo", r } : { k: "b", t: "Parón: es normal que baje", r };
    if (r > lim) return { k: "l", t: P[4] === "paron" ? "Vuelta del parón: ha subido mucho" : P[5] === "pre" ? "Pretemporada: sube muy deprisa" : "Cuidado: ha subido mucho", r };
    if (r > lim - 0.2) return { k: "d", t: "Está subiendo", r };
    if (r < 0.8 && L[5] > 0) return { k: "b", t: "Carga baja", r };
    return { k: "w", t: "Normal", r };
  }
  const cgSem = (f) => {
    let d = new Date(f + "T12:00:00");
    return d.getDate() + " " + MES[d.getMonth()];
  };
  function cgBarras(L, W, alto) {
    let mx = Math.max(1, ...L);
    return `<div class="cg-bars" style="height:${alto}px" aria-hidden="true">${L.map(
      (v, i) => `<span title="Semana del ${cgSem(W[i])}: ${v}"><i style="height:${Math.round((v * 100) / mx)}%"${i === L.length - 1 ? ' class="hoy"' : ""}></i></span>`,
    ).join("")}</div>`;
  }
  function cgTrBloque(t) {
    if (!state.cgOk) return "";
    let c = cgDeTr(t) || { dur: 0, rpe: {} },
      J = cgJug("entreno", t.id),
      jn = Object.keys(J).filter((id) => !c.rpe[id]).length,
      R = Object.values({ ...J, ...c.rpe }),
      n = R.length;
    if (!n)
      return viendo
        ? ""
        : `<div class="btools cg-add"><button type="button" class="secondary small" data-cg="tr" data-id="${t.id}">${ic("chart", 18)}Anotar esfuerzo (1-10)</button></div>`;
    let media = R.reduce((a, b) => a + b, 0) / n;
    return `<div class="cg-res"><span><b style="color:${cgCol(Math.round(media))}">${media.toFixed(1).replace(".", ",")}</b> esfuerzo medio · ${c.dur || cgDur()} min · ${n} ${n === 1 ? "jugador" : "jugadores"}${jn ? ` · <i class="cg-jug">📱 ${jn} desde el enlace</i>` : ""}</span>${viendo ? "" : `<button type="button" class="secondary small" data-cg="tr" data-id="${t.id}">${jn && !Object.keys(c.rpe).length ? "Revisar" : "Cambiar"}</button>`}</div>`;
  }
  function cgPanel() {
    if (!state.cgOk) return "";
    let { W, por, eq } = cgSemanas(),
      pro = plan === "pro",
      ax = cxAvisoX(cxOf(), catOf(state.mode, curTeam()), W),
      r = roster()
        .map((p) => {
          let L = por[p.id] || W.map(() => 0);
          return { p, L, a: cgAviso(L, ax) };
        })
        .sort((a, b) => b.L[5] - a.L[5] || a.p.nombre.localeCompare(b.p.nombre, "es")),
      hace = new Date();
    hace.setDate(hace.getDate() - 21);
    let sinEsf = viendo
        ? []
        : games()
            .filter((m) => m.fecha >= ymd(hace) && m.fecha <= ymd(new Date()) && entries(m).some((e) => Number(e.minutes) > 0) && !entries(m).some((e) => cgRpe(e.rpe)) && !Object.keys(cgJug("partido", m.id)).length)
            .slice(0, 3),
      avisos = pro ? r.filter((x) => x.a && x.a.k === "l") : [],
      hay = eq.some((x) => x > 0);
    return `<section class="panel cg-panel"><div class="bar"><div><div class="kicker">Esfuerzo × minutos</div><h2 class="h2s">Carga física</h2><p class="muted">Semana del ${cgSem(W[5])} · equipo: <b>${eq[5]}</b></p></div><button type="button" class="ib" data-cg="info" aria-label="Qué es la carga física">?</button></div>${cxFila()}${
      sinEsf.length
        ? `<div class="cg-pend"><b>Partidos sin esfuerzo anotado</b>${sinEsf.map((m) => `<button type="button" class="secondary small" data-cg="pa" data-id="${m.id}">${esc(cgSem(m.fecha))} vs ${esc(m.rival)}</button>`).join("")}</div>`
        : ""
    }${
      !hay
        ? `<p class="muted">Al terminar un entreno o un partido, pregunta a cada jugador cuánto le ha costado del 1 al 10 y apúntalo con «Anotar esfuerzo». La app multiplica por los minutos y te enseña la carga de cada semana.</p>${cgEnlaceHint()}`
        : `${
            pro
              ? `<div class="cg-eq"><small>Carga del equipo, últimas 6 semanas</small>${cgBarras(eq, W, 64)}<div class="cg-ejes">${W.map((w, i) => `<span>${i === 5 ? "esta" : cgSem(w)}</span>`).join("")}</div>${cxEjePer(ax.P)}</div>${avisos.length ? `<div class="cg-alerta" role="status">⚠ ${avisos.map((x) => esc(x.p.nombre)).join(", ")}: esta semana ${avisos.length === 1 ? "lleva" : "llevan"} mucha más carga que su media. Vigila el cansancio y las molestias.</div>` : ""}`
              : `<div class="cg-pro"><b>Con el plan Pro</b>: gráfico de las últimas 6 semanas de cada jugador y aviso cuando alguien sube demasiado de golpe, que es cuando más lesiones hay.${enAndroid ? "" : `<button type="button" class="secondary small" data-cg="pro">Ver el plan Pro</button>`}</div>`
          }${r
            .map(
              (o) =>
                `<div class="row cg-row">${avatar(o.p)}<div class="info"><strong>${esc(o.p.nombre)}</strong>${pro && o.a ? `<small class="cg-a ${o.a.k}">${o.a.t}</small>` : `<small>esta semana</small>`}</div>${pro ? cgBarras(o.L, W, 34) : ""}<div class="big"><b>${o.L[5]}</b><small>carga</small></div></div>`,
            )
            .join("")}${cgEnlaceHint()}`
    }</section>`;
  }
  /* Aviso: que lo anoten los propios jugadores desde el enlace del equipo (v11.6) */
  function cgEnlaceHint() {
    if (viendo || !espOk) return "";
    let e = espDe(),
      on = e && espEsfOn(e);
    return `<div class="cg-enl"><span>📱 ${on ? "Tus jugadores anotan su esfuerzo desde el <b>enlace del equipo</b> y aquí se suma solo." : "Que lo anoten <b>los propios jugadores</b> desde el enlace del equipo, y pásale la carga al <b>preparador físico</b>."}</span><button type="button" class="secondary small" data-esp="abrir">${e ? "Ver el enlace" : "Crear el enlace"}</button></div>`;
  }
  /* --- Ventana para anotar el esfuerzo --- */
  function cgEditorHtml() {
    let e = cgEd,
      ids = e.ids;
    return `<p>Pregunta a cada jugador: <b>¿cuánto te ha costado, del 1 (muy fácil) al 10 (lo máximo)?</b> Mejor unos minutos después de terminar, uno a uno.</p>${
      e.tipo === "e"
        ? `<label class="ci-l">Minutos que ha durado el entreno<input type="number" inputmode="numeric" min="1" max="300" data-cgf="dur" value="${e.dur || ""}"></label>`
        : `<p class="muted">Se usan los minutos que ha jugado cada uno en el partido.</p>`
    }${e.jug && Object.keys(e.jug).length ? `<p class="muted cg-jtxt">📱 Los que llevan «lo anotó él» lo han puesto ellos desde el enlace del equipo. Si cambias el número, vale el tuyo.</p>` : ""}<div class="cg-todos"><span>Poner a todos:</span>${[4, 5, 6, 7, 8].map((n) => `<button type="button" class="cg-n" style="--c:${cgCol(n)}" data-cg="todos" data-v="${n}">${n}</button>`).join("")}</div>${
      ids.length
        ? ids
            .map((id) => {
              let p = state.players.find((x) => x.id === id) || { id, nombre: e.nombres[id] || "Jugador" },
                v = e.rpe[id] || 0;
              return `<div class="cg-j"><div class="cg-jn">${avatar(p)}<div class="info"><strong>${esc(p.nombre)}</strong><small>${v ? v + " · " + CG_ESF[v] : "Sin anotar"}${e.tipo === "p" ? " · " + (e.min[id] || 0) + " min" : ""}${e.jug && e.jug[id] && e.jug[id] === v ? ' · <i class="cg-jug">📱 lo anotó él</i>' : ""}</small></div></div><div class="cg-esc" role="group" aria-label="Esfuerzo de ${esc(p.nombre)}">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
                .map((n) => `<button type="button" class="cg-n${v === n ? " on" : ""}" style="--c:${cgCol(n)}" data-cg="v" data-pid="${id}" data-v="${n}" aria-pressed="${v === n}" aria-label="${n}, ${CG_ESF[n]}">${n}</button>`)
                .join("")}</div></div>`;
            })
            .join("")
        : `<p class="muted">${e.tipo === "e" ? "Marca primero quién ha venido al entreno." : "En este partido nadie tiene minutos."}</p>`
    }<div class="stack"><button type="button" class="primary" data-cg="ok">Guardar esfuerzo</button>${Object.keys(e.rpe).length ? `<button type="button" class="secondary" data-cg="borrar">Borrar lo anotado</button>` : ""}</div>`;
  }
  function cgPinta() {
    let y = $("infoBody").scrollTop;
    ciOpen(cgEd.tipo === "e" ? "Esfuerzo del entreno" : "Esfuerzo del partido", cgEditorHtml());
    $("infoBody").scrollTop = y;
  }
  function cgDur() {
    try {
      return Number(localStorage.getItem("mf_cg_dur")) || 75;
    } catch (e) {
      return 75;
    }
  }
  /* Periodo de cada semana debajo del gráfico (si se ha puesto) */
  const cxEjePer = (P) =>
    P && P.some(Boolean) ? `<div class="cg-ejes cx-ejes">${P.map((p) => `<span class="cx-${p || "x"}">${p ? cxPerN(p).slice(0, p === "paron" ? 5 : 4) : ""}</span>`).join("")}</div>` : "";
  function cgInfoHtml() {
    return `<p>La <b>carga física</b> mide cuánto ha trabajado cada jugador. Se calcula así: <b>esfuerzo (del 1 al 10) × minutos</b>. Un entreno de 75 minutos con esfuerzo 6 da 450.</p><p>El esfuerzo lo dice el propio jugador: al terminar, pregúntale «¿cuánto te ha costado, del 1 al 10?». Es lo que usan los preparadores físicos (se llama RPE) y funciona muy bien también en fútbol base.</p><p>Con el <b>plan Pro</b> ves el gráfico de las últimas 6 semanas y un <b>aviso</b> cuando la carga de esta semana es mucho mayor que la media de las 4 anteriores (más de 1,5 veces). Subir de golpe es cuando más lesiones hay: mejor ir subiendo poco a poco.</p><p>El <b>contexto del equipo</b> (categoría, días de entreno, horario y periodo: pretemporada, competición o parón) afina el aviso: hasta infantil salta antes (1,3 veces la media), en el parón es normal que baje y a la vuelta del parón te avisa si se sube de golpe.</p><p class="muted">Es una ayuda para el entrenador, no un diagnóstico médico.</p>`;
  }
  async function cgAct(b) {
    let k = b.dataset.cg;
    if (k === "info") return ciOpen("Carga física", cgInfoHtml());
    if (k === "pro")
      return ciOpen("Plan Pro", `<p>Con el <b>plan Pro</b> ves el <b>gráfico de carga</b> de las últimas 6 semanas de cada jugador y del equipo, y un <b>aviso de sobrecarga</b> cuando alguien sube demasiado de golpe. Anotar el esfuerzo y ver la carga de la semana es gratis.</p><p>Además: jugadores, partidos y entrenamientos ilimitados, varios equipos, vídeo en directo y circuitos guardados sin límite.</p>${precioProHtml()}<div class="stack">${proBtn()}${clubLinkBtn()}</div>`);
    if (viendo) return note(SOLO_VER);
    if (k === "tr") {
      let t = state.trainings.find((x) => x.id === b.dataset.id);
      if (!t) return;
      let c = cgDeTr(t) || { dur: 0, rpe: {} },
        J = cgJug("entreno", t.id),
        a = t.asistencia || {},
        R = roster(),
        vinieron = R.filter((p) => a[p.id] === "si" || a[p.id] === "tarde").map((p) => p.id),
        ids = vinieron.length ? vinieron : Object.keys(a).length ? [] : R.map((p) => p.id);
      Object.keys({ ...J, ...c.rpe }).forEach((id) => !ids.includes(id) && ids.push(id));
      cgEd = { tipo: "e", id: t.id, ids, rpe: { ...J, ...c.rpe }, jug: J, dur: c.dur || cgDur(), min: {}, nombres: {} };
      return cgPinta();
    }
    if (k === "pa") {
      let m = state.matches.find((x) => x.id === b.dataset.id);
      if (!m) return;
      let J = cgJug("partido", m.id),
        E = entries(m).filter((e) => Number(e.minutes) > 0 || cgRpe(e.rpe) || J[e.id]),
        rpe = {},
        min = {},
        nombres = {};
      E.forEach((e) => {
        if (cgRpe(e.rpe) || J[e.id]) rpe[e.id] = cgRpe(e.rpe) || J[e.id];
        min[e.id] = Number(e.minutes) || 0;
        nombres[e.id] = e.nombre;
      });
      cgEd = { tipo: "p", id: m.id, ids: E.map((e) => e.id), rpe, jug: J, min, nombres, dur: 0 };
      return cgPinta();
    }
    if (!cgEd) return;
    if (k === "v") {
      let v = +b.dataset.v;
      if (cgEd.rpe[b.dataset.pid] === v) delete cgEd.rpe[b.dataset.pid];
      else cgEd.rpe[b.dataset.pid] = v;
      return cgPinta();
    }
    if (k === "todos") {
      cgEd.ids.forEach((id) => (cgEd.rpe[id] = +b.dataset.v));
      return cgPinta();
    }
    if (k === "borrar") {
      cgEd.rpe = {};
      return cgPinta();
    }
    if (k === "ok") {
      let e = cgEd;
      b.disabled = true;
      try {
        if (e.tipo === "e") {
          let t = state.trainings.find((x) => x.id === e.id),
            dur = Math.min(300, Math.max(0, Math.round(Number(e.dur) || 0)));
          if (!t) return;
          if (Object.keys(e.rpe).length && !dur) return note("Pon cuántos minutos ha durado el entreno.");
          try {
            localStorage.setItem("mf_cg_dur", String(dur || 75));
          } catch (x) {}
          await trSave(t, { carga: Object.keys(e.rpe).length ? { dur, rpe: e.rpe } : null });
        } else {
          let m = state.matches.find((x) => x.id === e.id);
          if (!m) return;
          let P = entries(m).map((x) => {
            let y = { ...x };
            if (e.rpe[x.id]) y.rpe = e.rpe[x.id];
            else delete y.rpe;
            return y;
          });
          let r = await db.from("futbol_personal_partidos").update({ participaciones: JSON.stringify(P) }).eq("id", m.id);
          if (r.error) return note(r.error.message);
          m.participaciones = P;
        }
      } finally {
        b.disabled = false;
      }
      $("info").classList.add("hidden");
      cgEd = null;
      render();
      return note("Esfuerzo guardado.", true);
    }
  }
  $("view").addEventListener("click", (e) => {
    let b = e.target.closest("[data-cg]");
    if (b) cgAct(b).catch((x) => note(x.message || String(x)));
  });
  $("info").addEventListener("click", (e) => {
    let b = e.target.closest("[data-cg]");
    if (b) cgAct(b).catch((x) => note(x.message || String(x)));
  });
  $("info").addEventListener("input", (e) => {
    if (e.target.dataset.cgf === "dur" && cgEd) cgEd.dur = e.target.value;
  });

  /* --- Contexto de la carga (v11.7, idea de un preparador físico) ---
     Por equipo: días de entreno a la semana, horario y periodo de la temporada (con su historial),
     además de la categoría (la edad). Sirve para ajustar el aviso de sobrecarga, dar consejos y
     marcar cada entreno con su día del microciclo (MD-2 = 2 días antes del partido).
     Va en equipos.contexto (supabase-contexto.sql); sin la columna, se guarda en este dispositivo.
     {dias: 1-7, hora: "m"|"t"|"n", per: [{d: "aaaa-mm-dd", p: "pre"|"comp"|"paron"}]} */
  const CX_PER = [
    ["pre", "Pretemporada", "Se va subiendo la carga poco a poco"],
    ["comp", "Competición", "Microciclo competitivo: semanas con partido"],
    ["paron", "Parón", "Navidad, Semana Santa, sin partidos…"],
  ];
  const CX_HORA = [
    ["m", "Mañana"],
    ["t", "Tarde"],
    ["n", "Noche"],
  ];
  const cxKey = (id) => "mf_ctx:" + (id || state.mode);
  const cxPerN = (p) => (CX_PER.find((x) => x[0] === p) || ["", ""])[1];
  function cxDe(x) {
    let c = parseJson(x, null);
    if (!c || typeof c !== "object") c = {};
    let dias = Math.round(Number(c.dias)) || 0;
    return {
      dias: dias >= 1 && dias <= 7 ? dias : 0,
      hora: CX_HORA.some((h) => h[0] === c.hora) ? c.hora : "",
      per: (Array.isArray(c.per) ? c.per : [])
        .filter((p) => p && /^\d{4}-\d\d-\d\d$/.test(p.d) && CX_PER.some((z) => z[0] === p.p))
        .map((p) => ({ d: p.d, p: p.p }))
        .sort((a, b) => a.d.localeCompare(b.d))
        .slice(-40),
    };
  }
  function cxOf(id) {
    if (id === undefined) id = curTeam();
    let t = state.teams.find((z) => z.id === id),
      c = t && t.contexto;
    if (!c)
      try {
        c = localStorage.getItem(cxKey(id));
      } catch (e) {}
    return cxDe(c);
  }
  /* Periodo de una fecha según el historial (el último que empezó ese día o antes) */
  function cxPer(c, f) {
    let p = "";
    c.per.forEach((x) => {
      if (x.d <= f) p = x.p;
    });
    return p;
  }
  /* Hasta infantil (menores de 14) el aviso salta antes */
  const cxJoven = (cat) => !!cat && ["prebenjamin", "benjamin", "alevin", "infantil"].includes(cat[0]);
  /* Lo que necesita el aviso: tope (veces la media) y periodo de cada una de las 6 semanas */
  function cxAvisoX(c, cat, W) {
    let hoy = ymd(new Date());
    return {
      lim: cxJoven(cat) ? 1.3 : 1.5,
      P: W.map((w) => {
        let d = new Date(w + "T12:00:00");
        d.setDate(d.getDate() + 6);
        let f = ymd(d);
        return cxPer(c, f < hoy ? f : hoy);
      }),
    };
  }
  /* Resumen en una línea: «Benjamín · 3 días/semana · tarde · Competición» */
  function cxLinea(c, cat, f) {
    let p = cxPer(c, f || ymd(new Date())),
      h = CX_HORA.find((x) => x[0] === c.hora);
    return [cat ? cat[1] : "Sin categoría", c.dias ? c.dias + (c.dias === 1 ? " día" : " días") + "/semana" : "", h ? h[1].toLowerCase() : "", p ? cxPerN(p) : ""].filter(Boolean).join(" · ");
  }
  /* Consejos según el contexto. Orientativos: el que sabe es el preparador. */
  function cxConsejos(c, cat) {
    let p = cxPer(c, ymd(new Date())),
      L = [];
    if (p === "pre") L.push("Pretemporada: sube la carga poco a poco (no más de un 10% de una semana a otra) y deja un día suave entre los más duros.");
    if (p === "comp") L.push("Semana con partido: el día después, recuperación; a mitad de semana, lo más intenso; el día antes, activación corta y con balón.");
    if (p === "paron") L.push("Parón: mantén 1 o 2 sesiones para no perder la forma. La semana de vuelta es cuando más lesiones hay: sube poco a poco.");
    if (cxJoven(cat)) L.push(`En ${esc(cat[1].toLowerCase())}, casi todo el trabajo físico con balón y jugando. El aviso de sobrecarga salta antes (1,3 veces su media).`);
    else if (cat && (cat[0] === "cadete" || cat[0] === "juvenil")) L.push("En cadete y juvenil ya se puede meter fuerza con su propio peso, bien hecha y sin prisa.");
    if (c.dias && c.dias <= 2) L.push(`Con ${c.dias === 1 ? "1 día" : "2 días"} por semana cada sesión cuenta: mezcla físico y táctica en el mismo entreno.`);
    else if (c.dias >= 4) L.push(`Con ${c.dias} días por semana, alterna sesiones fuertes y suaves.`);
    if (c.hora === "m") L.push("Por la mañana el cuerpo tarda más en arrancar: haz el calentamiento algo más largo.");
    if (c.hora === "n") L.push("De noche cuesta más dormir después de un entreno muy intenso: déjalo para días que no haya partido temprano.");
    return L;
  }
  /* Día del microciclo de un entreno: MD-2 = faltan 2 días para el partido; MD+1 = el día después */
  const CX_MD = {
    "-1": "activación corta, con balón y poca carga",
    "-2": "velocidad y poco volumen",
    "-3": "el día más intenso de la semana",
    "-4": "el día más intenso de la semana",
    "+1": "recuperación: suave",
    "+2": "recuperación activa o compensatorio",
  };
  function cxMD(f) {
    let d0 = new Date(f + "T12:00:00"),
      dif = (m) => Math.round((new Date(m.fecha + "T12:00:00") - d0) / 864e5),
      G = games().map((m) => dif(m)),
      sig = G.filter((x) => x > 0 && x <= 6).sort((a, b) => a - b)[0],
      ant = G.filter((x) => x < 0 && x >= -2).sort((a, b) => b - a)[0];
    if (ant !== undefined && (sig === undefined || -ant < sig)) return { k: "+" + -ant, t: CX_MD["+" + -ant] };
    if (sig !== undefined) return { k: "-" + sig, t: CX_MD["-" + sig] || "carga media" };
    return null;
  }
  function cxMDHtml(t) {
    if (!state.cgOk) return "";
    let m = cxMD(t.fecha);
    if (!m) return "";
    let n = +m.k.slice(1);
    return `<p class="cx-md"><b>MD${m.k}</b> ${m.k[0] === "-" ? `faltan ${n} ${n === 1 ? "día" : "días"} para el partido` : `${n === 1 ? "el día" : "2 días"} después del partido`}: ${esc(m.t)}.</p>`;
  }
  /* Fila del contexto dentro del panel de carga */
  function cxFila() {
    let c = cxOf(),
      cat = catOf(state.mode, curTeam()),
      vacio = !c.dias && !c.hora && !c.per.length,
      L = cxConsejos(c, cat);
    return `<div class="cx-row"><div><small>Contexto del equipo</small><b>${esc(cxLinea(c, cat))}</b>${vacio ? `<span class="muted">Pon días de entreno, horario y periodo para afinar los avisos.</span>` : ""}</div>${viendo ? "" : `<button type="button" class="secondary small" data-cx="abrir">${vacio ? "Poner" : "Cambiar"}</button>`}</div>${L.length ? `<details class="cx-tips"><summary>Consejos para esta semana (${L.length})</summary><ul>${L.map((x) => `<li>${x}</li>`).join("")}</ul></details>` : ""}`;
  }
  let cxEd = null;
  function cxEditorHtml() {
    let e = cxEd,
      cat = catOf(state.mode, curTeam()),
      hoy = ymd(new Date()),
      pAct = cxPer(e, hoy),
      bt = (act, v, on, t) => `<button type="button" class="cx-b${on ? " on" : ""}" data-cx="${act}" data-v="${v}" aria-pressed="${on}">${t}</button>`;
    return `<p>Con esto la app ajusta el <b>aviso de sobrecarga</b>, te da consejos y marca cada entreno con su día de la semana de partido (MD-2 = faltan 2 días).</p><label class="ci-l">Categoría (la edad)<select data-cxf="cat"><option value="">Sin categoría</option>${CATS.map((z) => `<option value="${z[0]}" ${cat && cat[0] === z[0] ? "selected" : ""}>${z[1]}</option>`).join("")}</select></label><div class="cx-g"><span>Días de entreno a la semana</span><div class="cx-bs">${[1, 2, 3, 4, 5, 6, 7].map((n) => bt("dias", n, e.dias === n, n)).join("")}</div></div><div class="cx-g"><span>Entrenáis por la…</span><div class="cx-bs">${CX_HORA.map((h) => bt("hora", h[0], e.hora === h[0], h[1])).join("")}</div></div><div class="cx-g"><span>Periodo de la temporada</span><div class="cx-ps">${CX_PER.map(
      (x) => `<button type="button" class="ci-opt cx-p${e.nuevo === x[0] || (!e.nuevo && pAct === x[0]) ? " on" : ""}" data-cx="per" data-v="${x[0]}"><b>${x[1]}</b><small>${x[2]}</small></button>`,
    ).join("")}</div>${e.nuevo && e.nuevo !== pAct ? `<label class="ci-l">Desde el día<input type="date" data-cxf="desde" value="${esc(e.desde || hoy)}" max="${hoy}"></label>` : ""}</div>${
      e.per.length
        ? `<details class="cx-hist"><summary>Historial de periodos (${e.per.length})</summary>${e.per
            .slice()
            .reverse()
            .map((x) => `<div class="cx-hi"><span>Desde el ${esc(fmtDate(x.d))}: <b>${cxPerN(x.p)}</b></span><button type="button" class="ib" data-cx="quitaper" data-v="${esc(x.d)}" aria-label="Quitar">${ic("x", 18)}</button></div>`)
            .join("")}</details>`
        : ""
    }<div class="stack"><button type="button" class="primary" data-cx="ok">Guardar</button></div>`;
  }
  function cxPinta() {
    let y = $("infoBody").scrollTop;
    ciOpen("Contexto de la carga", cxEditorHtml());
    $("infoBody").scrollTop = y;
  }
  async function cxGuarda(c) {
    let id = curTeam(),
      local = false;
    try {
      if (!id && state.teamsOk) id = await firstTeam(teamName());
      if (!id) throw Error("contexto");
      let r = await db.from("equipos").update({ contexto: c }).eq("id", id);
      if (r.error) throw r.error;
      let t = state.teams.find((z) => z.id === id);
      if (t) t.contexto = c;
      try {
        localStorage.removeItem(cxKey(id));
      } catch (e) {}
    } catch (e) {
      if (!/contexto/i.test((e && e.message) || "")) return note(e.message || String(e)), false;
      /* Sin la columna en el servidor: se guarda en este dispositivo */
      local = true;
      try {
        localStorage.setItem(cxKey(id), JSON.stringify(c));
      } catch (z) {}
    }
    return local ? "local" : true;
  }
  async function cxAct(b) {
    let k = b.dataset.cx;
    if (viendo) return note(SOLO_VER);
    if (k === "abrir") {
      cxEd = { ...cxOf(), nuevo: "", desde: "" };
      cxEd.per = cxEd.per.slice();
      return cxPinta();
    }
    if (!cxEd) return;
    if (k === "dias") cxEd.dias = cxEd.dias === +b.dataset.v ? 0 : +b.dataset.v;
    else if (k === "hora") cxEd.hora = cxEd.hora === b.dataset.v ? "" : b.dataset.v;
    else if (k === "per") cxEd.nuevo = b.dataset.v;
    else if (k === "quitaper") cxEd.per = cxEd.per.filter((x) => x.d !== b.dataset.v);
    else if (k === "ok") {
      let c = { dias: cxEd.dias, hora: cxEd.hora, per: cxEd.per.slice() },
        hoy = ymd(new Date());
      if (cxEd.nuevo && cxEd.nuevo !== cxPer(c, hoy)) {
        let d = /^\d{4}-\d\d-\d\d$/.test(cxEd.desde || "") && cxEd.desde <= hoy ? cxEd.desde : hoy;
        c.per = c.per.filter((x) => x.d !== d).concat({ d, p: cxEd.nuevo });
      }
      c = cxDe(c);
      b.disabled = true;
      let r;
      try {
        r = await cxGuarda(c);
      } finally {
        b.disabled = false;
      }
      if (!r) return;
      $("info").classList.add("hidden");
      cxEd = null;
      render();
      return note("Contexto guardado." + (r === "local" ? " De momento se guarda solo en este dispositivo (falta un paso en el servidor)." : ""), true);
    }
    cxPinta();
  }
  $("view").addEventListener("click", (e) => {
    let b = e.target.closest("[data-cx]");
    if (b) cxAct(b).catch((x) => note(x.message || String(x)));
  });
  $("info").addEventListener("click", (e) => {
    let b = e.target.closest("[data-cx]");
    if (b) cxAct(b).catch((x) => note(x.message || String(x)));
  });
  $("info").addEventListener("change", (e) => {
    let f = e.target.dataset && e.target.dataset.cxf;
    if (!f || !cxEd) return;
    if (f === "desde") cxEd.desde = e.target.value;
    if (f === "cat")
      setCat(e.target.value)
        .then(() => cxEd && cxPinta())
        .catch((x) => note(x.message || String(x)));
  });

  /* --- Fases del juego en los entrenos (v11.7) ---
     Minutos de cada fase según los ejercicios marcados, y su carga (minutos × esfuerzo medio del
     entreno). Gratis: esta semana. Pro: las 6 últimas semanas y el total. */
  function faSesion(t) {
    let M = {},
      E = ejDe(t.ejercicios);
    E.forEach((s) => {
      let k = s.f || "";
      M[k] = (M[k] || 0) + s.t / 60;
    });
    let c = cgDeTr(t),
      J = cgJug("entreno", t.id),
      R = Object.values({ ...J, ...((c && c.rpe) || {}) }),
      rpe = R.length ? R.reduce((a, b) => a + b, 0) / R.length : 0;
    return { M, rpe };
  }
  function faPanel() {
    if (!state.trOk || !state.ejOk) return "";
    let T = trainings(),
      hoy = cgLunes(ymd(new Date())),
      W = [];
    for (let i = 5; i >= 0; i--) {
      let d = new Date(hoy + "T12:00:00");
      d.setDate(d.getDate() - 7 * i);
      W.push(ymd(d));
    }
    let por = {},
      carga = {},
      hay = false;
    FASES.forEach((x) => {
      por[x[0]] = W.map(() => 0);
      carga[x[0]] = W.map(() => 0);
    });
    T.forEach((t) => {
      let w = W.indexOf(cgLunes(t.fecha));
      if (w < 0) return;
      let { M, rpe } = faSesion(t);
      Object.entries(M).forEach(([k, m]) => {
        if (!por[k]) return;
        hay = true;
        por[k][w] += m;
        carga[k][w] += m * rpe;
      });
    });
    let pro = esPro(),
      tot = FASES.reduce((a, x) => a + por[x[0]][5], 0),
      mx = Math.max(1, ...FASES.map((x) => por[x[0]][5])),
      fila = (x) => {
        let m = Math.round(por[x[0]][5]),
          cg = Math.round(carga[x[0]][5]);
        return `<div class="fa-row"><span class="fa-n">${faseTag(x[0])}</span><span class="fa-bar"><i style="width:${Math.round((por[x[0]][5] * 100) / mx)}%;background:${x[3]}"></i></span><span class="fa-v"><b>${m}</b> min${cg ? ` · <small>carga ${cg}</small>` : ""}</span></div>`;
      };
    let h = `<section class="panel fa-panel"><div class="bar"><div><div class="kicker">Ataque · defensa · ABP</div><h2 class="h2s">Fases del juego</h2><p class="muted">Semana del ${cgSem(W[5])} · ${Math.round(tot)} min marcados</p></div><button type="button" class="ib" data-fa="info" aria-label="Qué son las fases del juego">?</button></div>`;
    if (!hay) return h + `<p class="muted">Al añadir un ejercicio al entreno, marca su fase: ataque organizado, contraataque, defensa organizada, reorganización defensiva o ABP. Aquí verás cuántos minutos le dedicas a cada una.</p></section>`;
    h += FASES.map(fila).join("");
    if (pro) {
      let T6 = W.map((w, i) => FASES.reduce((a, x) => a + por[x[0]][i], 0)),
        mx6 = Math.max(1, ...T6),
        sum = FASES.map((x) => [x, por[x[0]].reduce((a, b) => a + b, 0)]),
        st = sum.reduce((a, b) => a + b[1], 0) || 1;
      h += `<div class="cg-eq"><small>Minutos por fase, últimas 6 semanas</small><div class="fa-st" aria-hidden="true">${W.map(
        (w, i) =>
          `<span title="Semana del ${cgSem(w)}">${FASES.map((x) => (por[x[0]][i] ? `<i style="height:${(por[x[0]][i] * 100) / mx6}%;background:${x[3]}"></i>` : "")).join("")}</span>`,
      ).join("")}</div><div class="cg-ejes">${W.map((w, i) => `<span>${i === 5 ? "esta" : cgSem(w)}</span>`).join("")}</div></div><p class="muted fa-tot">En 6 semanas: ${sum
        .filter((x) => x[1] > 0)
        .map((x) => `${esc(x[0][2])} <b>${Math.round((x[1] * 100) / st)}%</b>`)
        .join(" · ")}</p>`;
    } else
      h += `<div class="cg-pro"><b>Con el plan Pro</b>: las 6 últimas semanas por fase y el reparto en %, para ver si te olvidas de alguna.${enAndroid ? "" : `<button type="button" class="secondary small" data-cg="pro">Ver el plan Pro</button>`}</div>`;
    return h + `</section>`;
  }
  $("view").addEventListener("click", (e) => {
    let b = e.target.closest("[data-fa]");
    if (b)
      ciOpen(
        "Fases del juego",
        `<p>Un partido tiene <b>fases</b> y conviene entrenarlas todas:</p><ul><li><b>Ataque</b>: ataque organizado y contraataque (la transición defensa-ataque, justo al robar).</li><li><b>Defensa</b>: defensa organizada y reorganización defensiva (la transición ataque-defensa, justo al perderla).</li><li><b>ABP</b>: acciones a balón parado (córners, faltas, saques de banda…).</li></ul><p>Marca la fase en cada ejercicio del entreno y en tus jugadas de la pizarra. Aquí ves los <b>minutos</b> de cada fase y su <b>carga</b> (minutos × esfuerzo medio del entreno).</p><p class="muted">Gratis: esta semana. Con el plan Pro: las 6 últimas semanas y el reparto en %.</p>`,
      );
  });
  /* ===== Ubicación del campo (v11.44) =====
     El entrenador escribe el campo o la dirección y pulsa «Buscar en el mapa»: la app la busca en
     OpenStreetMap (Nominatim; solo al pulsar, nunca mientras se escribe, y como mucho 1 búsqueda por
     segundo, como pide su política de uso). Sale un mapa pequeño hecho con teselas de OpenStreetMap
     (sin librerías, vale en iPad antiguos): si el punto no está justo en el campo, se toca donde está.
     «Cómo llegar» abre Google Maps (y Apple Maps en iPhone/iPad) con las coordenadas.
     Se guarda:
     - partido: alineacion.conv.lugar (texto) + alineacion.conv.geo {lat, lon} (sin SQL)
     - convocatoria: cv.lugar + cv.geo (en el dispositivo, como el resto de la convocatoria)
     - entreno: entrenamientos.lugar {n, lat, lon} (supabase-ubicacion.sql)
     - enlace de la familia: directos.lugar {n, lat, lon} (supabase-ubicacion.sql)
     - enlace del equipo: va en el resumen que ya se sube (sin SQL)
     Plan gratuito: buscar y ver el mapa siempre; «Mis campos» guarda LIM.campos campos para
     elegirlos con un toque. Con Pro, ilimitados. */
  const UB_Z = 16,
    UB_MIS_PRO = 60,
    UB_OSM = "https://tile.openstreetmap.org/",
    UB_NOM = "https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&accept-language=es&q=",
    ubIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  function ubGeo(g) {
    if (!g || typeof g !== "object") return null;
    let la = Number(g.lat),
      lo = Number(g.lon);
    if (!isFinite(la) || !isFinite(lo) || Math.abs(la) > 85 || Math.abs(lo) > 180 || (!la && !lo)) return null;
    return { lat: Math.round(la * 1e6) / 1e6, lon: Math.round(lo * 1e6) / 1e6 };
  }
  const ubLlegar = (g) => "https://www.google.com/maps/dir/?api=1&destination=" + g.lat + "," + g.lon;
  const ubApple = (g) => "https://maps.apple.com/?daddr=" + g.lat + "," + g.lon;
  /* Para los mensajes de WhatsApp: el lugar y, si está en el mapa, el enlace para llegar */
  function ubLineas(n, geo) {
    let g = ubGeo(geo),
      L = [];
    if (n || g) L.push(`📍 ${n || "Ver en el mapa"}`);
    if (g) L.push(`🧭 Cómo llegar: ${ubLlegar(g)}`);
    return L;
  }
  function ubTile(g, z) {
    let n = Math.pow(2, z),
      r = (g.lat * Math.PI) / 180;
    return [((g.lon + 180) / 360) * n, ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n];
  }
  function ubDeTile(x, y, z) {
    let n = Math.pow(2, z);
    return ubGeo({ lat: (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI, lon: (x / n) * 360 - 180 });
  }
  /* Mapa pequeño: 3 × 3 teselas con el punto en el centro */
  function ubMapa(geo, o = {}) {
    let g = ubGeo(geo);
    if (!g) return "";
    let z = Math.max(5, Math.min(19, o.z || UB_Z)),
      [x, y] = ubTile(g, z),
      tx = Math.floor(x),
      ty = Math.floor(y),
      fx = Math.round((x - tx) * 256),
      fy = Math.round((y - ty) * 256),
      n = Math.pow(2, z),
      t = "";
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        let X = (((tx + dx) % n) + n) % n,
          Y = ty + dy;
        if (Y >= 0 && Y < n) t += `<img src="${UB_OSM}${z}/${X}/${Y}.png" style="left:${dx * 256 - fx}px;top:${dy * 256 - fy}px" alt="" draggable="false">`;
      }
    return `<div class="ub-map${o.tap ? " tap" : ""}" data-z="${z}" data-lat="${g.lat}" data-lon="${g.lon}" role="img" aria-label="${esc(o.label || "Mapa del campo")}"><div class="ub-t">${t}</div><span class="ub-pin" aria-hidden="true"></span><a class="ub-osm" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a></div>`;
  }
  /* Mapa + botones para quien solo mira (enlace del equipo, familia, Inicio) */
  function ubVer(n, geo, o = {}) {
    let g = ubGeo(geo);
    if (!g) return n ? `<p class="ub-l">📍 ${esc(n)}</p>` : "";
    return `<div class="ub-ver">${n ? `<p class="ub-l">📍 ${esc(n)}</p>` : ""}${o.sinMapa ? "" : ubMapa(g, { label: "Mapa: " + (n || "campo") })}<div class="ub-ctl"><a class="primary small" href="${ubLlegar(g)}" target="_blank" rel="noopener">🧭 Cómo llegar</a>${ubIOS ? `<a class="secondary small" href="${ubApple(g)}" target="_blank" rel="noopener">Apple Maps</a>` : ""}</div></div>`;
  }
  /* «Mis campos»: los campos ya buscados, para elegirlos con un toque (en este dispositivo) */
  const ubMisKey = () => `mf_campos:${curUser || ""}`;
  function ubMis() {
    try {
      let L = JSON.parse(localStorage.getItem(ubMisKey()) || "[]");
      return Array.isArray(L) ? L.filter((x) => x && x.n && ubGeo(x)) : [];
    } catch (e) {
      return [];
    }
  }
  function ubMisGuarda(L) {
    try {
      localStorage.setItem(ubMisKey(), JSON.stringify(L));
    } catch (e) {}
  }
  const ubMisMax = () => (esPro() ? UB_MIS_PRO : LIM.campos);
  /* Devuelve un aviso si no cabe (plan gratuito) */
  function ubMisAnade(n, geo) {
    let g = ubGeo(geo);
    n = String(n || "").trim().slice(0, 120);
    if (!g || !n) return "";
    let L = ubMis(),
      i = L.findIndex((x) => fold(x.n) === fold(n));
    if (i >= 0) L[i] = { n, ...g };
    else if (L.length >= ubMisMax())
      return esPro()
        ? ""
        : `En el plan gratuito guardas ${LIM.campos} campos en «Mis campos» y ya los tienes. Quita uno con la ✕ o, con Pro, guárdalos todos.${enAndroid ? "" : ' <button type="button" class="linkb" data-ub="pro">Ver el plan Pro</button>'}`;
    else L.push({ n, ...g });
    ubMisGuarda(L);
    return "";
  }
  /* Cada sitio donde se pone el campo registra cómo leerlo y guardarlo */
  const UB = {};
  function ubReg(k, get, set, o = {}) {
    let v = UB[k] || {};
    UB[k] = { ...v, get, set, ...o };
    return k;
  }
  function ubHtml(k) {
    let c = UB[k];
    if (!c) return "";
    let v = c.get() || {},
      g = ubGeo(v.geo),
      ro = !!viendo,
      M = ro ? [] : ubMis();
    if (ro) return `<div class="ub" data-ubk="${esc(k)}"><span class="ci-l">${c.lab || "Campo"}</span>${ubVer(v.n, g) || '<p class="muted">Sin indicar.</p>'}</div>`;
    return `<div class="ub" data-ubk="${esc(k)}">${c.fed && c.fed.puede() ? `<button type="button" class="secondary small ub-fed" data-ub="fed"${c.busy ? " disabled" : ""}>${c.busy === "fed" ? "Mirando la federación…" : "🏟️ Poner el campo de la federación"}</button>` : ""}<label class="ci-l">${c.lab || "Campo o dirección"}<span class="ub-row"><input data-ubn ${c.inp || ""} maxlength="120" placeholder="Ej.: Campo Municipal de Armilla" value="${esc(v.n || "")}" autocomplete="off" enterkeyhint="search"><button type="button" class="secondary small" data-ub="buscar"${c.busy ? " disabled" : ""}>${c.busy ? "Buscando…" : "🔎 Buscar en el mapa"}</button></span></label>${
      M.length
        ? `<div class="ub-mis"><span>⭐ Mis campos:</span>${M.map((x, i) => `<span class="ub-chip"><button type="button" data-ub="mis" data-i="${i}">${esc(x.n)}</button><button type="button" class="ub-x" data-ub="misdel" data-i="${i}" aria-label="Quitar ${esc(x.n)} de Mis campos">✕</button></span>`).join("")}</div>`
        : ""
    }${
      c.res
        ? c.res.length
          ? `<div class="ub-res" role="list"><p class="hint">¿Cuál es? Toca el bueno:</p>${c.res.map((r, i) => `<button type="button" role="listitem" class="ub-r" data-ub="pick" data-i="${i}"><b>${esc(r.t)}</b><small>${esc(r.d)}</small></button>`).join("")}<button type="button" class="linkb" data-ub="nores">Ninguno es el bueno</button></div>`
          : `<p class="hint ub-msg">No lo encuentro en el mapa. Prueba con el nombre del pueblo o la calle (por ejemplo «Calle Real 5, Armilla»).</p>`
        : ""
    }${c.msg ? `<p class="hint ub-msg">${c.msg}</p>` : ""}${
      g
        ? `${ubMapa(g, { z: c.z, tap: 1 })}<p class="hint">Si el punto rojo no está justo en el campo, toca en el mapa dónde está.</p><div class="ub-ctl"><a class="primary small" href="${ubLlegar(g)}" target="_blank" rel="noopener">🧭 Cómo llegar</a>${ubIOS ? `<a class="secondary small" href="${ubApple(g)}" target="_blank" rel="noopener">Apple Maps</a>` : ""}<button type="button" class="secondary small" data-ub="zin" aria-label="Acercar el mapa">＋</button><button type="button" class="secondary small" data-ub="zout" aria-label="Alejar el mapa">－</button><button type="button" class="secondary small" data-ub="quitar">Quitar del mapa</button></div>`
        : ""
    }</div>`;
  }
  /* Repinta solo el bloque (no se pierde lo demás que se está escribiendo) */
  function ubPinta(k) {
    document.querySelectorAll(".ub[data-ubk]").forEach((el) => {
      if (el.dataset.ubk !== k) return;
      let w = document.createElement("div");
      w.innerHTML = ubHtml(k);
      if (w.firstChild) el.replaceWith(w.firstChild);
    });
  }
  let ubUlt = 0;
  const ubCache = {};
  async function ubNominatim(q, es) {
    let w = ubUlt + 1100 - Date.now();
    if (w > 0) await new Promise((r) => setTimeout(r, w));
    ubUlt = Date.now();
    let r = await Promise.race([
      fetch(UB_NOM + encodeURIComponent(q) + (es ? "&countrycodes=es" : ""), { headers: { Accept: "application/json" } }),
      new Promise((_, no) => setTimeout(() => no(new Error("tiempo")), 12000)),
    ]);
    if (!r.ok) throw new Error("http " + r.status);
    let d = await r.json();
    return (Array.isArray(d) ? d : [])
      .map((x) => {
        let g = ubGeo({ lat: x.lat, lon: x.lon }),
          P = String(x.display_name || "").split(",").map((s) => s.trim()).filter(Boolean),
          t = String(x.name || "").trim() || P[0] || "";
        if (P[0] === t) P.shift();
        return g && t ? { t: t.slice(0, 120), d: P.filter((s) => !/^\d{5}$/.test(s)).slice(0, 4).join(", "), ...g } : null;
      })
      .filter(Boolean);
  }
  async function ubBusca(q) {
    let k = fold(q);
    if (ubCache[k]) return ubCache[k];
    let L = await ubNominatim(q, true);
    if (!L.length) L = await ubNominatim(q, false);
    return (ubCache[k] = L);
  }
  function ubPon(k, n, geo, guarda) {
    let c = UB[k];
    if (!c) return;
    c.set(String(n || "").trim().slice(0, 120), ubGeo(geo));
    c.msg = guarda && geo ? ubMisAnade(n, geo) : "";
    ubPinta(k);
  }
  async function ubAct(b) {
    let el = b.closest(".ub[data-ubk]"),
      k = el && el.dataset.ubk,
      c = k && UB[k];
    if (!c || viendo) return;
    let a = b.dataset.ub,
      inp = el.querySelector("[data-ubn]"),
      txt = inp ? inp.value.trim() : "",
      v = c.get() || {};
    if (a === "buscar") {
      if (txt.length < 3) {
        c.msg = "Escribe el nombre del campo y el pueblo, o la dirección.";
        return ubPinta(k);
      }
      if (txt !== (v.n || "")) c.set(txt, ubGeo(v.geo));
      c.busy = true;
      c.res = null;
      c.msg = "";
      ubPinta(k);
      try {
        c.res = await ubBusca(txt);
      } catch (e) {
        c.res = null;
        c.msg = "No se ha podido buscar ahora. Revisa la conexión y vuelve a probar.";
      }
      c.busy = false;
      return ubPinta(k);
    }
    if (a === "fed") {
      c.busy = "fed";
      c.res = null;
      c.msg = "";
      ubPinta(k);
      let r = null;
      try {
        r = await c.fed.trae();
      } catch (e) {
        c.msg = esc(e.message || String(e));
      }
      c.busy = false;
      if (!r) return ubPinta(k);
      c.set(r.n, null);
      c.z = UB_Z;
      try {
        c.res = await ubBusca(r.q[0]);
        if (!c.res.length && r.q[1]) c.res = await ubBusca(r.q[1]);
      } catch (e) {
        c.res = null;
      }
      c.msg = `Según la federación se juega en <b>${esc(r.lu)}</b>${r.txt ? " (" + esc(r.txt) + ")" : ""}. ${c.res && c.res.length ? "Toca el bueno para ponerlo en el mapa; si sale solo el pueblo, después toca en el mapa dónde está el campo." : "Ya está escrito; si quieres el mapa, busca la calle o el pueblo."}`;
      if (c.res && !c.res.length) c.res = null;
      return ubPinta(k);
    }
    if (a === "pick") {
      let r = c.res && c.res[+b.dataset.i];
      if (!r) return;
      c.res = null;
      c.z = UB_Z;
      return ubPon(k, txt || r.t, r, true);
    }
    if (a === "nores") {
      c.res = null;
      c.msg = "Prueba a escribir la calle y el pueblo y vuelve a buscar. También puedes buscar algo que esté al lado y tocar en el mapa dónde está el campo.";
      return ubPinta(k);
    }
    if (a === "mis") {
      let x = ubMis()[+b.dataset.i];
      if (!x) return;
      c.res = null;
      c.z = UB_Z;
      return ubPon(k, x.n, x, false);
    }
    if (a === "misdel") {
      let L = ubMis();
      L.splice(+b.dataset.i, 1);
      ubMisGuarda(L);
      c.msg = "";
      return ubPinta(k);
    }
    if (a === "zin" || a === "zout") {
      c.z = Math.max(5, Math.min(19, (c.z || UB_Z) + (a === "zin" ? 1 : -1)));
      return ubPinta(k);
    }
    if (a === "pro") return proLimite(`En el plan gratuito guardas ${LIM.campos} campos en «Mis campos». Buscar el campo en el mapa y «Cómo llegar» siguen siendo gratis.`);
    if (a === "quitar") {
      c.res = null;
      c.msg = "";
      return ubPon(k, txt, null, false);
    }
  }
  /* Tocar en el mapa mueve el punto */
  function ubToca(e, m) {
    let el = m.closest(".ub[data-ubk]"),
      k = el && el.dataset.ubk,
      c = k && UB[k];
    if (!c || viendo) return;
    let R = m.getBoundingClientRect(),
      z = +m.dataset.z,
      [x, y] = ubTile({ lat: +m.dataset.lat, lon: +m.dataset.lon }, z),
      g = ubDeTile(x + (e.clientX - (R.left + R.width / 2)) / 256, y + (e.clientY - (R.top + R.height / 2)) / 256, z);
    if (!g) return;
    let inp = el.querySelector("[data-ubn]");
    c.z = z;
    ubPon(k, inp ? inp.value : (c.get() || {}).n, g, true);
  }
  document.addEventListener("click", (e) => {
    let b = e.target.closest(".ub [data-ub]");
    if (b) return void ubAct(b).catch((x) => note(x.message || String(x)));
    let m = e.target.closest(".ub .ub-map.tap");
    if (m && !e.target.closest("a")) ubToca(e, m);
  });
  /* Lo escrito se guarda al momento en el partido y la convocatoria, y al salir del campo en el entreno */
  function ubTexto(e, fin) {
    let i = e.target.closest && e.target.closest(".ub [data-ubn]");
    if (!i) return;
    let k = i.closest(".ub").dataset.ubk,
      c = UB[k];
    if (!c || viendo || (c.lento && !fin)) return;
    let v = c.get() || {},
      n = i.value.trim().slice(0, 120);
    if (n === (v.n || "").trim() && (n || !ubGeo(v.geo))) return;
    c.set(n, n ? ubGeo(v.geo) : null);
    if (!n && ubGeo(v.geo)) ubPinta(k);
  }
  document.addEventListener("input", (e) => ubTexto(e, false));
  document.addEventListener("change", (e) => ubTexto(e, true));
  document.addEventListener("keydown", (e) => {
    let i = e.key === "Enter" && e.target.closest && e.target.closest(".ub [data-ubn]");
    if (!i) return;
    e.preventDefault();
    ubTexto({ target: i }, true);
    let b = i.closest(".ub").querySelector("[data-ub=buscar]");
    if (b) b.click();
  });
  /* Partido (nuevo o editando): dentro de alineacion.conv, junto a la hora y la citación */
  function ubPartido(d) {
    if (UB.pd && UB.pd.d !== d) delete UB.pd;
    return ubHtml(
      ubReg(
        "pd",
        () => {
          let c = (state.draft && state.draft.alineacion.conv) || {};
          return { n: c.lugar || "", geo: c.geo };
        },
        (n, g) => {
          if (!state.draft) return;
          let a = state.draft.alineacion,
            c = { ...(a.conv || {}), lugar: n };
          if (g) c.geo = g;
          else delete c.geo;
          a.conv = c;
        },
        { lab: "📍 Campo del partido", d, fed: { puede: lgCampoPuede, trae: lgCampoTrae } },
      ),
    );
  }
  /* Entreno: columna entrenamientos.lugar (si ya se ejecutó supabase-ubicacion.sql) */
  function ubEntreno(t) {
    if (!state.lugOk) return "";
    return ubHtml(
      ubReg(
        "tr:" + t.id,
        () => {
          let l = t.lugar && typeof t.lugar === "object" ? t.lugar : {};
          return { n: l.n || "", geo: l };
        },
        (n, g) => {
          let l = n || g ? { n, ...(g || {}) } : null;
          if (JSON.stringify(l) === JSON.stringify(t.lugar || null)) return;
          trSave(t, { lugar: l });
        },
        { lab: "📍 Dónde entrenamos", lento: true },
      ),
    );
  }
  const ubDeTr = (t) => (t && t.lugar && typeof t.lugar === "object" ? t.lugar : null);
  function blankAlign() {
    let f = Object.keys(formations[state.mode])[0];
    return { formation: f, slots: {} };
  }
  /* Jornada / competición de cada partido (v11.32). Va dentro de la alineación (sin SQL):
     alineacion.jornada = { t: "liga" | "copa" | "torneo" | "amistoso" | "", n: "7" | "Octavos" } */
  const JOR_T = [["liga", "Liga"], ["copa", "Copa"], ["torneo", "Torneo"], ["amistoso", "Amistoso"]];
  function jorTxt(al) {
    let j = al && al.jornada;
    if (!j || typeof j !== "object") return "";
    let t = JOR_T.find((z) => z[0] === j.t),
      n = String(j.n || "").trim(),
      num = /^\d+$/.test(n);
    if (!t || t[0] === "liga") return n ? (num ? "Jornada " + n : n) : t ? "Liga" : "";
    return n ? t[1] + " · " + (num && t[0] !== "amistoso" ? "Ronda " + n : n) : t[1];
  }
  /* Para un partido nuevo: si el último de liga tenía número, propone el siguiente */
  function jorSiguiente() {
    let L = games()
      .filter((m) => m.alineacion && m.alineacion.jornada && m.alineacion.jornada.t === "liga" && /^\d+$/.test(String(m.alineacion.jornada.n || "").trim()))
      .sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)));
    return L.length ? { t: "liga", n: String(Math.min(99, Number(L[0].alineacion.jornada.n) + 1)) } : null;
  }
  function jorCampos(d) {
    let j = (d.alineacion && d.alineacion.jornada) || {};
    return `<div class="formgrid jor-g"><label>Competición<select id="jorT">${[["", "Sin indicar"], ...JOR_T].map((z) => `<option value="${z[0]}" ${(j.t || "") === z[0] ? "selected" : ""}>${z[1]}</option>`).join("")}</select></label><label>Jornada o ronda<input id="jorN" value="${esc(j.n || "")}" maxlength="20" autocomplete="off" placeholder="Ej.: 7 u Octavos"></label></div>`;
  }
  function jorLee(al) {
    let t = (($("jorT") || {}).value || "").trim(),
      n = (($("jorN") || {}).value || "").trim().slice(0, 20);
    if (!$("jorT")) return;
    if (t || n) al.jornada = { t, n };
    else delete al.jornada;
  }
  /* ===== Clasificación de la liga (v11.41) =====
     Cada equipo ve cómo van los demás equipos de su liga. Las webs de las federaciones (iSquad,
     fcf.cat…) no dejan que un programa las lea solo, así que el entrenador abre la web de su
     federación desde la app, copia la tabla (o los resultados de la jornada) y la pega: la app la
     reconoce. También puede apuntar resultados a mano y la app calcula la clasificación, y sus
     partidos de liga con resultado se suman solos. Va en la columna equipos.liga
     (supabase-liga.sql); sin ella se guarda en el dispositivo.
     liga = { url, nom, yo, act, tabla: [{n, pts, pj, g, e, p, gf, gc}], res: [{j, l, v, gl, gv}] }
     Ver es gratis siempre. Plan gratuito: pegar la tabla o resultados LIM.lg días al mes. */
  const LG_EQ = 40,
    LG_RES = 600;
  const lgKey = (id) => "mf_liga:" + (id || state.mode);
  const lgInt = (v, mn, mx) => Math.max(mn, Math.min(mx, Math.round(Number(v) || 0)));
  const lgTxt = (v, n) => String(v == null ? "" : v).replace(/\s+/g, " ").trim().slice(0, n);
  function lgLimpio(x) {
    x = x && typeof x === "object" ? x : {};
    let url = lgTxt(x.url, 400);
    return {
      url: /^https?:\/\/[^\s"'<>]+$/i.test(url) ? url : "",
      nom: lgTxt(x.nom, 60),
      yo: lgTxt(x.yo, 60),
      act: /^\d{4}-\d{2}-\d{2}$/.test(x.act || "") ? x.act : "",
      fed:
        x.fed && typeof x.fed === "object" && /^\d+$/.test(x.fed.d) && /^\d+$/.test(x.fed.c) && /^\d+$/.test(x.fed.g)
          ? {
              d: x.fed.d,
              c: x.fed.c,
              g: x.fed.g,
              cn: lgTxt(x.fed.cn, 90),
              gn: lgTxt(x.fed.gn, 60),
              t: lgTxt(x.fed.t, 30),
              /* Jornadas de la competición (v11.42): [[número, "12 · 13-12-2026"]] */
              jl: (Array.isArray(x.fed.jl) ? x.fed.jl : [])
                .filter((z) => Array.isArray(z) && /^\d{1,2}$/.test(z[0]))
                .slice(0, 60)
                .map((z) => [z[0], lgTxt(z[1], 30)]),
            }
          : null,
      tabla: (Array.isArray(x.tabla) ? x.tabla : [])
        .slice(0, LG_EQ)
        .map((r) => ({
          n: lgTxt(r && r.n, 60),
          pts: lgInt(r.pts, -99, 999),
          pj: lgInt(r.pj, 0, 99),
          g: lgInt(r.g, 0, 99),
          e: lgInt(r.e, 0, 99),
          p: lgInt(r.p, 0, 99),
          gf: lgInt(r.gf, 0, 999),
          gc: lgInt(r.gc, 0, 999),
        }))
        .filter((r) => r.n),
      res: (Array.isArray(x.res) ? x.res : [])
        .slice(0, LG_RES)
        .map((r) => ({ j: lgInt(r && r.j, 0, 99), l: lgTxt(r.l, 60), v: lgTxt(r.v, 60), gl: lgInt(r.gl, 0, 99), gv: lgInt(r.gv, 0, 99) }))
        .filter((r) => r.l && r.v),
    };
  }
  function lgOf(id) {
    id = id === undefined ? curTeam() : id;
    let t = state.teams.find((z) => z.id === id),
      x = t && t.liga ? parseJson(t.liga, null) : null;
    if (!x)
      try {
        x = JSON.parse(localStorage.getItem(lgKey(id)) || "null");
      } catch (e) {}
    return lgLimpio(x);
  }
  async function lgGuarda(L) {
    let id = curTeam(),
      local = false;
    L = lgLimpio(L);
    try {
      if (!id && state.teamsOk) id = await firstTeam(teamName());
      if (!id) throw Error("liga");
      let r = await db.from("equipos").update({ liga: L }).eq("id", id);
      if (r.error) throw r.error;
      let t = state.teams.find((z) => z.id === id);
      if (t) t.liga = L;
      try {
        localStorage.removeItem(lgKey(id));
      } catch (e) {}
    } catch (e) {
      if (!/liga/i.test((e && e.message) || "")) return note(friendly(e.message || String(e))), false;
      /* Sin la columna en el servidor: se guarda en este dispositivo */
      local = true;
      let t = state.teams.find((z) => z.id === id);
      if (t) delete t.liga;
      try {
        localStorage.setItem(lgKey(id), JSON.stringify(L));
      } catch (z) {}
    }
    return local ? "local" : true;
  }
  /* Nombres de equipo: sin tildes, mayúsculas, puntos ni siglas (C.D., C.F., U.D., Club…) */
  function lgNorm(s) {
    return String(s || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[.,;:'"´`()\[\]]/g, " ")
      .replace(/\b(c ?d|c ?f|u ?d|a ?d|s ?d|c ?d ?e|e ?f|a ?c ?d|club|deportivo|futbol|f ?c|f ?b ?c|c ?p|cp|sad)\b/g, " ")
      /* v11.57: sin la categoría («CD Valderrubio Prebenjamín» = «C.D. Valderrubio Fútbol 98») */
      .replace(/\b(prebenjamin|prebejamin|prebenjamines|benjamin|benjamines|alevin|alevines|infantil|infantiles|cadete|cadetes|juvenil|juveniles|senior|aficionado|femenino|femenina|masculino)\b/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }
  function lgParecido(a, b) {
    a = lgNorm(a);
    b = lgNorm(b);
    if (!a || !b) return 0;
    if (a === b) return 1;
    if (a.indexOf(b) >= 0 || b.indexOf(a) >= 0) return 0.85;
    let A = a.split(" "),
      B = b.split(" "),
      com = A.filter((w) => w.length > 1 && B.indexOf(w) >= 0).length;
    return com / Math.max(A.length, B.length);
  }
  /* El equipo de la tabla que más se parece a un nombre (o "" si ninguno se parece) */
  function lgBusca(nombres, n, min) {
    let best = "",
      bv = min || 0.5;
    nombres.forEach((x) => {
      let v = lgParecido(x, n);
      if (v > bv || (v === bv && !best)) (best = x), (bv = v);
    });
    return best;
  }
  const lgNombres = (L) => {
    let S = [];
    L.tabla.forEach((r) => S.indexOf(r.n) < 0 && S.push(r.n));
    L.res.forEach((r) => [r.l, r.v].forEach((n) => S.indexOf(n) < 0 && S.push(n)));
    return S;
  };
  /* Mi equipo en la liga: el que eligió el entrenador o el que más se parece al nombre del equipo */
  function lgYo(L) {
    let N = lgNombres(L);
    if (L.yo && N.indexOf(L.yo) >= 0) return L.yo;
    return lgBusca(N, teamName(), 0.5) || teamName();
  }
  /* Mis partidos de liga con resultado y número de jornada que no estén ya entre los resultados */
  function lgMios(L) {
    let yo = lgYo(L) || teamName(),
      N = lgNombres(L),
      out = [];
    games().forEach((m) => {
      let a = m.alineacion || {},
        j = a.jornada,
        r = a.resultado;
      if (!r || !j || j.t !== "liga" || !/^\d+$/.test(String(j.n || "").trim())) return;
      let n = lgInt(j.n, 0, 99),
        riv = lgBusca(N, m.rival, 0.5) || lgTxt(m.rival, 60) || "Rival";
      if (L.res.some((x) => x.j === n && (x.l === yo || x.v === yo))) return;
      out.push({ j: n, l: yo, v: riv, gl: lgInt(r.gf, 0, 99), gv: lgInt(r.gc, 0, 99), mio: true });
    });
    return out;
  }
  const lgTodos = (L) => L.res.concat(lgMios(L));
  /* Clasificación: la pegada de la federación, o calculada con los resultados (3 puntos por victoria) */
  function lgTabla(L) {
    if (L.tabla.length) return { T: L.tabla.map((r) => ({ ...r })), de: "tabla" };
    let M = {},
      eq = (n) => (M[n] = M[n] || { n, pts: 0, pj: 0, g: 0, e: 0, p: 0, gf: 0, gc: 0 }),
      R = lgTodos(L);
    R.forEach((r) => {
      let a = eq(r.l),
        b = eq(r.v);
      a.pj++, b.pj++;
      a.gf += r.gl, a.gc += r.gv, b.gf += r.gv, b.gc += r.gl;
      if (r.gl > r.gv) a.g++, b.p++, (a.pts += 3);
      else if (r.gl < r.gv) b.g++, a.p++, (b.pts += 3);
      else a.e++, b.e++, a.pts++, b.pts++;
    });
    let T = Object.keys(M).map((k) => M[k]);
    T.sort((a, b) => b.pts - a.pts || b.gf - b.gc - (a.gf - a.gc) || b.gf - a.gf || a.n.localeCompare(b.n));
    return { T, de: R.length ? "res" : "" };
  }
  /* --- Leer lo que se pega de la web de la federación --- */
  const lgEsNum = (s) => /^[+-]?\d{1,3}$/.test(s);
  /* Letras de «últimos resultados» (G E P / V E D) que algunas webs ponen en la tabla */
  const lgLetras = (s) => /^[GEPVDN]$/.test(s);
  function lgLimpiaNombre(W) {
    while (W.length && (lgLetras(W[0]) || /^(º|ª|-|–|\|)$/.test(W[0]))) W.shift();
    while (W.length && (lgLetras(W[W.length - 1]) || /^(-|–|\|)$/.test(W[W.length - 1]))) W.pop();
    return lgTxt(W.join(" ").replace(/^\d+\s*[º.ª-]\s*/, ""), 60);
  }
  /* Números de una fila → pts, pj, g, e, p, gf, gc. Busca PJ = G + E + P.
     Puede cumplirse en varios sitios (p. ej. 18 10 5 3 2: 18 = 10 + 5 + 3), así que se prueban
     todos y gana el que tiene los puntos delante y cuadra con 3·G + E (v11.42). */
  function lgFila(N) {
    let best = null,
      bs = -1;
    for (let i = 0; i + 5 < N.length; i++) {
      let pj = N[i],
        g = N[i + 1],
        e = N[i + 2],
        p = N[i + 3],
        gf = N[i + 4],
        gc = N[i + 5];
      if (pj < 0 || g < 0 || e < 0 || p < 0 || pj !== g + e + p || pj > 60 || gf < 0 || gc < 0) continue;
      let pts = i > 0 ? N[i - 1] : N.length > i + 6 && N[i + 6] !== gf - gc ? N[i + 6] : 3 * g + e,
        sc = (pts === 3 * g + e ? 2 : 0) + (i > 0 ? 1 : 0);
      if (sc > bs) (bs = sc), (best = { pts, pj, g, e, p, gf, gc });
    }
    return best;
  }
  const LG_CAB = /^(pos|posici[oó]n|equipo|equipos|pts|puntos|ptos|pt|j|pj|jug|jugados|g|pg|gan|ganados|e|pe|emp|empatados|p|pp|per|perdidos|gf|gc|f|c|ga|dg|dif|df|\+\/-|goles|favor|contra|a favor|en contra|sanc|sanci[oó]n|[uú]ltimos|forma|racha|clasificaci[oó]n|#)$/i;
  function lgLeeTabla(txt) {
    let toks = String(txt || "")
        .replace(/ /g, " ")
        .split(/\s+/)
        .map((s) => s.trim())
        .filter((s) => s && !LG_CAB.test(s)),
      grupos = [];
    /* Grupos alternos de palabras y de números */
    toks.forEach((s) => {
      let num = lgEsNum(s),
        u = grupos[grupos.length - 1];
      if (u && u.num === num) u.t.push(num ? Number(s) : s);
      else grupos.push({ num, t: [num ? Number(s) : s] });
    });
    let filas = [],
      nombre = [],
      conPos = false;
    for (let k = 0; k < grupos.length; k++) {
      let G = grupos[k];
      if (!G.num) {
        nombre = nombre.concat(G.t);
        continue;
      }
      let N = G.t.slice();
      if (!filas.length && !nombre.length) {
        /* Números antes del primer nombre: la posición (1) */
        conPos = N[N.length - 1] === 1;
        continue;
      }
      let f = N.length >= 6 ? lgFila(N) : null;
      if (!f) {
        /* Pocos números: la posición del siguiente o parte del nombre (p. ej. «Atlético 2000») */
        if (N.length <= 2 && N[N.length - 1] === filas.length + 2 && nombre.length && lgEsNum(String(N[0])) && k + 1 < grupos.length && conPos) {
          nombre = [];
          continue;
        }
        nombre = nombre.concat(N.map(String));
        continue;
      }
      let n = lgLimpiaNombre(nombre);
      if (n) filas.push({ n, ...f });
      nombre = [];
      if (N[N.length - 1] === filas.length + 1 && N.length > 7) conPos = true;
    }
    return filas.slice(0, LG_EQ);
  }
  /* Resultados: «Local 2 - 1 Visitante» en una línea, o cada cosa en su línea */
  function lgLeeRes(txt) {
    let L = String(txt || "")
        .replace(/ /g, " ")
        .split(/\n/)
        .map((s) => s.replace(/\s+/g, " ").trim())
        .filter(Boolean),
      basura = (s) => /^\d{1,2}[\/.]\d{1,2}([\/.]\d{2,4})?$|^\d{1,2}:\d{2}( h)?$|^(jornada|j)\s*\d+$|^(campo|estadio|pabell[oó]n|polideportivo|municipal)\b|^(ver|acta|detalle|aplazado|suspendido|vs|-)$/i.test(s),
      out = [],
      R1 = /^(.+?)\s+(\d{1,2})\s*[-–]\s*(\d{1,2})\s+(.+)$/,
      SC = /^(\d{1,2})\s*[-–]\s*(\d{1,2})$/;
    L.forEach((s) => {
      let m = s.match(R1);
      if (m && !/^\d+$/.test(m[1]) && !/^\d+$/.test(m[4])) out.push({ l: m[1], gl: +m[2], gv: +m[3], v: m[4] });
    });
    if (!out.length) {
      let C = L.filter((s) => !basura(s));
      for (let i = 0; i < C.length; i++) {
        let m = C[i].match(SC),
          dos = !m && /^\d{1,2}$/.test(C[i]) && /^\d{1,2}$/.test(C[i + 1] || "");
        if (!m && !dos) continue;
        let l = C[i - 1],
          v = C[i + (dos ? 2 : 1)];
        if (l && v && !/^\d/.test(l) && !/^\d/.test(v)) out.push({ l, gl: +(m ? m[1] : C[i]), gv: +(m ? m[2] : C[i + 1]), v });
        if (dos) i++;
      }
    }
    return out
      .map((r) => ({ l: lgTxt(r.l.replace(/\s+\d{1,2}:\d{2}$/, ""), 60), v: lgTxt(r.v.replace(/\s+\d{1,2}:\d{2}$/, ""), 60), gl: lgInt(r.gl, 0, 99), gv: lgInt(r.gv, 0, 99) }))
      .filter((r) => r.l && r.v && r.l !== r.v)
      .slice(0, 40);
  }
  /* --- Federación Andaluza: automático (v11.41) ---
     stars.rfaf.es deja que se lea su clasificación. La función «liga-rfaf» de Supabase la lee
     (con la sesión del entrenador) y la app guarda la tabla y los resultados de la última jornada.
     Se actualiza sola al abrir la clasificación si han pasado 3 horas. Cuenta como un día de
     «pegar» en el plan gratuito (LIM.lg al mes); con Pro, ilimitado. */
  const LG_DELEG = [["5", "Granada"], ["2", "Almería"], ["3", "Cádiz"], ["4", "Córdoba"], ["6", "Huelva"], ["7", "Jaén"], ["8", "Málaga"], ["1", "Sevilla"], ["9", "Andaluza (regional)"]];
  async function lgFn(body) {
    let h = { "Content-Type": "application/json", apikey: c.supabaseAnonKey },
      s = await db.auth.getSession(),
      t = s && s.data && s.data.session && s.data.session.access_token;
    if (t) h.Authorization = "Bearer " + t;
    let r = await fetch(c.supabaseUrl + "/functions/v1/liga-rfaf", { method: "POST", headers: h, body: JSON.stringify(body) }),
      d = await r.json().catch(() => ({}));
    if (!r.ok || d.error) throw new Error(d.error || "No se ha podido leer la web de la federación (" + r.status + ").");
    return d;
  }
  /* ¿Puede actualizar hoy sin preguntar? (Pro, o un día ya contado, o le quedan días) */
  const lgDia = () => "d" + ymd(new Date());
  const lgPuedeYa = () => esPro() || (envLee().lg || []).includes(lgDia()) || envUsados("lg") < LIM.lg;
  /* Mete en la liga lo leído de la federación */
  function lgMete(L, d) {
    if (Array.isArray(d.tabla) && d.tabla.length) L.tabla = d.tabla;
    let R = d.res || {},
      j = lgInt(R.j, 0, 99),
      P = (R.partidos || []).filter((x) => x && x.gl != null && x.gv != null);
    if (j && P.length) {
      L.res = L.res.filter((x) => x.j !== j);
      P.forEach((x) => L.res.push({ j, l: lgTxt(x.l, 60), v: lgTxt(x.v, 60), gl: lgInt(x.gl, 0, 99), gv: lgInt(x.gv, 0, 99) }));
    }
    L.act = ymd(new Date());
    if (L.fed) {
      L.fed.t = new Date().toISOString();
      if (Array.isArray(d.jornadas) && d.jornadas.length) L.fed.jl = d.jornadas.slice(0, 60).map((x) => [String(x.id), lgTxt(x.n, 30)]);
    }
    return L;
  }
  let lgCargando = false;
  async function lgActualizaFed(manual) {
    let L = lgOf();
    if (!L.fed || lgCargando || viendo) return;
    if (manual ? !envPuede("lg", lgDia()) : !lgPuedeYa()) return;
    if (!manual && !envPuede("lg", lgDia())) return;
    lgCargando = true;
    if (lgEd && lgEd.v === "ver" && !$("info").classList.contains("hidden")) lgPinta();
    try {
      let d = await lgFn({ op: "liga", d: L.fed.d, c: L.fed.c, g: L.fed.g });
      L = lgOf();
      if (!L.fed) return;
      lgMete(L, d);
      if (!(await lgGuarda(L))) return;
      if (manual) note("Clasificación actualizada desde la Federación Andaluza.", true);
    } catch (e) {
      if (manual) note(e.message || String(e));
    } finally {
      lgCargando = false;
      if (lgEd && lgEd.v === "ver" && !$("info").classList.contains("hidden") && $("infoTitle").textContent === "Clasificación de la liga") lgPinta();
      render();
    }
  }
  const lgFedViejo = (L) => L.fed && (!L.fed.t || Date.now() - Date.parse(L.fed.t) > 3 * 36e5);
  function lgFedHtml(L) {
    if (L.fed)
      return `<div class="lg-fed on"><b>🔄 Federación Andaluza</b><span>${esc(L.fed.cn)}${L.fed.gn ? " · " + esc(L.fed.gn) : ""}</span><small class="muted">${lgCargando ? "Actualizando…" : L.fed.t ? "Se actualiza sola. Última vez: " + esc(fmtDate(L.fed.t.slice(0, 10))) + " " + esc(L.fed.t.slice(11, 16)) + " (UTC)" : "Se actualiza sola"}</small>${viendo ? "" : `<div class="btools"><button type="button" class="secondary small" data-lg="fedAct"${lgCargando ? " disabled" : ""}>Actualizar ahora</button><button type="button" class="secondary small" data-lg="fedQuita">Desconectar</button></div>`}</div>${lgJorHtml(L)}`;
    return viendo ? "" : `<div class="lg-fed"><b>¿Tu equipo juega en Andalucía?</b><span>Conecta tu liga de la Federación Andaluza y la clasificación y los resultados se ponen solos.</span><div class="btools"><button type="button" class="primary small" data-lg="fed">Conectar con la Federación Andaluza</button></div></div>`;
  }
  /* Jornadas de la Federación Andaluza (v11.42): resultados de cualquier jornada, con fecha, hora,
     campo y estado. Ver otra jornada cuenta como un día de federación en el plan gratuito. */
  function lgJorHtml(L) {
    let jl = L.fed && L.fed.jl;
    if (!jl || !jl.length) return "";
    let e = lgEd || {},
      J = e.jor,
      yo = lgYo(L),
      N = lgNombres(L),
      esYo = (n) => n === yo || lgBusca([yo], n, 0.85) === yo;
    return `<div class="lg-jfed"><label>Ver jornada<select id="lgFj"><option value="">Elegir…</option>${jl.map((z) => `<option value="${esc(z[0])}" ${J && String(J.j) === z[0] ? "selected" : ""}>${esc(z[1])}</option>`).join("")}</select></label>${
      e.jorCargando
        ? `<p class="muted">Leyendo la jornada…</p>`
        : J
          ? J.partidos.length
            ? `<div class="lg-jor"><b>Jornada ${J.j}</b>${J.partidos
                .map(
                  (x) =>
                    `<div class="lg-pf${esYo(x.l) || esYo(x.v) ? " yo" : ""}"><div class="lg-r"><span>${esc(x.l)}</span><b>${x.gl == null ? "-" : x.gl + " - " + x.gv}</b><span>${esc(x.v)}</span></div><small class="muted">${[x.f, x.h && x.h !== "Pendiente" ? x.h + " h" : x.h ? "hora pendiente" : "", x.lu, x.est].filter(Boolean).map(esc).join(" · ")}</small></div>`,
                )
                .join("")}</div>`
            : `<p class="muted">La federación todavía no tiene partidos en esa jornada.</p>`
          : ""
    }${e.jorErr ? `<p class="lg-mal">${esc(e.jorErr)}</p>` : ""}<p class="muted lg-actas">Las actas de los partidos solo están en la web de la federación. <a href="https://www.rfaf.es/" target="_blank" rel="noopener">Abrir la web de la Federación Andaluza</a></p></div>`;
  }
  async function lgVerJornada(j) {
    let L = lgOf();
    if (!L.fed || !lgEd) return;
    lgEd.jorErr = "";
    if (!j) return (lgEd.jor = null), lgPinta();
    if (!envPuede("lg", lgDia())) return;
    let e = lgEd;
    e.jorCargando = true;
    lgPinta();
    try {
      let d = await lgFn({ op: "jornada", d: L.fed.d, c: L.fed.c, g: L.fed.g, j });
      if (lgEd !== e) return;
      let R = d.res || {};
      e.jor = {
        j: lgInt(R.j || j, 0, 99),
        partidos: (R.partidos || []).slice(0, 40).map((x) => ({ l: lgTxt(x.l, 60), v: lgTxt(x.v, 60), gl: x.gl == null ? null : lgInt(x.gl, 0, 99), gv: x.gv == null ? null : lgInt(x.gv, 0, 99), f: lgTxt(x.f, 20), h: lgTxt(x.h, 20), lu: lgTxt(x.lu, 120), est: lgTxt(x.est, 30) })),
      };
    } catch (x) {
      e.jorErr = x.message || String(x);
    }
    e.jorCargando = false;
    if (lgEd === e) {
      let y = $("infoBody").scrollTop;
      lgPinta();
      $("infoBody").scrollTop = y;
      let q = $("infoBody").querySelector(".lg-jfed");
      if (q && q.getBoundingClientRect().top > window.innerHeight) try { q.scrollIntoView({ block: "start" }); } catch (z) {}
    }
  }
  /* ===== Campo del partido desde la federación (v11.45) =====
     Con la liga conectada a la Federación Andaluza, en el partido «🏟️ Poner el campo de la
     federación» busca ese partido en su jornada (por el número de jornada o por la fecha), escribe
     el campo donde se juega y lo busca en el mapa. Cuenta como día de federación (LIM.lg). */
  const lgCampoPuede = () => !viendo && !!lgOf().fed;
  const lgTit = (s) => String(s || "").toLowerCase().replace(/(^|[\s(\-\/])(\S)/g, (m, a, b) => a + b.toUpperCase()).replace(/\b(De|Del|La|Las|Los|El|Y)\b/g, (w, x, i) => (i ? w.toLowerCase() : w));
  /* «Alomartes (Íllora) - LOS FAROLES CAMPO MUNICIPAL (F11-F7)» o «GRANADA RFAF, MIGUEL PRIETO (F11-F7)» */
  function lgCampoLee(lu) {
    let t = lgTxt(lu, 160).replace(/\s*\((F\d+|FS|F\.?S\.?)[^)]*\)\s*$/i, ""),
      pu = "",
      ca = t,
      m = t.match(/^(.+?)\s+-\s+(.+)$/) || t.match(/^([^,]+),\s*(.+)$/);
    if (m) (pu = m[1].replace(/\bRFAF\b/i, "").trim()), (ca = m[2].trim());
    let mu = (pu.match(/\(([^)]+)\)/) || [])[1] || "",
      pb = pu.replace(/\s*\([^)]*\)/, "").trim(),
      C = lgTit(ca),
      P = lgTit(pb);
    return {
      n: (C + (P && fold(C).indexOf(fold(P)) < 0 ? " (" + P + ")" : "")).slice(0, 120),
      q: [[C, P, lgTit(mu)].filter(Boolean).join(", "), [P, lgTit(mu)].filter(Boolean).join(", ")].filter(Boolean),
    };
  }
  /* Número de jornada del partido: el escrito (liga) o el de la fecha más cercana del calendario */
  function lgCampoJor(L) {
    let t = (($("jorT") || {}).value || "").trim(),
      n = (($("jorN") || {}).value || "").trim();
    if ((t === "liga" || !t) && /^\d+$/.test(n)) return n;
    let f = (($("date") || {}).value || (state.draft && state.draft.fecha) || "").slice(0, 10),
      T = Date.parse(f),
      best = "",
      bd = 5 * 864e5;
    if (!T) return "";
    (L.fed.jl || []).forEach((x) => {
      let m = String(x[1] || "").match(/(\d{2})-(\d{2})-(\d{4})/),
        d = m ? Math.abs(Date.parse(m[3] + "-" + m[2] + "-" + m[1]) - T) : Infinity;
      if (d <= bd) (bd = d), (best = String(x[0]));
    });
    return best;
  }
  async function lgCampoTrae() {
    let L = lgOf();
    if (!L.fed) return null;
    let j = lgCampoJor(L);
    if (!j) throw new Error("Pon el número de jornada (competición «Liga») o la fecha del partido y vuelve a pulsar.");
    if (!envPuede("lg", lgDia())) return null;
    let d = await lgFn({ op: "jornada", d: L.fed.d, c: L.fed.c, g: L.fed.g, j }),
      P = ((d.res || {}).partidos || []).filter((x) => x && x.l && x.v),
      riv = (($("rival") || {}).value || (state.draft && state.draft.rival) || "").trim(),
      N = [];
    P.forEach((x) => N.push(x.l, x.v));
    let yo = lgBusca(N, (L.yo && N.indexOf(L.yo) >= 0 && L.yo) || lgYo(L) || teamName(), 0.5),
      rv = riv ? lgBusca(N, riv, 0.5) : "",
      x = P.find((p) => yo && rv && [p.l, p.v].indexOf(yo) >= 0 && [p.l, p.v].indexOf(rv) >= 0) || P.find((p) => yo && (p.l === yo || p.v === yo)) || P.find((p) => rv && (p.l === rv || p.v === rv));
    if (!P.length) throw new Error(`La federación todavía no tiene los partidos de la jornada ${j}.`);
    if (!x) throw new Error(`No encuentro tu partido en la jornada ${j} de la federación. Revisa el rival o la jornada.`);
    if (!x.lu) throw new Error(`La federación todavía no dice el campo de tu partido de la jornada ${j}.`);
    let otro = x.l === yo ? x.v : x.l;
    if (!riv && otro && $("rival")) {
      $("rival").value = otro;
      if (state.draft) state.draft.rival = otro;
    }
    let r = lgCampoLee(x.lu);
    return { ...r, lu: lgTit(x.lu.replace(/\s*\((F\d+|FS)[^)]*\)\s*$/i, "")), txt: ["Jornada " + j, x.l + " - " + x.v, x.f, x.h && x.h !== "Pendiente" ? x.h + " h" : ""].filter(Boolean).join(" · ") };
  }
  $("info").addEventListener("change", (e) => {
    if (e.target.id === "lgFj") lgVerJornada(e.target.value);
  });
  /* v11.57: filtrar las competiciones por categoría y «Buscar mi equipo».
     «benjamín» no vale para «prebenjamín»; sin tildes ni mayúsculas. */
  const LG_CATRE = { prebenjamin: /pre ?benjamin|prebejamin/, benjamin: /(^|[^a-z])benjamin/, alevin: /alevin/, infantil: /infantil/, cadete: /cadete/, juvenil: /juvenil/, senior: /senior|aficionado|penas/ };
  function lgCompVale(n, f) {
    let F = fold(f).trim(),
      N = fold(n);
    if (!F) return true;
    let k = (CATS.find((z) => fold(z[1]).split(" ")[0] === F || z[0] === F.replace(/\s+/g, "")) || [])[0];
    if (k && LG_CATRE[k]) return LG_CATRE[k].test(N);
    return F.split(/\s+/).every((w) => N.indexOf(w) >= 0);
  }
  function lgCompOpts(e) {
    let C = (e.comps || []).filter((x) => x.id === e.c || lgCompVale(x.n, e.f || ""));
    return `<option value="">${e.comps ? (C.length ? "Elegir…" : "Ninguna con ese nombre") : "Cargando…"}</option>${C.map((x) => `<option value="${esc(x.id)}" ${e.c === x.id ? "selected" : ""}>${esc(x.n)}</option>`).join("")}`;
  }
  /* Categoría y nombre del equipo para buscarlo en la federación */
  const lgMiCat = () => (catOf(undefined, curTeam()) || [])[0] || "";
  const lgMiNom = () => {
    let n = teamName();
    return n === "Mi equipo" ? "" : n;
  };
  function lgBuscaHtml(e) {
    let r = e.bRes;
    return `<div class="lg-fed lg-busca"><b>🔎 Buscar mi equipo</b><span>Escribe el nombre de tu equipo (el del club o el pueblo) y la app mira en todas las competiciones de tu categoría en qué grupo estáis.</span><label>Nombre del equipo<input id="lgFq" maxlength="60" value="${esc(e.q == null ? lgMiNom() : e.q)}" placeholder="Ej.: Valderrubio" autocomplete="off"></label><label>Categoría<select id="lgFcat"><option value="">Elegir…</option>${CATS.map((z) => `<option value="${z[0]}" ${(e.cat == null ? lgMiCat() : e.cat) === z[0] ? "selected" : ""}>${esc(z[1])}</option>`).join("")}</select></label><div class="btools"><button type="button" class="primary small" data-lg="fedBusca"${e.bCargando ? " disabled" : ""}>${e.bCargando ? "Buscando en la federación…" : "Buscar mi equipo"}</button></div>${e.bErr ? `<p class="lg-mal">${esc(e.bErr)}</p>` : ""}${
      r
        ? r.length
          ? `<p><b>${r.length === 1 ? "Lo he encontrado. Tócalo para conectar:" : "He encontrado " + r.length + " equipos parecidos. Toca el tuyo para conectar:"}</b></p>${r.map((x, i) => `<button type="button" class="secondary lg-hit" data-lg="fedElige" data-i="${i}"${e.cargando ? " disabled" : ""}><b>${esc(x.n)}</b><span>${esc(x.cn)} · ${esc(x.gn)}</span></button>`).join("")}`
          : `<p class="lg-mal">No encuentro ningún equipo con ese nombre en ${esc((CATS.find((z) => z[0] === e.cat) || [, "esa categoría"])[1])}. Prueba solo con el nombre del pueblo o del club (sin «CD», «Prebenjamín»…), o elige tú abajo la competición y el grupo.</p>`
        : ""
    }</div>`;
  }
  function lgFedForm() {
    let e = lgEd;
    if (e.f == null) e.f = ((CATS.find((z) => z[0] === lgMiCat()) || [])[1] || "").split(" ")[0];
    return `<p>Elige tu delegación y busca tu equipo, o elige tú la competición y el grupo, como en la web de la Federación Andaluza. La app leerá la clasificación y los resultados cada vez que la abras.</p><label>Delegación<select id="lgFd"><option value="">Elegir…</option>${LG_DELEG.map((x) => `<option value="${x[0]}" ${e.d === x[0] ? "selected" : ""}>${x[1]}</option>`).join("")}</select></label>${
      e.d && e.comps ? lgBuscaHtml(e) + `<p class="muted">O elige tú la competición y el grupo:</p><label>Buscar la competición<input id="lgFf" maxlength="40" value="${esc(e.f || "")}" placeholder="Ej.: prebenjamín, alevín, 3ª…" autocomplete="off"></label>` : ""
    }${
      e.d && (e.comps || !e.err)
        ? `<label>Competición<select id="lgFc"${e.comps ? "" : " disabled"}>${lgCompOpts(e)}</select></label>`
        : ""
    }${e.c ? `<label>Grupo<select id="lgFg"${e.grupos ? "" : " disabled"}><option value="">${e.grupos ? "Elegir…" : "Cargando…"}</option>${(e.grupos || []).map((x) => `<option value="${esc(x.id)}" ${e.g === x.id ? "selected" : ""}>${esc(x.n)}</option>`).join("")}</select></label>` : ""}${e.err ? `<p class="lg-mal">${esc(e.err)}</p>${e.d && !e.comps ? `<div class="btools"><button type="button" class="secondary small" data-lg="fedOtra">Volver a probar</button></div>` : ""}` : ""}<div class="stack"><button type="button" class="primary" data-lg="fedOk"${e.g && !e.cargando ? "" : " disabled"}>${e.cargando ? "Leyendo la federación…" : "Conectar"}</button><button type="button" class="secondary" data-lg="ver">Volver</button></div><p class="muted">Los datos son los que publica la Real Federación Andaluza de Fútbol en su web. Si cambian algo, lo verás la próxima vez que se actualice.</p>`;
  }
  async function lgFedCambia(id, v) {
    let e = lgEd;
    if (!e || e.v !== "fed") return;
    e.err = "";
    try {
      if (id === "lgFd") {
        Object.assign(e, { d: v, c: "", g: "", comps: null, grupos: null, bRes: null, bErr: "" });
        lgPinta();
        if (!v) return;
        let r = await lgFn({ op: "comps", d: v }).catch((x) => {
          if (lgEd === e && e.d === v) e.comps = null;
          throw x;
        });
        if (lgEd !== e || e.d !== v) return;
        e.comps = r.comps || [];
        if (!e.comps.length) e.err = "No hay competiciones en esa delegación ahora mismo.";
      } else if (id === "lgFc") {
        Object.assign(e, { c: v, g: "", grupos: null });
        lgPinta();
        if (!v) return;
        let r = await lgFn({ op: "grupos", d: e.d, c: v });
        if (lgEd !== e || e.c !== v) return;
        e.grupos = r.grupos || [];
        if (e.grupos.length === 1) e.g = e.grupos[0].id;
        if (!e.grupos.length) e.err = "Esa competición todavía no tiene grupos.";
      } else if (id === "lgFg") e.g = v;
    } catch (x) {
      e.err = x.message || String(x);
    }
    lgPinta();
  }
  $("info").addEventListener("change", (e) => {
    if (/^lgF[dcg]$/.test(e.target.id)) lgFedCambia(e.target.id, e.target.value);
    if (e.target.id === "lgFcat" && lgEd && lgEd.v === "fed") lgEd.cat = e.target.value;
  });
  /* Escribir en «Buscar la competición» filtra la lista sin volver a pintar (no se pierde el teclado) */
  $("info").addEventListener("input", (e) => {
    let x = lgEd;
    if (!x || x.v !== "fed") return;
    if (e.target.id === "lgFf") {
      x.f = e.target.value;
      let s = $("lgFc");
      if (s) s.innerHTML = lgCompOpts(x);
    } else if (e.target.id === "lgFq") x.q = e.target.value;
  });
  /* Busca el equipo en los grupos de su categoría (no cuenta como día de federación) */
  async function lgFedBusca() {
    let e = lgEd;
    if (!e || e.v !== "fed" || !e.d || e.bCargando) return;
    let q = (e.q == null ? lgMiNom() : e.q).trim(),
      cat = e.cat == null ? lgMiCat() : e.cat;
    e.q = q;
    e.cat = cat;
    e.bErr = "";
    e.bRes = null;
    if (lgNorm(q).length < 3) return (e.bErr = "Escribe el nombre de tu equipo (por ejemplo, el del pueblo o el club)."), lgPinta();
    if (!cat) return (e.bErr = "Elige la categoría de tu equipo."), lgPinta();
    e.bCargando = true;
    lgPinta();
    try {
      let r = await lgFn({ op: "busca", d: e.d, q, cat, fs: state.mode === "fs" });
      if (lgEd !== e) return;
      e.bRes = (r.eq || []).slice(0, 12);
    } catch (x) {
      e.bErr = x.message || String(x);
    }
    e.bCargando = false;
    if (lgEd === e) lgPinta();
  }
  /* --- Pantallas --- */
  let lgEd = null;
  const lgSigJ = (L) => {
    let mx = 0;
    lgTodos(L).forEach((r) => (mx = Math.max(mx, r.j)));
    return Math.min(99, mx + 1) || 1;
  };
  function lgTablaHtml(L, max) {
    let t = lgTabla(L),
      yo = lgYo(L),
      T = t.T;
    if (!T.length) return "";
    let i0 = 0;
    if (max && T.length > max) {
      let iy = T.findIndex((r) => r.n === yo);
      i0 = Math.max(0, Math.min(T.length - max, iy - Math.floor(max / 2)));
      T = T.slice(i0, i0 + max);
    }
    return `<div class="lg-wrap"><table class="lg-t"><thead><tr><th>#</th><th class="lg-n">Equipo</th><th>Pts</th><th>PJ</th><th>G</th><th>E</th><th>P</th><th>GF</th><th>GC</th><th>DG</th></tr></thead><tbody>${T.map(
      (r, i) =>
        `<tr${r.n === yo ? ' class="yo"' : ""}><td>${i0 + i + 1}</td><td class="lg-n">${esc(r.n)}</td><td><b>${r.pts}</b></td><td>${r.pj}</td><td>${r.g}</td><td>${r.e}</td><td>${r.p}</td><td>${r.gf}</td><td>${r.gc}</td><td>${r.gf - r.gc > 0 ? "+" : ""}${r.gf - r.gc}</td></tr>`,
    ).join("")}</tbody></table></div>`;
  }
  function lgResHtml(L) {
    let R = lgTodos(L),
      yo = lgYo(L);
    if (!R.length) return "";
    let J = [];
    R.forEach((r) => J.indexOf(r.j) < 0 && J.push(r.j));
    J.sort((a, b) => b - a);
    return `<details class="lg-res"${L.tabla.length ? "" : " open"}><summary>Resultados (${R.length})</summary>${J.map(
      (j) =>
        `<div class="lg-jor"><b>${j ? "Jornada " + j : "Sin jornada"}</b>${R.filter((r) => r.j === j)
          .map((r) => {
            return `<div class="lg-r${r.l === yo || r.v === yo ? " yo" : ""}"><span>${esc(r.l)}</span><b>${r.gl} - ${r.gv}</b><span>${esc(r.v)}</span>${r.mio ? `<small class="muted" title="Sale de tu partido">tuyo</small>` : viendo ? "" : `<button type="button" class="ib" data-lg="quita" data-i="${L.res.indexOf(r)}" aria-label="Quitar este resultado">${ic("x", 16)}</button>`}</div>`;
          })
          .join("")}</div>`,
    ).join("")}</details>`;
  }
  function lgCuandoTxt(L) {
    return L.act ? "Actualizada el " + fmtDate(L.act) : "";
  }
  function lgVerHtml() {
    let L = lgOf(),
      t = lgTabla(L),
      yo = lgYo(L),
      N = lgNombres(L),
      ed = !viendo,
      h = `<p class="muted">${esc(teamName())} · ${esc(MN())}${L.nom ? " · <b>" + esc(L.nom) + "</b>" : ""}</p>`;
    if (t.T.length) {
      let iy = t.T.findIndex((r) => r.n === yo);
      h += `${iy >= 0 ? `<div class="lg-pos"><b>${iy + 1}º</b><span>de ${t.T.length} · ${t.T[iy].pts} puntos</span></div>` : ""}${lgTablaHtml(L)}<p class="muted lg-de">${
        t.de === "tabla" ? (L.fed ? "Clasificación de la Federación Andaluza. " : "Clasificación pegada de la web de la federación. ") + esc(lgCuandoTxt(L)) : "Calculada con los resultados que tienes (3 puntos por victoria y 1 por empate)."
      }</p>`;
      if (ed && N.length)
        h += `<label class="lg-yo">Mi equipo en la tabla<select id="lgYo"><option value="">Elegir…</option>${N.map((n) => `<option ${n === yo ? "selected" : ""}>${esc(n)}</option>`).join("")}</select></label>`;
    } else
      h += `<div class="lg-vacia"><p><b>Ve cómo van todos los equipos de tu liga.</b></p><ol><li>Guarda el enlace de tu liga en la web de tu federación.</li><li>Ábrela desde aquí, copia la clasificación (o los resultados de la jornada) y pégala.</li><li>La app la reconoce y te dice en qué puesto vais.</li></ol><p class="muted">También puedes apuntar los resultados a mano y la app calcula la tabla. Tus partidos de liga con resultado se suman solos.</p></div>`;
    h += lgResHtml(L) + lgFedHtml(L);
    if (ed)
      h += `<div class="stack">${L.url ? `<a class="primary" href="${esc(L.url)}" target="_blank" rel="noopener">${ic("link", 18)}Abrir la web de mi liga</a>` : `<button type="button" class="primary" data-lg="enlace">${ic("link", 18)}Guardar el enlace de mi liga</button>`}<button type="button" class="${L.url ? "primary" : "secondary"}" data-lg="pegaT">Pegar la clasificación</button><button type="button" class="secondary" data-lg="pegaR">Pegar los resultados de una jornada</button><button type="button" class="secondary" data-lg="mano">${ic("plus", 18)}Apuntar un resultado a mano</button>${t.T.length ? `<button type="button" class="secondary" data-lg="wa">${ic("share", 18)}Enviar la clasificación por WhatsApp</button>` : ""}${L.url ? `<button type="button" class="secondary small" data-lg="enlace">Cambiar el enlace de la liga</button>` : ""}${L.tabla.length ? `<button type="button" class="secondary small" data-lg="borraT">Quitar la tabla pegada (calcularla con los resultados)</button>` : ""}</div>${esPro() ? "" : `<p class="muted lim-q">Ver la clasificación y apuntar resultados a mano es gratis. Plan gratuito: pegar la tabla o los resultados (o actualizar desde la federación) ${LIM.lg} días al mes (te quedan ${Math.max(0, LIM.lg - envUsados("lg"))}). Con Pro, ilimitado.</p>`}`;
    return h;
  }
  const LG_COMO = `<details class="lg-como"><summary>¿Cómo copio la tabla?</summary><ol><li>Pulsa «Abrir la web de mi liga» y busca la clasificación (o los resultados de la jornada).</li><li><b>En el móvil</b>: mantén el dedo sobre el primer equipo, arrastra hasta el último y pulsa «Copiar». <b>En el ordenador</b>: selecciona la tabla con el ratón y pulsa Ctrl + C.</li><li>Vuelve aquí, mantén el dedo en el recuadro y pulsa «Pegar».</li></ol><p class="muted">Funciona con las webs de las federaciones (también las de iSquad) y con cualquier tabla con equipo, puntos, partidos jugados, ganados, empatados, perdidos y goles.</p></details>`;
  function lgPinta() {
    let L = lgOf(),
      e = lgEd || { v: "ver" },
      h = "";
    if (e.v === "ver") h = lgVerHtml();
    else if (e.v === "fed") h = lgFedForm();
    else if (e.v === "enlace")
      h = `<p>Busca tu liga en la web de tu federación (la clasificación de tu grupo), copia la dirección de la página y pégala aquí. Así la abres con un toque cada jornada.</p><label>Enlace de la liga<input id="lgUrl" type="url" inputmode="url" value="${esc(L.url)}" placeholder="https://…" autocomplete="off"></label><label>Nombre de la liga (opcional)<input id="lgNom" maxlength="60" value="${esc(L.nom)}" placeholder="Ej.: Alevín 2ª Grupo 3"></label><div class="stack"><button type="button" class="primary" data-lg="enlaceOk">Guardar</button><button type="button" class="secondary" data-lg="ver">Volver</button></div>`;
    else if (e.v === "pegaT" || e.v === "pegaR") {
      let tab = e.v === "pegaT",
        P = e.prev;
      h = `<p>${tab ? "Pega aquí la <b>clasificación</b> copiada de la web de tu federación." : "Pega aquí los <b>resultados de la jornada</b> copiados de la web de tu federación (por ejemplo «CD Norte 2 - 1 UD Sur»)."}</p>${L.url ? `<div class="btools"><a class="secondary small" href="${esc(L.url)}" target="_blank" rel="noopener">${ic("link", 16)}Abrir la web de mi liga</a></div>` : ""}<textarea id="lgTxt" rows="7" placeholder="${tab ? "1  CD Norte  25  10  8  1  1  30  8…" : "CD Norte  2 - 1  UD Sur…"}">${esc(e.txt || "")}</textarea>${tab ? "" : `<label class="lg-jn">Jornada<input id="lgJ" type="number" inputmode="numeric" min="1" max="99" value="${e.j || lgSigJ(L)}"></label>`}${LG_COMO}<div class="stack"><button type="button" class="primary" data-lg="lee">Leer</button><button type="button" class="secondary" data-lg="ver">Volver</button></div>`;
      if (P)
        h += P.length
          ? `<div class="lg-prev"><p><b>${tab ? "He encontrado " + P.length + " equipos" : "He encontrado " + P.length + " resultados"}</b>. Revisa que esté bien y guarda.</p>${
              tab
                ? lgTablaHtml({ tabla: P, res: [], yo: L.yo })
                : P.map((r) => `<div class="lg-r"><span>${esc(r.l)}</span><b>${r.gl} - ${r.gv}</b><span>${esc(r.v)}</span></div>`).join("")
            }<div class="stack"><button type="button" class="primary" data-lg="guardaP">Guardar ${tab ? "la clasificación" : "los resultados"}</button></div></div>`
          : `<p class="lg-mal">No he encontrado ${tab ? "ninguna fila de la clasificación" : "ningún resultado"}. Copia desde el primer equipo hasta el último, con los números, y vuelve a probar. Si no sale, apunta los resultados a mano.</p>`;
    } else if (e.v === "mano") {
      let N = lgNombres(L);
      h = `<p>Apunta un resultado de tu liga. Con los resultados, la app calcula la clasificación.</p><datalist id="lgEqs">${N.map((n) => `<option value="${esc(n)}">`).join("")}</datalist><label class="lg-jn">Jornada<input id="lgJ" type="number" inputmode="numeric" min="1" max="99" value="${e.j || lgSigJ(L)}"></label><div class="lg-mano"><label>Local<input id="lgL" list="lgEqs" maxlength="60" autocomplete="off"></label><label>Goles<input id="lgGL" type="number" inputmode="numeric" min="0" max="99" value="0"></label><label>Visitante<input id="lgV" list="lgEqs" maxlength="60" autocomplete="off"></label><label>Goles<input id="lgGV" type="number" inputmode="numeric" min="0" max="99" value="0"></label></div><div class="stack"><button type="button" class="primary" data-lg="manoOk">Guardar resultado</button><button type="button" class="secondary" data-lg="ver">Volver</button></div>`;
    }
    let y = $("infoBody").scrollTop;
    ciOpen("Clasificación de la liga", h);
    if (e.v === "ver") $("infoBody").scrollTop = y;
  }
  function lgAbre() {
    lgEd = { v: "ver" };
    lgPinta();
    $("infoBody").scrollTop = 0;
    if (lgFedViejo(lgOf())) lgActualizaFed(false);
  }
  function lgWaTxt() {
    let L = lgOf(),
      t = lgTabla(L),
      yo = lgYo(L);
    return (
      `🏆 Clasificación${L.nom ? " · " + L.nom : ""}\n` +
      t.T.map((r, i) => `${i + 1}. ${r.n === yo ? "*" + r.n + "*" : r.n} · ${r.pts} pts (${r.pj} PJ, ${r.gf}-${r.gc})`).join("\n") +
      `\n\nHecho con Mi Fútbol JV32 · app.monetizaplus.com`
    );
  }
  async function lgAct(b) {
    let k = b.dataset.lg;
    if (k === "abrir") return lgAbre();
    if (k === "ver") return (lgEd = { v: "ver" }), lgPinta();
    if (k === "wa") {
      let t = lgWaTxt();
      try {
        window.open("https://wa.me/?text=" + encodeURIComponent(t), "_blank", "noopener");
      } catch (x) {
        copiaTexto(t, "Clasificación copiada. Pégala en WhatsApp.");
      }
      return;
    }
    if (viendo) return note(SOLO_VER);
    let L = lgOf();
    if (k === "enlace" || k === "pegaT" || k === "pegaR" || k === "mano") {
      lgEd = { v: k };
      lgPinta();
      $("infoBody").scrollTop = 0;
      let f = $(k === "enlace" ? "lgUrl" : k === "mano" ? "lgL" : "lgTxt");
      if (f && k !== "mano") try { f.focus(); } catch (x) {}
      return;
    }
    if (k === "fed") {
      lgEd = { v: "fed", d: "", c: "", g: "" };
      lgPinta();
      $("infoBody").scrollTop = 0;
      return;
    }
    if (k === "fedBusca") return lgFedBusca();
    if (k === "fedOtra") return lgEd && lgFedCambia("lgFd", lgEd.d);
    if (k === "fedElige") {
      let e = lgEd,
        x = e && e.bRes && e.bRes[+b.dataset.i];
      if (!x) return;
      Object.assign(e, { c: x.c, g: x.g, yo: x.n, grupos: [{ id: x.g, n: x.gn }] });
      if (!(e.comps || []).some((z) => z.id === x.c)) e.comps = (e.comps || []).concat([{ id: x.c, n: x.cn }]);
      k = "fedOk";
    }
    if (k === "fedOk") {
      let e = lgEd;
      if (!e || e.v !== "fed" || !e.g || e.cargando) return;
      if (!envPuede("lg", lgDia())) return;
      e.cargando = true;
      e.err = "";
      lgPinta();
      try {
        let d = await lgFn({ op: "liga", d: e.d, c: e.c, g: e.g });
        if (!(d.tabla || []).length && !((d.res || {}).partidos || []).length) throw new Error("La federación todavía no tiene clasificación ni resultados de ese grupo.");
        let cn = ((e.comps || []).find((x) => x.id === e.c) || {}).n || "",
          gn = ((e.grupos || []).find((x) => x.id === e.g) || {}).n || "";
        L = lgOf();
        L.fed = { d: e.d, c: e.c, g: e.g, cn, gn, t: "" };
        if (!L.nom) L.nom = lgTxt(cn + (gn && gn !== "Grupo Único" ? " · " + gn : ""), 60);
        L.url = "https://stars.rfaf.es/?widget_view=classification&delegacion=" + e.d + "&competicion=" + e.c + "&grupo=" + e.g;
        lgMete(L, d);
        if (e.yo) L.yo = lgTxt(e.yo, 60);
        let r = await lgGuarda(L);
        if (!r) return (e.cargando = false), lgPinta();
        note("Liga conectada con la Federación Andaluza." + (r === "local" ? " De momento solo en este dispositivo (falta un paso en el servidor)." : ""), r !== "local");
        lgEd = { v: "ver" };
        lgPinta();
        $("infoBody").scrollTop = 0;
        return render();
      } catch (x) {
        e.cargando = false;
        e.err = x.message || String(x);
        return lgPinta();
      }
    }
    if (k === "fedAct") return lgActualizaFed(true);
    if (k === "fedQuita") {
      L.fed = null;
      if (!(await lgGuarda(L))) return;
      note("Desconectada de la federación. La tabla y los resultados se quedan guardados.", true);
      return lgPinta();
    }
    if (k === "enlaceOk") {
      let u = ($("lgUrl").value || "").trim();
      if (u && !/^https?:\/\//i.test(u)) u = "https://" + u;
      if (u && !/^https?:\/\/[^\s"'<>]+\.[^\s"'<>]+$/i.test(u)) return note("Ese enlace no parece válido. Cópialo de la barra de direcciones de la web de tu federación.");
      L.url = u;
      L.nom = $("lgNom").value;
      let r = await lgGuarda(L);
      if (!r) return;
      note(r === "local" ? "Enlace guardado en este dispositivo (falta un paso en el servidor)." : "Enlace de la liga guardado.", true);
      return (lgEd = { v: "ver" }), lgPinta();
    }
    if (k === "lee") {
      lgEd.txt = $("lgTxt").value;
      if ($("lgJ")) lgEd.j = lgInt($("lgJ").value, 1, 99);
      lgEd.prev = lgEd.v === "pegaT" ? lgLeeTabla(lgEd.txt) : lgLeeRes(lgEd.txt);
      lgPinta();
      let p = $("infoBody").querySelector(".lg-prev, .lg-mal");
      if (p) try { p.scrollIntoView({ block: "start" }); } catch (x) {}
      return;
    }
    if (k === "guardaP") {
      let P = lgEd && lgEd.prev;
      if (!P || !P.length) return;
      if (!envPuede("lg", "d" + ymd(new Date()))) return;
      if (lgEd.v === "pegaT") L.tabla = P;
      else {
        let j = lgEd.j || lgSigJ(L),
          N = lgNombres(L);
        P.forEach((r) => {
          let l = lgBusca(N, r.l, 0.85) || r.l,
            v = lgBusca(N, r.v, 0.85) || r.v;
          L.res = L.res.filter((x) => !(x.j === j && x.l === l && x.v === v));
          L.res.push({ j, l, v, gl: r.gl, gv: r.gv });
        });
      }
      L.act = ymd(new Date());
      let r = await lgGuarda(L);
      if (!r) return;
      note((lgEd.v === "pegaT" ? "Clasificación guardada." : "Resultados guardados.") + (r === "local" ? " De momento solo en este dispositivo (falta un paso en el servidor)." : ""), r !== "local");
      lgEd = { v: "ver" };
      lgPinta();
      $("infoBody").scrollTop = 0;
      return render();
    }
    if (k === "manoOk") {
      let l = lgTxt($("lgL").value, 60),
        v = lgTxt($("lgV").value, 60),
        j = lgInt($("lgJ").value, 1, 99);
      if (!l || !v) return note("Escribe el equipo local y el visitante.");
      if (lgNorm(l) === lgNorm(v)) return note("El local y el visitante no pueden ser el mismo equipo.");
      let N = lgNombres(L);
      l = lgBusca(N, l, 0.85) || l;
      v = lgBusca(N, v, 0.85) || v;
      L.res = L.res.filter((x) => !(x.j === j && x.l === l && x.v === v));
      L.res.push({ j, l, v, gl: lgInt($("lgGL").value, 0, 99), gv: lgInt($("lgGV").value, 0, 99) });
      L.act = ymd(new Date());
      let r = await lgGuarda(L);
      if (!r) return;
      note("Resultado guardado." + (L.tabla.length ? " Ojo: se ve la tabla que pegaste; quítala para calcularla con los resultados." : ""), true);
      lgEd = { v: "mano", j };
      lgPinta();
      return render();
    }
    if (k === "quita") {
      let i = +b.dataset.i;
      if (!(i >= 0 && i < L.res.length)) return;
      L.res.splice(i, 1);
      if (!(await lgGuarda(L))) return;
      lgPinta();
      return render();
    }
    if (k === "borraT") {
      L.tabla = [];
      if (!(await lgGuarda(L))) return;
      note("Tabla quitada: ahora se calcula con los resultados.", true);
      lgPinta();
      return render();
    }
  }
  async function lgSetYo(v) {
    if (viendo) return;
    let L = lgOf();
    L.yo = v;
    if (await lgGuarda(L)) lgPinta(), render();
  }
  document.addEventListener("click", (e) => {
    let b = e.target.closest && e.target.closest("[data-lg]");
    if (!b || b.disabled) return;
    if (b.tagName === "A") return;
    e.preventDefault();
    lgAct(b).catch((x) => note(x.message || String(x)));
  });
  $("info").addEventListener("change", (e) => {
    if (e.target.id === "lgYo") lgSetYo(e.target.value);
  });
  /* Tarjeta de Inicio: en qué puesto va mi equipo */
  function iniLiga() {
    let L = lgOf(),
      t = lgTabla(L),
      yo = lgYo(L),
      iy = t.T.findIndex((r) => r.n === yo);
    if (!L.tabla.length && !L.res.length)
      return viendo ? "" : `<section class="panel ini-liga"><div class="bar"><div><div class="kicker">Liga</div><h2 class="h2s">¿Cómo va tu liga?</h2><p class="muted">Pega la clasificación de la web de tu federación y mira en qué puesto vais.</p></div><button type="button" class="secondary small" data-lg="abrir">🏆 Clasificación</button></div></section>`;
    return `<section class="panel ini-liga"><div class="bar"><div><div class="kicker">Liga${L.nom ? " · " + esc(L.nom) : ""}</div><h2 class="h2s">${iy >= 0 ? `${iy + 1}º de ${t.T.length} · ${t.T[iy].pts} puntos` : "Clasificación"}</h2></div><button type="button" class="secondary small" data-lg="abrir">🏆 Ver toda</button></div>${lgTablaHtml(L, 5)}</section>`;
  }
  function editor() {
    let d = state.draft,
      f =
        formations[state.mode][d.alineacion.formation] ||
        formations[state.mode][Object.keys(formations[state.mode])[0]],
      slots = d.alineacion.slots || {},
      start = d.players.filter((x) => x.starter),
      al = d.alineacion,
      gk = gkOf(al, d.players.map((x) => x.id)),
      cap = al.capitan;
    let choices = roster()
      .map((p) => {
        let x = d.players.find((e) => e.id === p.id);
        return `<div class="checkline"><span>${esc(p.nombre)}${x && p.id === cap ? ' <em class="tg c" title="Capitán">C</em>' : ""}${x && p.id === gk ? ' <em class="tg g" title="Portero">POR</em>' : ""}</span><input type="checkbox" data-field="called" data-id="${p.id}" aria-label="Convocado: ${esc(p.nombre)}" ${x ? "checked" : ""}><input type="checkbox" data-field="starter" data-id="${p.id}" aria-label="Titular: ${esc(p.nombre)}" ${x?.starter ? "checked" : ""}><input type="number" data-field="minutes" data-id="${p.id}" aria-label="Minutos de ${esc(p.nombre)}" min="0" value="${x?.minutes || 0}" ${x ? "" : "disabled"}><input type="number" data-field="goals" data-id="${p.id}" aria-label="Goles de ${esc(p.nombre)}" min="0" value="${x?.goals || 0}" ${x ? "" : "disabled"}></div>`;
      })
      .join("");
    return `<section class="panel"><div class="bar"><div><div class="kicker">${viendo ? "Partido (solo lectura)" : state.editing ? "Editar partido" : "Nuevo partido"}</div><h2>${MN()}</h2><p class="muted">${d.players.length}${MODES[state.mode].cap ? " / " + MODES[state.mode].cap : ""} convocados · ${start.length}/${modeCount()} titulares</p></div><span class="mbtns">${viendo ? "" : `<button class="secondary small" data-cv="desde">${ic("share", 18)}Convocatoria</button>`}${state.editing && pePuede(peFind(state.editing)) ? `<button class="secondary small" data-peo="${state.editing}">${ic("live", 18)}Enlaces del directo</button>` : ""}<button class="secondary small" data-action="cancel">${ic("back", 18)}Volver</button></span></div><div class="formgrid"><label>Fecha<input id="date" type="date" value="${esc(d.fecha)}"></label><label>Rival<input id="rival" value="${esc(d.rival)}" maxlength="100" autocomplete="off"></label></div>${jorCampos(d)}${ubPartido(d)}<div class="score"><label>Goles a favor<input id="gf" type="number" min="0" max="99" inputmode="numeric" placeholder="–" value="${esc(d.gf)}"></label><span class="dash" aria-hidden="true">–</span><label>Goles en contra<input id="gc" type="number" min="0" max="99" inputmode="numeric" placeholder="–" value="${esc(d.gc)}"></label><p class="hint">Resultado (opcional)</p></div>
<div class="lineup-layout"><div><div class="position-help"><h3>Campo y posiciones</h3><select id="formation" aria-label="Formación">${Object.keys(
      formations[state.mode],
    )
      .map(
        (x) =>
          `<option ${x === d.alineacion.formation ? "selected" : ""}>${x}</option>`,
      )
      .join(
        "",
      )}</select></div><div class="tools"><button class="secondary small" data-wipe="1">${ic("eraser", 18)}Limpiar campo</button><button class="primary small" data-img="draft">${ic("download", 18)}Descargar imagen</button><span class="muted">Arrastra un jugador al campo, o toca una posición y luego un jugador.</span></div><div class="pchips">${
      roster()
        .map((p) => {
          let at = Object.values(slots).includes(p.id);
          return `<div class="pchip ${at ? "placed" : ""} ${state.selectedChip === p.id ? "sel" : ""}" data-chip="${p.id}">${avatar(p)}<span>${esc(p.nombre)}</span></div>`;
        })
        .join("") ||
      '<span class="muted">Añade primero jugadores en Plantilla.</span>'
    }</div>
<div class="field ${state.mode === "fs" ? "fs" : ""}">${fieldMarks()}${f
      .map((s, i) => {
        let pid = slots[i],
          pl = pid && state.players.find((x) => x.id === pid);
        let pc = pid && slotCol(d.alineacion, pid, gk);
        return `<div class="slot" style="left:${s[1]}%;top:${s[2]}%"><button data-slot="${i}" class="${pid ? "fill" : ""}${pid && pid === gk ? " gk" : ""} ${state.selectedSlot === i ? "sel" : ""}"${pc ? ` style="--pc:${pc};--pi:${inkOn(pc)}"` : ""} aria-label="${pid ? esc(name(pid)) + " en " + s[0] : "Posición " + s[0] + " libre"}" title="${pid ? "Arrastra para mover" : "Elegir jugador"}">${pid ? (pl && pl.foto && pl.foto.startsWith("data:") ? `<img src="${esc(pl.foto)}" alt="">${dorsal(pl) ? `<em class="dn">${dorsal(pl)}</em>` : ""}` : esc(dorsal(pl) || (name(pid)[0] || "?").toUpperCase())) : "+"}</button>${pid && pid === cap ? '<i class="capb" title="Capitán" aria-label="Capitán">C</i>' : ""}<span>${pid ? esc(name(pid)) : s[0]}</span></div>`;
      })
      .join("")}</div>
<div class="slotmenu">${
      state.selectedSlot !== null
        ? roster()
            .map(
              (p) =>
                `<button class="${slots[state.selectedSlot] === p.id ? "selected" : ""}" data-pick="${p.id}">${esc(p.nombre)}</button>`,
            )
            .join("") +
          (slots[state.selectedSlot]
            ? '<button class="danger" data-clear="1">Quitar jugador</button>' +
              `<div class="slotcol"><h4>Color de ${esc(name(slots[state.selectedSlot]))}</h4>${colorPicker(
                "al",
                slotCol(d.alineacion, slots[state.selectedSlot], gk) || (slots[state.selectedSlot] === gk ? "#fbbf24" : "#2be36a"),
                '<button type="button" data-pca="all">Poner este color a todo el equipo</button><button type="button" data-pc="">Color normal</button>',
              )}</div>`
            : "")
        : '<span class="muted">Toca una posición para elegir jugador, o arrástralo desde arriba.</span>'
    }</div></div>
<div><h3>Convocatoria</h3><div style="height:8px"></div><div class="checkline muted"><span>Jugador</span><span>Conv.</span><span>Inicial</span><span>Min.</span><span>Goles</span></div>${choices || '<div class="blank">Añade primero jugadores en Plantilla.</div>'}<h3 style="margin-top:18px">Inicial</h3><div style="margin-top:6px">${start.map((x) => `<span class="badge">${esc(name(x.id))}</span>`).join("") || '<span class="muted">Selecciona titulares.</span>'}</div>${mdEditor(d, gk)}</div></div>
<div class="savebar"><button class="primary" data-action="save" ${state.busy ? "disabled" : ""}>${ic("check", 20)}Guardar partido</button><button class="secondary" data-action="cancel">Cancelar</button></div></section>`;
  }
  /* Minuto de los goles (v11.64): si el partido se llevó en Directo vienen de ahí; si no, se apuntan aquí. */
  function mdGoles(d) {
    let x = state.editing && liveRows[state.editing],
      ev = x && Array.isArray(x.eventos) ? x.eventos.filter((z) => z && (z.t === "f" || z.t === "c" || !z.t)) : [],
      mm = (L) => (L.length ? L.map((n) => n + "'").join(", ") : "ninguno");
    if (ev.length)
      return `<h4>Minuto de los goles</h4><p class="hint">Vienen del Directo: nuestros ${mm(ev.filter((z) => z.t !== "c").map((z) => Number(z.m) || 0))} · del rival ${mm(ev.filter((z) => z.t === "c").map((z) => Number(z.m) || 0))}. Salen en «Estadísticas › ¿En qué minutos marcamos?» y en los goles encajados de cada portero.</p>`;
    let G = d.alineacion.gmin || {},
      inp = (k, l) => `<label><small>${l}</small><input type="text" inputmode="decimal" data-mdg="${k}" value="${esc(gminLista(G[k]).join(", "))}" placeholder="Ej.: 12, 34, 78" maxlength="160" aria-label="${l}"></label>`;
    return `<h4>Minuto de los goles</h4><div class="formgrid">${inp("f", "Nuestros goles (minutos)")}${inp("c", "Goles del rival (minutos)")}</div><p class="hint">Separa los minutos con comas. Sirven para ver en qué minutos marcáis y encajáis más y qué portero encajó cada gol (en «Estadísticas»). Si llevas el partido en el Directo se apuntan solos.</p>`;
  }
  /* Capitán, portero, cambios y tarjetas del partido (también se rellenan solos desde el Directo) */
  function mdEditor(d, gk) {
    let al = d.alineacion,
      conv = d.players
        .map((x) => x.id)
        .sort((a, b) => name(a).localeCompare(name(b), "es")),
      opt = (v, ph) =>
        `<option value="">${ph}</option>` +
        conv
          .map(
            (id) =>
              `<option value="${esc(id)}" ${id === v ? "selected" : ""}>${esc(dname(id))}</option>`,
          )
          .join(""),
      min = (k, i, z) =>
        `<input type="number" min="0" max="130" inputmode="numeric" data-md="${k}" data-i="${i}" data-k="m" value="${z.m === "" || z.m == null ? "" : Number(z.m) || 0}" placeholder="Min." aria-label="Minuto">`,
      del = (k, i, t) =>
        `<button type="button" class="ib d" data-mddel="${k}" data-i="${i}" aria-label="${t}" title="${t}">${ic("x", 18)}</button>`,
      cb = mdList(al, "cambios")
        .map(
          (z, i) =>
            `<div class="mdrow cb">${min("cambios", i, z)}<label><small>▼ Sale</small><select data-md="cambios" data-i="${i}" data-k="sale" aria-label="Jugador que sale">${opt(z.sale, "Sale…")}</select></label><label><small>▲ Entra</small><select data-md="cambios" data-i="${i}" data-k="entra" aria-label="Jugador que entra">${opt(z.entra, "Entra…")}</select></label>${del("cambios", i, "Quitar cambio")}</div>`,
        )
        .join(""),
      tj = mdList(al, "tarjetas")
        .map(
          (z, i) =>
            `<div class="mdrow">${min("tarjetas", i, z)}<label><small>Jugador</small><select data-md="tarjetas" data-i="${i}" data-k="pid" aria-label="Jugador de la tarjeta">${opt(z.pid, "Jugador…")}</select></label><label><small>Tarjeta</small><select data-md="tarjetas" data-i="${i}" data-k="c" aria-label="Color de la tarjeta"><option value="a" ${z.c !== "r" ? "selected" : ""}>🟨 Amarilla</option><option value="r" ${z.c === "r" ? "selected" : ""}>🟥 Roja</option></select></label>${del("tarjetas", i, "Quitar tarjeta")}</div>`,
        )
        .join(""),
      rnum = (k, i, f, v, l) =>
        `<label><small>${l}</small><input type="number" min="0" max="99" inputmode="numeric" data-md="${k}" data-i="${i}" data-k="${f}" value="${esc(v || "")}" placeholder="Nº" aria-label="${l}"></label>`,
      cbR = mdList(al, "cambiosR")
        .map(
          (z, i) =>
            `<div class="mdrow cb">${min("cambiosR", i, z)}${rnum("cambiosR", i, "sale", z.sale, "▼ Sale (dorsal)")}${rnum("cambiosR", i, "entra", z.entra, "▲ Entra (dorsal)")}${del("cambiosR", i, "Quitar cambio del rival")}</div>`,
        )
        .join(""),
      tjR = mdList(al, "tarjetasR")
        .map(
          (z, i) =>
            `<div class="mdrow r4">${min("tarjetasR", i, z)}${rnum("tarjetasR", i, "d", z.d, "Dorsal")}<label><small>Nombre</small><input data-md="tarjetasR" data-i="${i}" data-k="n" value="${esc(z.n || "")}" maxlength="30" placeholder="Opcional" aria-label="Nombre del jugador rival"></label><label><small>Tarjeta</small><select data-md="tarjetasR" data-i="${i}" data-k="c" aria-label="Color de la tarjeta"><option value="a" ${z.c !== "r" ? "selected" : ""}>🟨</option><option value="r" ${z.c === "r" ? "selected" : ""}>🟥</option></select></label>${del("tarjetasR", i, "Quitar tarjeta del rival")}</div>`,
        )
        .join(""),
      rv = esc(d.rival || "Rival");
    return `<div class="mdata"><h3 style="margin-top:18px">Datos del partido</h3><label class="mdparte">Minutos por parte<input id="mdParte" type="number" min="5" max="60" inputmode="numeric" value="${mdParte(d, state.editing)}"></label><div class="formgrid"><label>Capitán<select id="mdCap">${opt(al.capitan || "", "Sin capitán")}</select></label><label>Portero<select id="mdGk">${opt(gk, "—")}</select></label></div><p class="hint">Si no eliges portero, es el que pongas en la portería (POR).</p><h4>Cambios</h4>${cb || '<p class="muted">Sin cambios.</p>'}${mdVent(d)}<div class="hbtns"><button type="button" class="secondary small" data-mdadd="cambios">${ic("plus", 18)}Añadir cambio</button>${cb ? `<button type="button" class="secondary small" data-mdcalc="1">Calcular minutos</button>` : ""}</div><h4>Tarjetas</h4>${tj || '<p class="muted">Sin tarjetas.</p>'}<div class="hbtns"><button type="button" class="secondary small" data-mdadd="tarjetas">${ic("plus", 18)}Añadir tarjeta</button></div>${mdGoles(d)}${mdStats(d)}<h3 style="margin-top:18px">${rv} (rival)</h3><p class="hint">Del rival se apunta el dorsal y, si quieres, el nombre.</p><label class="mdparte">Tiros del rival<input type="number" min="0" max="999" inputmode="numeric" data-mdr="tir" value="${Number((al.estR || {}).tir) || ""}" placeholder="0"></label><h4>Cambios del rival</h4>${cbR || '<p class="muted">Sin cambios.</p>'}<div class="hbtns"><button type="button" class="secondary small" data-mdadd="cambiosR">${ic("plus", 18)}Añadir cambio del rival</button></div><h4>Tarjetas del rival</h4>${tjR || '<p class="muted">Sin tarjetas.</p>'}<div class="hbtns"><button type="button" class="secondary small" data-mdadd="tarjetasR">${ic("plus", 18)}Añadir tarjeta del rival</button></div></div>`;
  }
  /* Ventanas de cambios en el editor del partido: resumen por parte e interruptor */
  function mdVent(d) {
    if (state.mode === "fs") return "";
    let m0 = state.editing && state.matches.find((z) => z.id === state.editing),
      n = ventDe({ modalidad: state.mode, equipo_id: m0 ? m0.equipo_id : curTeam(), alineacion: d.alineacion }),
      sw = `<label class="lv-vsw"><input type="checkbox" id="mdVent" ${n ? "checked" : ""}> Ventanas de cambios (${VENT_N} por parte)</label>`;
    if (!n) return `<div class="md-vent">${sw}</div>`;
    let u = ventUsadas(mdList(d.alineacion, "cambios").filter((z) => z.sale || z.entra), mdParte(d, state.editing)),
      t = (p) => `<span class="${u[p].length > n ? "w" : ""}">${p}ª parte: <b>${u[p].length} de ${n}</b>${u[p].length > n ? " (te has pasado)" : ""}</span>`;
    return `<div class="md-vent">${sw}<p class="muted">Ventanas usadas · ${t(1)} · ${t(2)}</p><p class="hint">Los cambios del mismo minuto cuentan como una sola ventana. Los del descanso no gastan: apúntalos con el minuto ${mdParte(d, state.editing)} (el final de la 1ª parte).</p></div>`;
  }
  /* Robos, pérdidas, tiros, paradas, asistencias y faltas de cada convocado + faltas acumuladas */
  function mdStats(d) {
    if (!d.players.length) return "";
    let F = d.alineacion.faltas || {},
      fi = (k, l) =>
        `<label><small>${l}</small><input type="number" min="0" max="99" inputmode="numeric" data-mdfal="${k}" value="${Number(F[k]) || ""}" placeholder="0" aria-label="Faltas ${l}"></label>`,
      ps = d.players.slice().sort((a, b) => name(a.id).localeCompare(name(b.id), "es"));
    return `<h4>Estadísticas de cada jugador</h4><p class="hint">Lo que apuntes en el Directo aparece aquí solo. Puedes corregirlo.</p><div class="mdst"><table><thead><tr><th scope="col">Jugador</th>${ESTP.map((s) => `<th scope="col" title="${s[2]}">${s[3]}</th>`).join("")}</tr></thead><tbody>${ps
      .map(
        (p) =>
          `<tr><th scope="row">${esc(dname(p.id))}</th>${ESTP.map((s) => `<td><input type="number" min="0" max="999" inputmode="numeric" data-mdst="${esc(p.id)}" data-k="${s[0]}" value="${stv(p, s[0]) || ""}" placeholder="0" aria-label="${s[2]} de ${esc(name(p.id))}"></td>`).join("")}</tr>`,
      )
      .join("")}</tbody></table></div>${mdLocHtml(d)}<h4>Faltas acumuladas</h4><div class="mdfal">${fi("n1", "Nuestras 1ª")}${fi("r1", "Rival 1ª")}${fi("n2", "Nuestras 2ª")}${fi("r2", "Rival 2ª")}</div>`;
  }
  /* ===== Marcar en el campo después del partido (v11.49) =====
     En «Editar partido» (o al crear uno ya jugado) el entrenador elige jugador y acción y toca en el
     campo dónde fue: robos, pérdidas, tiros, goles, asistencias, paradas y faltas. Sirve para
     completar el mapa de calor y el campograma después del partido o viendo el vídeo. Se guarda
     igual que en el Directo (loc del convocado). Nunca más marcas que el total: si ya están todas
     las de un dato, otro toque suma uno más a ese dato (en goles no, que cambian el resultado).
     Plan gratuito: cuenta en los mismos LIM.mp partidos al mes que el Directo. Pro: ilimitado. */
  const mdLocMid = (d) => state.editing || d._mid || (d._mid = crypto.randomUUID());
  const mdLocTot = (p, k) => (k === "gol" ? Math.max(0, Number(p.goals) || 0) : stv(p, k));
  function mdLocHtml(d) {
    let ps = d.players.slice().sort((a, b) => name(a.id).localeCompare(name(b.id), "es"));
    if (!ps.length) return "";
    let q = state.mdLoc || {};
    if (!ps.some((p) => p.id === q.pid)) q.pid = ps[0].id;
    if (!LOC_K.some((k) => k[0] === q.k)) q.k = "rob";
    state.mdLoc = q;
    let mid = mdLocMid(d),
      p = ps.find((z) => z.id === q.pid),
      L = locDe(p),
      n = L.filter((z) => z[0] === q.k).length,
      tot = mdLocTot(p, q.k),
      nom = locNom(q.k).toLowerCase(),
      ok = locPuede(mid, false),
      s = campoDe(state.mode).w / 105,
      r = (1.3 * s + 0.35).toFixed(2),
      dots = L.map((z) => {
        let c = locXY(state.mode, z);
        return `<circle cx="${c[0].toFixed(1)}" cy="${c[1].toFixed(1)}" r="${r}" class="${z[0] === q.k ? "ml-on" : "ml-off"}"/>`;
      }).join(""),
      tx = !tot
        ? q.k === "gol"
          ? `No tiene goles en este partido. Si marcó, pon sus goles arriba (en la lista de convocados) y después márcalos aquí.`
          : `Toca en el campo dónde fue y se suma 1 a sus ${nom}.`
        : n < tot
          ? `<b>${n} de ${tot}</b> ${nom} marcados. Toca en el campo dónde fue ${n ? "el siguiente" : "el primero"}.`
          : q.k === "gol"
            ? `<b>Ya están marcados sus ${tot} goles.</b> Si marcó más, sube sus goles arriba.`
            : `<b>Ya están marcados sus ${tot} ${nom}.</b> Si tocas otra vez en el campo, se suma uno más.`,
      lim = esPro()
        ? ""
        : ok
          ? `<p class="muted lim-q">Plan gratuito: marcar en el campo en ${LIM.mp} partidos al mes (${(envLee().mp || []).includes(mid) ? "este partido ya cuenta" : "te quedan " + Math.max(0, LIM.mp - envUsados("mp"))}). Con Pro, ilimitado.</p>`
          : `<p class="muted lim-q">Plan gratuito: este mes ya has marcado en el campo en ${LIM.mp} partidos. Para marcar en este, plan Pro. <button type="button" class="linkb" data-mdloc-pro>Ver el plan Pro</button></p>`;
    return `<div class="md-loc"><h4>📍 Dónde fue cada acción</h4><p class="hint">Después del partido o viendo el vídeo: elige el jugador y la acción y toca en el campo dónde fue. Así salen su mapa de calor y el campograma de tiro.</p>${lim}<div class="formgrid"><label>Jugador<select id="mdLocP">${ps.map((z) => `<option value="${esc(z.id)}" ${z.id === q.pid ? "selected" : ""}>${esc(dname(z.id))}${locDe(z).length ? " · 📍" + locDe(z).length : ""}</option>`).join("")}</select></label><label>Acción<select id="mdLocK">${LOC_K.map((k) => `<option value="${k[0]}" ${k[0] === q.k ? "selected" : ""}>${k[1]} (${L.filter((z) => z[0] === k[0]).length} de ${mdLocTot(p, k[0])})</option>`).join("")}</select></label></div><label class="mdparte">Minuto (opcional)<input id="mdLocM" type="number" min="0" max="130" inputmode="numeric" value="${q.mi === "" || q.mi == null ? "" : Number(q.mi) || 0}" placeholder="Min."></label><p class="md-loc-t">${tx}</p>${ok ? campoSvg(state.mode, dots, { flecha: 1, label: "Toca dónde fue", attr: 'data-mdloc="1"', cls: "lv-campo md-campo" }) : ""}<div class="hbtns"><button type="button" class="secondary small" data-mdloc="undo" ${n ? "" : "disabled"}>↶ Quitar la última</button><button type="button" class="secondary small" data-mdloc="clear" ${n ? "" : "disabled"}>Borrar las ${n || ""} de ${esc(nom)}</button></div><p class="hint">En el campo, más fuerte la acción elegida y más suaves las demás de este jugador. Siempre atacando hacia la derecha.</p></div>`;
  }
  document.addEventListener("click", (ev) => {
    let d = state.draft;
    if (!d || state.live || !ev.target.closest) return;
    let svg = ev.target.closest("svg[data-mdloc]"),
      b = ev.target.closest("button[data-mdloc]"),
      pr = ev.target.closest("[data-mdloc-pro]");
    if (pr) return showInfo("pro");
    if (!svg && !b) return;
    if (viendo) return note(SOLO_VER);
    let q = state.mdLoc || {},
      p = d.players.find((z) => z.id === q.pid);
    if (!p) return;
    if (b) {
      let L = Array.isArray(p.loc) ? p.loc.slice() : [];
      if (b.dataset.mdloc === "undo") {
        let i = L.map((z) => z[0]).lastIndexOf(q.k);
        if (i >= 0) L.splice(i, 1);
      } else if (!confirm(`¿Borrar las marcas de ${locNom(q.k).toLowerCase()} de ${name(p.id)}?`)) return;
      else L = L.filter((z) => z[0] !== q.k);
      if (L.length) p.loc = L;
      else delete p.loc;
      return render();
    }
    let mid = mdLocMid(d);
    if (!locPuede(mid, false)) return showInfo("pro");
    let W = Number(svg.dataset.w),
      H = Number(svg.dataset.h),
      pt = svg.createSVGPoint(),
      ctm = svg.getScreenCTM();
    if (!ctm) return;
    pt.x = ev.clientX;
    pt.y = ev.clientY;
    let c = pt.matrixTransform(ctm.inverse());
    if (c.x < -W * 0.05 || c.x > W * 1.05 || c.y < -H * 0.08 || c.y > H * 1.08) return;
    let n = locDe(p).filter((z) => z[0] === q.k).length,
      tot = mdLocTot(p, q.k);
    if (n >= tot) {
      if (q.k === "gol") return note("Ya están marcados todos sus goles. Si marcó más, sube sus goles en la lista de convocados.");
      if (tot >= 999) return;
      stSet(p, q.k, 1);
    }
    let mi = q.mi === "" || q.mi == null ? (p.stm && Array.isArray(p.stm[q.k]) && p.stm[q.k][n]) || 0 : Number(q.mi) || 0;
    locPuede(mid, true);
    if (!locAdd(p, q.k, (c.x / W) * 100, (c.y / H) * 100, mi)) return note("Demasiadas marcas para este jugador.");
    render();
  });
  document.addEventListener("change", (ev) => {
    if (!state.draft || !state.mdLoc) return;
    let id = ev.target.id;
    if (id === "mdLocP" || id === "mdLocK") {
      state.mdLoc[id === "mdLocP" ? "pid" : "k"] = ev.target.value;
      render();
    }
    if (id === "mdLocM") {
      let v = parseInt(ev.target.value);
      state.mdLoc.mi = v >= 0 && v <= 130 ? v : "";
    }
  });
  /* Duración del partido para calcular minutos: la del Directo si lo hay, si no la normal. */
  const mdParte = (d, id) => {
    let x = id && liveRows[id],
      m = id && state.matches.find((z) => z.id === id);
    return (
      Number(d.alineacion.parte) ||
      (x && Number(x.parte_min)) ||
      parteDe(state.mode, m ? teamOf(m) : curTeam())
    );
  };
  const mdTotal = (id) => mdParte(state.draft, id) * 2;
  document.addEventListener("click", (e) => {
    let d = state.draft;
    if (!d || state.live || !e.target.closest) return;
    let a = e.target.closest("[data-mdadd]"),
      r = e.target.closest("[data-mddel]"),
      c = e.target.closest("[data-mdcalc]");
    if (!a && !r && !c) return;
    if (viendo) return note(SOLO_VER);
    let al = d.alineacion;
    if (a) {
      let k = a.dataset.mdadd;
      al[k] = mdList(al, k);
      if (al[k].length >= 40) return note("Demasiados en este partido.");
      al[k].push(
        k === "cambios" || k === "cambiosR"
          ? { id: rid(), m: "", sale: "", entra: "" }
          : k === "tarjetasR"
            ? { id: rid(), m: "", d: "", n: "", c: "a" }
            : { id: rid(), m: "", pid: "", c: "a" },
      );
    }
    if (r) {
      let k = r.dataset.mddel;
      al[k] = mdList(al, k);
      al[k].splice(Number(r.dataset.i), 1);
    }
    if (c) {
      let mins = calcMin(d.players, mdList(al, "cambios").filter((z) => z.sale || z.entra), mdList(al, "tarjetas"), mdTotal(state.editing));
      d.players.forEach((p) => (p.minutes = Math.round(mins[p.id] || 0)));
      note("Minutos calculados con los titulares, los cambios y las expulsiones. Puedes retocarlos.", true);
    }
    render();
  });
  /* Color de un jugador en la alineación: el suyo o el del equipo (el portero no
     coge el del equipo). Vacío = el normal: verde, o amarillo el portero. */
  function slotCol(al, pid, gk) {
    let c = (al.colors || {})[pid] || (pid !== gk ? al.color : "");
    return isHex(c) ? c : "";
  }
  function place(i, pid) {
    const d = state.draft,
      sl = d.alineacion.slots,
      prev = sl[i],
      from = Object.keys(sl).find((k) => sl[k] === pid);
    if (prev === pid) return true;
    let x = d.players.find((p) => p.id === pid);
    if (
      !x &&
      MODES[state.mode].cap &&
      d.players.length >= MODES[state.mode].cap
    ) {
      note(
        `Máximo ${MODES[state.mode].cap} convocados en ${MN().toLowerCase()}.`,
      );
      return false;
    }
    if (from === undefined) {
      let st = d.players.filter((p) => p.starter && p.id !== prev).length;
      if (!(x && x.starter) && st >= modeCount()) {
        note(
          `Ya hay ${modeCount()} titulares en el campo. Quita a alguien primero.`,
        );
        return false;
      }
    }
    if (!x) {
      x = { id: pid, nombre: name(pid), minutes: 0, goals: 0, starter: false };
      d.players.push(x);
    }
    if (from === undefined) {
      if (prev) {
        let pp = d.players.find((p) => p.id === prev);
        if (pp) pp.starter = false;
      }
      x.starter = true;
      sl[i] = pid;
    } else {
      if (prev) sl[from] = prev;
      else delete sl[from];
      sl[i] = pid;
    }
    note("");
    return true;
  }
  function unplace(i) {
    let d = state.draft,
      pid = d.alineacion.slots[i];
    delete d.alineacion.slots[i];
    let p = d.players.find((x) => x.id === pid);
    if (p) p.starter = false;
  }
  function clearField() {
    let d = state.draft;
    d.alineacion.slots = {};
    d.players.forEach((p) => (p.starter = false));
    state.selectedSlot = null;
    state.selectedChip = null;
    note("Campo limpio. Puedes empezar de nuevo.", true);
  }
  function slotAt(x, y) {
    let el = document.elementFromPoint(x, y);
    let s = el && el.closest(".slot");
    return s ? s.querySelector("button[data-slot]") : null;
  }
  document.addEventListener("pointerdown", (e) => {
    if (!state.draft || (e.pointerType === "mouse" && e.button !== 0)) return;
    let chip = e.target.closest("[data-chip]"),
      sb = e.target.closest("button[data-slot]"),
      pid,
      fromSlot = null;
    if (chip) pid = chip.dataset.chip;
    else if (sb) {
      let s = state.draft.alineacion.slots[sb.dataset.slot];
      if (!s) return;
      pid = s;
      fromSlot = sb.dataset.slot;
    } else return;
    const sx = e.clientX,
      sy = e.clientY;
    let moving = false,
      ghost = null,
      over = null;
    const move = (ev) => {
      if (!moving) {
        if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 8) return;
        moving = true;
        ghost = document.createElement("div");
        ghost.className = "ghost";
        ghost.textContent = name(pid);
        document.body.appendChild(ghost);
      }
      ghost.style.left = ev.clientX + "px";
      ghost.style.top = ev.clientY + "px";
      let t = slotAt(ev.clientX, ev.clientY);
      if (t !== over) {
        if (over) over.classList.remove("over");
        if (t) t.classList.add("over");
        over = t;
      }
    };
    const end = (ev) => {
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", end);
      document.removeEventListener("pointercancel", end);
      if (!moving) return;
      ghost.remove();
      if (over) over.classList.remove("over");
      state.justDragged = true;
      setTimeout(() => {
        state.justDragged = false;
      }, 60);
      if (ev.type === "pointerup") {
        let t = slotAt(ev.clientX, ev.clientY);
        if (t) place(Number(t.dataset.slot), pid);
        else if (fromSlot !== null) unplace(fromSlot);
      }
      state.selectedSlot = null;
      state.selectedChip = null;
      render();
    };
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", end);
    document.addEventListener("pointercancel", end);
  });
  /* Colores de las fichas: muestras rápidas y dos barras (tono y claro/oscuro)
     para elegir cualquier color. Se guardan como #rrggbb. */
  const PCOLS = ["#2be36a", "#ffd60a", "#ff8a1f", "#ff4d5e", "#ec4899", "#a855f7", "#38bdf8", "#1d4ed8", "#ffffff", "#9ca3af", "#111827"];
  const isHex = (c) => typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c);
  function hslHex(h, s, l) {
    s /= 100;
    l /= 100;
    let k = (n) => (n + h / 30) % 12,
      a = s * Math.min(l, 1 - l),
      f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
    return (
      "#" +
      [f(0), f(8), f(4)]
        .map((x) => Math.round(x * 255).toString(16).padStart(2, "0"))
        .join("")
    );
  }
  function hexHsl(c) {
    let [r, g, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255),
      mx = Math.max(r, g, b),
      mn = Math.min(r, g, b),
      l = (mx + mn) / 2,
      d = mx - mn,
      h = 0;
    if (d)
      h =
        mx === r
          ? ((g - b) / d + 6) % 6
          : mx === g
            ? (b - r) / d + 2
            : (r - g) / d + 4;
    return [Math.round(h * 60) % 360, Math.round(l * 100)];
  }
  /* Texto oscuro sobre colores claros y blanco sobre los oscuros. */
  function inkOn(c) {
    let [r, g, b] = [1, 3, 5].map((i) => {
      let v = parseInt(c.slice(i, i + 2), 16) / 255;
      return v <= 0.04 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.36 ? "#03140a" : "#ffffff";
  }
  function colorPicker(ctx, cur, extra) {
    let [h, l] = hexHsl(cur);
    if (l < 15 || l > 90) l = 50;
    return `<div class="cpk" data-for="${ctx}" style="--cpk:${cur}"><div class="cpk-sw">${PCOLS.map((c) => `<button type="button" class="sw" data-pc="${c}" style="--c:${c}" aria-label="Color ${c}" aria-pressed="${c === cur.toLowerCase()}"><i></i></button>`).join("")}</div><label class="cpk-r"><span>Color</span><input type="range" class="cpk-h" data-pch="h" min="0" max="359" step="1" value="${h}" aria-label="Barra de color"></label><label class="cpk-r"><span>Claro</span><input type="range" class="cpk-l" data-pch="l" min="15" max="90" step="1" value="${l}" style="--h:${h}" aria-label="Más claro o más oscuro"></label><div class="cpk-b">${extra}</div></div>`;
  }
  function rr(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }
  function clipTxt(g, t, max) {
    if (g.measureText(t).width <= max) return t;
    while (t.length > 1 && g.measureText(t + "…").width > max)
      t = t.slice(0, -1);
    return t + "…";
  }
  function clipName(g, t, max) {
    if (g.measureText(t).width <= max) return t;
    let f = t.split(" ")[0];
    return clipTxt(g, f, max);
  }
  function fmtDate(s) {
    let p = String(s || "").split("-");
    return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : s || "";
  }
  async function drawLineup(o) {
    const W = 1080,
      H = 1520,
      cv = document.createElement("canvas");
    cv.width = W;
    cv.height = H;
    const g = cv.getContext("2d"),
      ff =
        '"Barlow Condensed","Arial Narrow",Impact,system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif',
      INK = "#f1f7ea",
      LIME = "#2be36a",
      MUT = "#a3bdad";
    const al = o.alineacion || {},
      fm = formations[o.modalidad][al.formation]
        ? al.formation
        : Object.keys(formations[o.modalidad])[0],
      pos = formations[o.modalidad][fm],
      slots = al.slots || {};
    const nm = (id) =>
      (
        state.players.find((p) => p.id === id) ||
        o.players.find((p) => p.id === id) ||
        {}
      ).nombre || "Jugador";
    const pc = (id) => slotCol(al, id, gkId) || (id === gkId ? GK : LIME);
    const dn = (id) =>
      dorsal(
        state.players.find((p) => p.id === id) ||
          o.players.find((p) => p.id === id),
      );
    const cssImg = (v) =>
      new Promise((res) => {
        let u = getComputedStyle(document.documentElement)
          .getPropertyValue(v)
          .trim()
          .replace(/^url\(["']?/, "")
          .replace(/["']?\)$/, "");
        if (!u) return res(null);
        let im = new Image();
        im.onload = () => res(im);
        im.onerror = () => res(null);
        im.src = u;
      });
    const logo = await cssImg("--logo"),
      wm = await cssImg("--wm");
    const imgs = {};
    await Promise.all(
      Object.values(slots).map((id) => {
        let f = (state.players.find((p) => p.id === id) || {}).foto;
        if (!f || !f.startsWith("data:image/")) return;
        return new Promise((res) => {
          let im = new Image();
          im.onload = () => {
            imgs[id] = im;
            res();
          };
          im.onerror = res;
          im.src = f;
        });
      }),
    );
    g.fillStyle = "#050f0a";
    g.fillRect(0, 0, W, H);
    let gr = g.createRadialGradient(W * 0.9, 0, 0, W * 0.9, 0, 1000);
    gr.addColorStop(0, "#173b2a");
    gr.addColorStop(1, "#050f0a");
    g.fillStyle = gr;
    g.fillRect(0, 0, W, H);
    g.save();
    g.strokeStyle = "rgba(43,227,106,.07)";
    g.lineWidth = 4;
    g.beginPath();
    g.arc(W, H * 0.62, 330, 0, Math.PI * 2);
    g.stroke();
    g.restore();
    if (logo) {
      g.drawImage(logo, 90, 34, 90, 90);
    }
    g.textBaseline = "alphabetic";
    g.textAlign = "left";
    g.fillStyle = INK;
    g.font = `800 50px ${ff}`;
    g.fillText("MI FÚTBOL", 200, 96);
    let mw = g.measureText("MI FÚTBOL ").width;
    g.fillStyle = LIME;
    g.fillText("JV32", 200 + mw, 96);
    g.fillStyle = INK;
    g.font = `800 104px ${ff}`;
    let t1 = o.pizarra ? "PIZARRA  " : `${MN(o.modalidad).toUpperCase()}  `;
    g.fillText(t1, 90, 215);
    let w1 = g.measureText(t1).width;
    g.fillStyle = LIME;
    g.fillText(
      o.pizarra ? `${MN(o.modalidad).toUpperCase()}` : fm,
      90 + w1,
      215,
    );
    g.fillStyle = MUT;
    g.font = `600 38px ${ff}`;
    g.fillText(
      clipTxt(
        g,
        `${o.rival ? "vs " + o.rival : ""}${o.fecha ? (o.rival ? "  ·  " : "") + fmtDate(o.fecha) : ""}${jorTxt(al) ? "  ·  " + jorTxt(al) : ""}`,
        W - 180,
      ),
      90,
      268,
    );
    let r = al.resultado;
    if (r) {
      let c =
          r.gf > r.gc
            ? ["rgba(74,222,128,.16)", "#4ade80", "Victoria"]
            : r.gf < r.gc
              ? ["rgba(251,113,133,.16)", "#fb7185", "Derrota"]
              : ["rgba(251,191,36,.16)", "#fbbf24", "Empate"],
        t = `${c[2]} ${r.gf}-${r.gc}`;
      g.font = `800 46px ${ff}`;
      let w = g.measureText(t).width + 48;
      rr(g, W - 90 - w, 52, w, 68, 18);
      g.fillStyle = c[0];
      g.fill();
      g.strokeStyle = c[1];
      g.lineWidth = 3;
      g.stroke();
      g.fillStyle = c[1];
      g.textAlign = "center";
      g.fillText(t, W - 90 - w / 2, 102);
      g.textAlign = "left";
    }
    const fx = 90,
      fy = 300,
      fw = 900,
      fh = 1085;
    g.save();
    rr(g, fx, fy, fw, fh, 36);
    g.clip();
    const fsal = o.modalidad === "fs";
    g.fillStyle = o.limpia ? (fsal ? "#1a5f8a" : "#17603a") : fsal ? "#0f3b57" : "#0e3a24";
    g.fillRect(fx, fy, fw, fh);
    if (o.limpia) {
    } else if (fsal) {
      g.fillStyle = "#12476a";
      for (let i = 0; i < 14; i++)
        if (i % 2) g.fillRect(fx + (i * fw) / 14, fy, fw / 14, fh);
    } else {
      for (let i = 0; i < 10; i++) {
        if (i % 2) {
          g.fillStyle = "#104228";
          g.fillRect(fx, fy + (i * fh) / 10, fw, fh / 10);
        }
      }
    }
    let vg = g.createRadialGradient(
      fx + fw / 2,
      fy + fh / 2,
      200,
      fx + fw / 2,
      fy + fh / 2,
      820,
    );
    vg.addColorStop(0, "rgba(0,0,0,0)");
    vg.addColorStop(1, "rgba(0,0,0,.35)");
    g.fillStyle = vg;
    if (!o.limpia) g.fillRect(fx, fy, fw, fh);
    if (wm && !o.limpia) {
      g.save();
      g.globalAlpha = 0.3;
      g.drawImage(wm, fx + fw / 2 - 210, fy + fh / 2 - 210, 420, 420);
      g.restore();
    }
    g.strokeStyle = "rgba(232,245,216,.78)";
    g.lineWidth = 5;
    g.strokeRect(fx + 45, fy + 45, fw - 90, fh - 90);
    g.beginPath();
    g.moveTo(fx + 45, fy + fh / 2);
    g.lineTo(fx + fw - 45, fy + fh / 2);
    g.stroke();
    g.beginPath();
    g.arc(fx + fw / 2, fy + fh / 2, 115, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = "rgba(232,245,216,.8)";
    g.beginPath();
    g.arc(fx + fw / 2, fy + fh / 2, 8, 0, Math.PI * 2);
    g.fill();
    if (fsal) {
      let iw = fw - 90,
        ih = fh - 90,
        aw = iw * 0.76,
        ah = ih * 0.15,
        ax = fx + fw / 2 - aw / 2;
      g.beginPath();
      g.ellipse(fx + fw / 2, fy + 45, aw / 2, ah, 0, 0, Math.PI);
      g.stroke();
      g.beginPath();
      g.ellipse(fx + fw / 2, fy + fh - 45, aw / 2, ah, 0, Math.PI, Math.PI * 2);
      g.stroke();
      g.fillStyle = "rgba(232,245,216,.8)";
      [
        [fy + 45 + ih * 0.15],
        [fy + 45 + ih * 0.25],
        [fy + fh - 45 - ih * 0.15],
        [fy + fh - 45 - ih * 0.25],
      ].forEach((p) => {
        g.beginPath();
        g.arc(fx + fw / 2, p[0], 6, 0, Math.PI * 2);
        g.fill();
      });
    } else {
      g.strokeRect(fx + fw / 2 - 210, fy + 45, 420, 190);
      g.strokeRect(fx + fw / 2 - 95, fy + 45, 190, 75);
      g.strokeRect(fx + fw / 2 - 210, fy + fh - 45 - 190, 420, 190);
      g.strokeRect(fx + fw / 2 - 95, fy + fh - 45 - 75, 190, 75);
    }
    g.restore();
    g.save();
    rr(g, fx, fy, fw, fh, 36);
    g.strokeStyle = "#2f5e47";
    g.lineWidth = 3;
    g.stroke();
    g.restore();
    const maxW = o.modalidad === "11" ? 156 : 182,
      R0 = 46,
      gkId = o.pizarra ? "" : gkOf(al),
      capId = o.pizarra ? "" : al.capitan,
      GK = "#fbbf24";
    pos.forEach((s, i) => {
      let px = o.pizarra
          ? fx + (fw * s[1]) / 100
          : fx + (fw * (6 + s[1] * 0.88)) / 100,
        py = o.pizarra
          ? Math.min(fy + (fh * s[2]) / 100, fy + fh - 112)
          : fy + (fh * (6 + s[2] * 0.86)) / 100,
        id = slots[i];
      if (!id) {
        if (o.pizarra) return;
        g.beginPath();
        g.arc(px, py, R0, 0, Math.PI * 2);
        g.fillStyle = "rgba(5,15,10,.45)";
        g.fill();
        g.setLineDash([9, 8]);
        g.strokeStyle = LIME;
        g.lineWidth = 4;
        g.stroke();
        g.setLineDash([]);
        g.fillStyle = LIME;
        g.font = `800 32px ${ff}`;
        g.textAlign = "center";
        g.fillText(s[0], px, py + 11);
        return;
      }
      g.beginPath();
      g.arc(px, py, R0 + 8, 0, Math.PI * 2);
      g.globalAlpha = 0.25;
      g.fillStyle = pc(id);
      g.fill();
      g.globalAlpha = 1;
      g.beginPath();
      g.arc(px, py, R0, 0, Math.PI * 2);
      g.fillStyle = pc(id);
      g.fill();
      if (imgs[id]) {
        g.save();
        g.beginPath();
        g.arc(px, py, R0 - 3, 0, Math.PI * 2);
        g.clip();
        let im = imgs[id],
          sc = Math.max((R0 * 2 - 6) / im.width, (R0 * 2 - 6) / im.height),
          w = im.width * sc,
          h = im.height * sc;
        g.drawImage(im, px - w / 2, py - h / 2, w, h);
        g.restore();
      } else {
        g.fillStyle = inkOn(pc(id));
        g.font = `800 58px ${ff}`;
        g.textAlign = "center";
        g.fillText(dn(id) || (nm(id)[0] || "?").toUpperCase(), px, py + 19);
      }
      g.beginPath();
      g.arc(px, py, R0, 0, Math.PI * 2);
      g.strokeStyle = "#d6ffe4";
      g.lineWidth = 5;
      g.stroke();
      if (imgs[id] && dn(id)) {
        let bx = px + R0 * 0.72,
          by = py - R0 * 0.72;
        g.beginPath();
        g.arc(bx, by, 24, 0, Math.PI * 2);
        g.fillStyle = pc(id);
        g.fill();
        g.lineWidth = 4;
        g.strokeStyle = "#03140a";
        g.stroke();
        g.fillStyle = inkOn(pc(id));
        g.font = `800 30px ${ff}`;
        g.textAlign = "center";
        g.fillText(dn(id), bx, by + 10);
      }
      if (id === capId) {
        let bx = px - R0 * 0.72,
          by = py - R0 * 0.72;
        g.beginPath();
        g.arc(bx, by, 24, 0, Math.PI * 2);
        g.fillStyle = "#ffffff";
        g.fill();
        g.lineWidth = 4;
        g.strokeStyle = "#03140a";
        g.stroke();
        g.fillStyle = "#03140a";
        g.font = `800 30px ${ff}`;
        g.textAlign = "center";
        g.fillText("C", bx, by + 10);
      }
      g.font = `700 34px ${ff}`;
      let t = clipName(g, nm(id), maxW),
        w = g.measureText(t).width + 28;
      g.fillStyle = "rgba(5,15,10,.9)";
      rr(g, px - w / 2, py + R0 + 10, w, 44, 14);
      g.fill();
      g.fillStyle = INK;
      g.textAlign = "center";
      g.fillText(t, px, py + R0 + 10 + 33);
    });
    if (o.paint) {
      g.save();
      rr(g, fx, fy, fw, fh, 36);
      g.clip();
      o.paint(g, fx, fy, fw, fh);
      g.restore();
    }
    let sup = (o.players || []).filter((p) => !p.starter).map((p) => nm(p.id));
    if (sup.length) {
      g.textAlign = "left";
      g.font = `800 32px ${ff}`;
      g.fillStyle = LIME;
      g.fillText("SUPLENTES", 90, 1440);
      g.font = `600 34px ${ff}`;
      g.fillStyle = INK;
      let line = "",
        y = 1482;
      sup.forEach((n) => {
        let tt = line ? line + "  ·  " + n : n;
        if (g.measureText(tt).width > W - 180 && line) {
          g.fillText(line, 90, y);
          y += 40;
          line = n;
        } else line = tt;
      });
      if (line) g.fillText(clipTxt(g, line, W - 180), 90, y);
    }
    return cv;
  }
  async function imgExport(which) {
    let o;
    if (which === "draft") {
      let d = state.draft,
        gfv = ($("gf") || { value: "" }).value.trim(),
        gcv = ($("gc") || { value: "" }).value.trim(),
        al = JSON.parse(JSON.stringify(d.alineacion));
      if (gfv || gcv)
        al.resultado = { gf: parseInt(gfv) || 0, gc: parseInt(gcv) || 0 };
      else delete al.resultado;
      o = {
        modalidad: state.mode,
        fecha: ($("date") || {}).value || d.fecha,
        rival: (($("rival") || {}).value || d.rival || "").trim(),
        players: d.players,
        alineacion: al,
      };
    } else {
      let m = state.matches.find((x) => x.id === which);
      if (!m) return;
      o = {
        modalidad: m.modalidad,
        fecha: m.fecha,
        rival: m.rival,
        players: entries(m),
        alineacion: m.alineacion || {},
      };
    }
    if (!Object.keys(o.alineacion.slots || {}).length) {
      note(
        which === "draft"
          ? "Coloca primero a los titulares en el campo y luego descarga la imagen."
          : "Este partido no tiene posiciones. Edítalo, colócalos en el campo y vuelve a descargar.",
      );
      return;
    }
    note("Preparando imagen…", true);
    try {
      await Promise.all([
        document.fonts.load('800 40px "Barlow Condensed"'),
        document.fonts.load('700 30px "Barlow Condensed"'),
        document.fonts.load('600 30px "Barlow Condensed"'),
      ]);
    } catch (e) {}
    let cv = await drawLineup(o),
      blob = await new Promise((r) => cv.toBlob(r, "image/png")),
      slug = (s) =>
        String(s || "")
          .normalize("NFD")
          .replace(/[̀-ͯ]/g, "")
          .replace(/[^a-z0-9]+/gi, "-")
          .replace(/^-|-$/g, "")
          .toLowerCase(),
      fname = `alineacion-${MFN(o.modalidad)}-${slug(o.rival) || "partido"}-${o.fecha || ""}.png`;
    note("");
    let file = new File([blob], fname, { type: "image/png" });
    if (
      navigator.canShare &&
      navigator.canShare({ files: [file] }) &&
      window.matchMedia("(pointer:coarse)").matches
    ) {
      try {
        await navigator.share({ files: [file], title: "Alineación" });
        return;
      } catch (e) {
        if (e && e.name === "AbortError") return;
      }
    }
    let a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = fname;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    note("Imagen descargada.", true);
  }
  function resetDraft(m) {
    state.draft = {
      fecha: m?.fecha || new Date().toISOString().slice(0, 10),
      rival: m?.rival || "",
      gf: m?.alineacion?.resultado ? String(m.alineacion.resultado.gf) : "",
      gc: m?.alineacion?.resultado ? String(m.alineacion.resultado.gc) : "",
      players: m ? entries(m).map((x) => ({ ...x })) : [],
      alineacion:
        m?.alineacion && typeof m.alineacion === "object"
          ? JSON.parse(JSON.stringify(m.alineacion))
          : blankAlign(),
    };
    if (!m) {
      let js = jorSiguiente();
      if (js) state.draft.alineacion.jornada = js;
    }
    state.selectedSlot = null;
    state.mdLoc = null;
    let al = state.draft.alineacion;
    if (!formations[state.mode][al.formation])
      al.formation = Object.keys(formations[state.mode])[0];
    if (!al.slots || typeof al.slots !== "object") al.slots = {};
    render();
  }
  async function savePlayer(e) {
    e.preventDefault();
    let form = e.target,
      name = form.nombre.value.trim(),
      file = form.foto.files[0],
      original = state.players.find((p) => p.id === state.playerId),
      foto = original?.foto || "";
    if (file) foto = await resize(file);
    let dv = String(form.dorsal.value || "").trim(),
      dn = parseInt(dv);
    if (dv && !(dn >= 0 && dn <= 99)) throw Error("El dorsal tiene que ser un número del 0 al 99.");
    let payload = { modalidad: state.mode, nombre: name, foto, dorsal: dv ? dn : null },
      fp = original ? original.modalidad : state.mode,
      fv = (k, L) => (form[k] && L.some((x) => x[0] === form[k].value) ? form[k].value : null),
      ficha = { posicion: fv("posicion", posL(fp)), posicion2: fv("posicion2", posL(fp)), pie: fv("pie", PIE) };
    if (ficha.posicion2 === ficha.posicion) ficha.posicion2 = null;
    /* Solo se manda la ficha si tiene algo o ya tenía algo (así no falla sin supabase-ficha.sql) */
    if (Object.values(ficha).some((v) => v) || (original && (original.posicion || original.posicion2 || original.pie))) Object.assign(payload, ficha);
    /* Fecha de nacimiento (v11.79): solo se manda si hay o había (así no falla sin supabase-importar.sql) */
    let fn = form.nacimiento ? String(form.nacimiento.value || "").trim() : "";
    if (fn && !/^\d{4}-\d{2}-\d{2}$/.test(fn)) fn = "";
    if (fn || (original && original.fecha_nacimiento)) payload.fecha_nacimiento = fn || null;
    if (!original && curTeam()) payload.equipo_id = curTeam();
    if (!original && full("p")) {
      $("modal").classList.add("hidden");
      showInfo("pro");
      return;
    }
    if (!original) {
      payload.id = crypto.randomUUID();
      payload.owner_id = (await db.auth.getUser()).data.user.id;
    }
    const send = () =>
      original
        ? db
            .from("futbol_personal_jugadores")
            .update(payload)
            .eq("id", original.id)
        : db.from("futbol_personal_jugadores").insert(payload);
    let { error } = await send(),
      sinDorsal = false,
      sinFicha = false;
    if (error && /fecha_nacimiento/i.test(error.message || "")) {
      delete payload.fecha_nacimiento;
      sinFicha = !!fn;
      ({ error } = await send());
    }
    /* Si la base de datos aún no tiene las columnas de la ficha (supabase-ficha.sql), se guarda el resto. */
    if (error && /posicion|pie\b/i.test(error.message || "")) {
      delete payload.posicion;
      delete payload.posicion2;
      delete payload.pie;
      sinFicha = true;
      ({ error } = await send());
    }
    /* Si la base de datos aún no tiene la columna del dorsal, se guarda el resto. */
    if (error && /dorsal/i.test(error.message || "")) {
      delete payload.dorsal;
      sinDorsal = !!dv;
      ({ error } = await send());
    }
    if (error) throw error;
    $("modal").classList.add("hidden");
    state.playerId = null;
    await load();
    note(
      sinDorsal
        ? "Jugador guardado, pero el dorsal aún no se puede guardar: falta activarlo en el servidor."
        : sinFicha
          ? "Jugador guardado, pero la posición, el pie o la fecha de nacimiento aún no se pueden guardar: falta activarlo en el servidor."
          : "Jugador guardado.",
      !sinDorsal && !sinFicha,
    );
  }
  async function resize(file) {
    if (!file.type.startsWith("image/"))
      throw Error("Selecciona una imagen válida.");
    if (file.size > 25 * 1024 * 1024)
      throw Error("La foto es demasiado grande. Prueba con otra.");
    let b = await createImageBitmap(file),
      canvas = document.createElement("canvas"),
      r = Math.min(1, 400 / Math.max(b.width, b.height));
    canvas.width = Math.max(1, Math.round(b.width * r));
    canvas.height = Math.max(1, Math.round(b.height * r));
    canvas.getContext("2d").drawImage(b, 0, 0, canvas.width, canvas.height);
    b.close();
    let q = 0.72,
      out = canvas.toDataURL("image/jpeg", q);
    while (out.length > 85000 && q > 0.3) {
      q -= 0.1;
      out = canvas.toDataURL("image/jpeg", q);
    }
    if (out.length > 85000)
      throw Error("La foto es demasiado grande. Prueba con otra.");
    return out;
  }
  async function saveMatch() {
    let d = state.draft;
    d.fecha = $("date").value;
    d.rival = $("rival").value.trim();
    if (!d.fecha || !d.rival) return note("Indica fecha y rival.");
    jorLee(d.alineacion);
    {
      let gfv = $("gf").value.trim(),
        gcv = $("gc").value.trim();
      if (gfv !== "" || gcv !== "")
        d.alineacion.resultado = {
          gf: Math.min(99, Math.max(0, parseInt(gfv) || 0)),
          gc: Math.min(99, Math.max(0, parseInt(gcv) || 0)),
        };
      else delete d.alineacion.resultado;
    }
    if (d.players.length < modeCount())
      return note(`Necesitas al menos ${modeCount()} convocados.`);
    if (d.players.filter((x) => x.starter).length !== modeCount())
      return note(`Selecciona exactamente ${modeCount()} titulares.`);
    {
      let al = d.alineacion,
        conv = new Set(d.players.map((x) => x.id)),
        ok = (id) => id && conv.has(id),
        byMin = (a, b) => (Number(a.m) || 0) - (Number(b.m) || 0);
      al.cambios = mdList(al, "cambios")
        .filter((z) => ok(z.sale) || ok(z.entra))
        .map((z) => ({ ...z, m: Number(z.m) || 0, sale: ok(z.sale) ? z.sale : "", entra: ok(z.entra) ? z.entra : "" }))
        .sort(byMin);
      al.tarjetas = mdList(al, "tarjetas")
        .filter((z) => ok(z.pid))
        .map((z) => ({ ...z, m: Number(z.m) || 0, c: z.c === "r" ? "r" : "a" }))
        .sort(byMin);
      al.cambiosR = mdList(al, "cambiosR")
        .filter((z) => z.sale || z.entra)
        .map((z) => ({ ...z, m: Number(z.m) || 0 }))
        .sort(byMin);
      al.tarjetasR = mdList(al, "tarjetasR")
        .filter((z) => z.d || z.n)
        .map((z) => ({ ...z, m: Number(z.m) || 0, c: z.c === "r" ? "r" : "a" }))
        .sort(byMin);
      ["cambios", "tarjetas", "cambiosR", "tarjetasR"].forEach((k) => {
        if (!al[k].length) delete al[k];
      });
      ["capitan", "portero"].forEach((k) => {
        if (al[k] && !conv.has(al[k])) delete al[k];
      });
    }
    let starters = new Set(d.players.filter((x) => x.starter).map((x) => x.id));
    d.alineacion.slots = Object.fromEntries(
      Object.entries(d.alineacion.slots || {}).filter(([, pid]) =>
        starters.has(pid),
      ),
    );
    let payload = {
      modalidad: state.mode,
      fecha: d.fecha,
      rival: d.rival,
      participaciones: JSON.stringify(
        d.players.map((x) => ({
          ...x,
          minutes: Number(x.minutes) || 0,
          goals: Math.max(0, Number(x.goals) || 0),
          nombre: name(x.id),
        })),
      ),
      alineacion: JSON.stringify(d.alineacion),
    };
    if (!state.editing && full("m")) return showInfo("pro");
    if (!state.editing) {
      payload.id = d._mid || crypto.randomUUID();
      payload.owner_id = (await db.auth.getUser()).data.user.id;
      if (curTeam()) payload.equipo_id = curTeam();
    }
    state.busy = true;
    render();
    let result = state.editing
      ? await db
          .from("futbol_personal_partidos")
          .update(payload)
          .eq("id", state.editing)
      : await db.from("futbol_personal_partidos").insert(payload);
    state.busy = false;
    if (result.error) return note(result.error.message);
    let gid = state.editing;
    state.draft = null;
    state.editing = null;
    note("Partido, formación y posiciones guardados.", true);
    await load();
    if (gid) peTrasGuardar(gid);
  }
  async function remove(table, id) {
    if (!confirm("¿Borrar este registro?")) return;
    let result = await db.from(table).delete().eq("id", id);
    if (result.error) return note(result.error.message);
    if (table === "futbol_personal_partidos" && liveRows[id])
      await db.from("directos").delete().eq("partido_id", id);
    await load();
    note("Registro borrado.", true);
  }
  function change(field, id, input) {
    let d = state.draft,
      x = d.players.find((p) => p.id === id);
    if (field === "called" || field === "starter") {
      if (input.checked && !x) {
        if (
          MODES[state.mode].cap &&
          d.players.length >= MODES[state.mode].cap
        ) {
          input.checked = false;
          return note(
            `Máximo ${MODES[state.mode].cap} convocados en ${MN().toLowerCase()}.`,
          );
        }
        x = { id, nombre: name(id), minutes: 0, goals: 0, starter: false };
        d.players.push(x);
      }
      if (field === "called" && !input.checked) {
        d.players = d.players.filter((p) => p.id !== id);
        Object.keys(d.alineacion.slots || {}).forEach((k) => {
          if (d.alineacion.slots[k] === id) delete d.alineacion.slots[k];
        });
      }
      if (field === "starter" && x) {
        if (
          input.checked &&
          d.players.filter((p) => p.starter).length >= modeCount()
        ) {
          input.checked = false;
          return note(`Solo ${modeCount()} titulares como máximo.`);
        }
        x.starter = input.checked;
        if (!input.checked)
          Object.keys(d.alineacion.slots || {}).forEach((k) => {
            if (d.alineacion.slots[k] === id) delete d.alineacion.slots[k];
          });
      }
      return render();
    }
    if (x) x[field] = input.value;
    /* Marcas de gol en el campo (v11.49): nunca más que sus goles */
    if (x && field === "goals" && Array.isArray(x.loc)) locTrim(x, "gol", Math.max(0, parseInt(input.value) || 0));
  }

  let amode = "login",
    recovering = /type=recovery/.test(location.hash),
    curUser = null,
    curEmail = "",
    plan = "gratis",
    proHasta = null,
    pruebaHasta = null,
    stripeCliente = false,
    club = null,
    perfil = null,
    delStep = false;
  const AM = {
    login: ["Entrar", "Entrando…", "Acceso"],
    signup: ["Crear mi cuenta", "Creando…", "Crear cuenta"],
    reset: ["Enviar enlace", "Enviando…", "Recuperar contraseña"],
    newpass: ["Guardar contraseña", "Guardando…", "Nueva contraseña"],
  };
  function loginNote(t, ok) {
    $("loginmsg").innerHTML = t
      ? `<div class="message${ok ? " ok" : ""}" role="${ok ? "status" : "alert"}"><span>${esc(t)}</span></div>`
      : "";
    /* v11.70: en tablet apaisada con el teclado abierto el aviso quedaba fuera de la pantalla y parecía que no pasaba nada */
    if (t)
      try {
        $("loginmsg").scrollIntoView({ block: "center", behavior: "smooth" });
      } catch (e) {}
  }
  function setAm(m) {
    amode = m;
    let f = $("auth");
    document.querySelectorAll(".seg [data-am]").forEach((b) => {
      let on =
        b.dataset.am === m || (m === "reset" && b.dataset.am === "login");
      b.classList.toggle("on", on);
      b.setAttribute("aria-selected", on);
    });
    $("kick").textContent = AM[m][2];
    f.querySelector("[data-f=mail]").classList.toggle(
      "hidden",
      m === "newpass",
    );
    f.querySelector("[data-f=pw]").classList.toggle("hidden", m === "reset");
    f.querySelector("[data-f=pw2]").classList.toggle(
      "hidden",
      m !== "signup" && m !== "newpass",
    );
    f.querySelector("[data-f=terms]").classList.toggle(
      "hidden",
      m !== "signup",
    );
    $("forgot").classList.toggle("hidden", m !== "login");
    f.password.autocomplete =
      m === "login" ? "current-password" : "new-password";
    $("goBtn").textContent = AM[m][0];
    loginNote("");
  }
  function authMsg(m) {
    if (/captcha/i.test(m || ""))
      return "No se pudo verificar que eres una persona. Recarga la página e inténtalo de nuevo.";
    if (/Failed to fetch|NetworkError|Load failed/i.test(m || ""))
      return "Sin conexión con el servidor. Revisa tu internet.";
    if (/Invalid login credentials/i.test(m))
      return "Email o contraseña incorrectos.";
    if (/not confirmed/i.test(m))
      return "Aún no has confirmado tu email. Revisa tu correo.";
    if (/already registered|already been registered/i.test(m))
      return "Ese email ya tiene cuenta. Prueba a entrar.";
    if (/rate limit|too many|security purposes/i.test(m))
      return "Demasiados intentos. Espera unos minutos y vuelve a probar.";
    if (/weak|at least|short/i.test(m))
      return "La contraseña es demasiado débil (mínimo 8 caracteres).";
    if (/different from the old/i.test(m))
      return "La nueva contraseña debe ser distinta a la anterior.";
    return m || "No se pudo completar. Inténtalo de nuevo.";
  }
  /* Testers: el servidor activa o termina la prueba gratis del plan Pro (supabase-testers.sql) */
  async function revisarPrueba() {
    try {
      let r = await db.rpc("revisar_prueba_pro");
      return (r && !r.error && r.data) || "";
    } catch (e) {
      return "";
    }
  }
  const diasQuedan = (iso) => Math.max(1, Math.ceil((Date.parse(iso) - Date.now()) / 864e5));
  /* Si la app se cerró con un directo abierto (Android la cierra a veces cuando se
     usa la cámara o pasa mucho rato en segundo plano), al volver se abre otra vez ese directo. */
  const DIR_KEY = "mf_directo_abierto";
  let dirAbierto = (() => {
      try {
        return localStorage.getItem(DIR_KEY) || "";
      } catch (e) {
        return "";
      }
    })(),
    dirGuardado = dirAbierto;
  function directoRecuerda() {
    let v = state.live || "";
    if (v === dirGuardado) return;
    dirGuardado = v;
    try {
      if (v) localStorage.setItem(DIR_KEY, v);
      else localStorage.removeItem(DIR_KEY);
    } catch (e) {}
  }
  function directoReabre() {
    let id = dirAbierto;
    dirAbierto = "";
    if (!id || state.live || state.draft || viendo) return;
    let x = liveRows[id];
    if (!liveOn(x) || !state.matches.some((m) => m.id === id)) return;
    openLive(id)
      .then(() => state.live === id && note("Has vuelto al directo del partido. Todo lo apuntado sigue aquí.", true))
      .catch(() => {});
  }
  async function enterApp() {
    $("login").classList.add("hidden");
    $("app").classList.remove("hidden");
    try {
      let prueba = await revisarPrueba();
      await loadPlan();
      await loadClub();
      if (!(await dispRevisa())) return;
      if (prueba === "activada" && pruebaHasta)
        note(`¡Gracias por probar la app! Tienes el plan Pro gratis en modo prueba durante ${diasQuedan(pruebaHasta)} días, hasta el ${fechaLarga(pruebaHasta)}.`, true);
      else if (prueba === "terminada" && plan !== "pro")
        note("Tu prueba del plan Pro ha terminado. Ahora tienes el plan gratuito.");
      await load();
      if (sesPerdida) return;
      appCargada = true;
      directoReabre();
      if (tutPending() && !state.players.length && !state.matches.length)
        tutOpen();
      else if (tutPending())
        try {
          localStorage.setItem(tutKey(), "1");
        } catch (e) {}
      novedadesRevisa().then(valoraRevisa, () => {});
      if (/[?&]pro=ok/.test(location.search)) {
        history.replaceState(null, "", location.pathname);
        payPending = true;
        refreshPlan();
      } else if (/[?&]club=ok/.test(location.search)) {
        history.replaceState(null, "", location.pathname);
        clubPending = true;
        refreshClub();
      } else if (clubInvita) {
        /* Enlace de invitación ?club=<código> que comparte el encargado */
        history.replaceState(null, "", location.pathname);
        if (!club) {
          showInfo("club");
          let i = $("clubCod");
          if (i) i.value = clubInvita;
        }
      }
    } catch (e) {
      note(e.message);
    }
  }
  /* Captcha opcional (Cloudflare Turnstile): solo se activa si config.js tiene turnstileSiteKey */
  let capToken = "",
    capId = null;
  function capOpt() {
    let t = capToken;
    capToken = "";
    if (capId !== null && window.turnstile)
      try {
        window.turnstile.reset(capId);
      } catch (e) {}
    return t ? { captchaToken: t } : {};
  }
  function initCaptcha() {
    if (!c.turnstileSiteKey) return;
    let box = $("captcha");
    if (!box) return;
    box.classList.remove("hidden");
    let s = document.createElement("script");
    s.src =
      "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    s.async = true;
    s.onload = () => {
      capId = window.turnstile.render(box, {
        sitekey: c.turnstileSiteKey,
        theme: "dark",
        callback: (t) => {
          capToken = t;
        },
        "expired-callback": () => {
          capToken = "";
        },
      });
    };
    document.head.appendChild(s);
  }
  initCaptcha();
  async function loadPlan() {
    try {
      let r = await db.from("perfiles").select("*");
      let f = (r.data && r.data[0]) || {};
      plan = f.plan || "gratis";
      proHasta = f.pro_hasta || null;
      pruebaHasta = f.prueba_hasta || null;
      stripeCliente = !!f.stripe_customer;
      /* Nombre y foto del entrenador (supabase-escudo.sql): sin esas columnas, no se ofrece */
      perfil = "foto" in f ? { nombre: f.nombre || "", foto: f.foto || "" } : null;
    } catch (e) {}
    pintarCuenta();
  }
  /* Plan Club (supabase-clubes.sql): el club paga y sus entrenadores tienen el Pro.
     Cada entrenador solo ve el nombre de su club; el encargado ve además el código y los emails. */
  async function loadClub() {
    try {
      let r = await db.rpc("mi_club");
      club = (r && !r.error && r.data) || null;
    } catch (e) {
      club = null;
    }
    pintarEscudo();
    finProAviso();
  }
  /* Escudo del club junto al logo, para todos los entrenadores del club */
  function pintarEscudo() {
    let im = $("clubEsc");
    if (!im) return;
    let e = club && club.escudo;
    im.classList.toggle("hidden", !e);
    im.parentNode.classList.toggle("con-esc", !!e);
    if (e) {
      im.src = e;
      im.alt = "Escudo de " + club.nombre;
    } else im.removeAttribute("src");
  }
  /* Imagen pequeña para el escudo o la foto: PNG si cabe (el escudo conserva el fondo
     transparente) y si no, JPEG sobre blanco. */
  async function imagenPeque(file, lado, limite, png) {
    if (!file.type.startsWith("image/"))
      throw Error("Selecciona una imagen válida.");
    if (file.size > 25 * 1024 * 1024)
      throw Error("La imagen es demasiado grande. Prueba con otra.");
    let b = await createImageBitmap(file);
    try {
      for (let l = lado; l >= 96; l = Math.round(l * 0.75)) {
        let cv = document.createElement("canvas"),
          r = Math.min(1, l / Math.max(b.width, b.height));
        cv.width = Math.max(1, Math.round(b.width * r));
        cv.height = Math.max(1, Math.round(b.height * r));
        let g = cv.getContext("2d");
        if (png) {
          g.drawImage(b, 0, 0, cv.width, cv.height);
          let out = cv.toDataURL("image/png");
          if (out.length <= limite) return out;
        }
        g.fillStyle = "#fff";
        g.fillRect(0, 0, cv.width, cv.height);
        g.drawImage(b, 0, 0, cv.width, cv.height);
        for (let q = 0.8; q > 0.3; q -= 0.15) {
          let out = cv.toDataURL("image/jpeg", q);
          if (out.length <= limite) return out;
        }
      }
    } finally {
      b.close();
    }
    throw Error("La imagen es demasiado grande. Prueba con otra.");
  }
  const CLUB_ERR = {
    YA_EN_CLUB: "Ya estás en un club. Para cambiar de club, sal antes del tuyo.",
    CODIGO_NO_VALIDO: "Ese código no es de ningún club. Revisa que esté bien escrito.",
    CLUB_LLENO: "Ese club ya tiene todas sus plazas ocupadas. Avisa al encargado del club.",
    CLUB_SIN_PAGAR: "Tu club todavía no ha pagado su pack. Cuando el encargado lo pague, vuelve a escribir el código y tendrás el plan Pro.",
    ADMIN_NO_PUEDE_SALIR: "Eres el encargado del club: no puedes salir de él. Si ya no lo usáis, cancela la suscripción y borra el club.",
    CLUB_PAGADO: "El club tiene una suscripción en marcha. Cancélala antes en «Gestionar la suscripción del club».",
    CLUB_NOMBRE: "Escribe el nombre del club (entre 2 y 60 letras).",
    NO_ERES_ENCARGADO: "Solo el encargado del club puede hacer eso.",
    NO_ERES_SUPERVISOR: "Solo el supervisor de un club pagado puede ver los datos de los entrenadores.",
    NO_COMPARTE: "Ese entrenador aún no ha aceptado compartir sus datos con el supervisor.",
    NO_EN_CLUB: "Esa persona ya no está en el club.",
    IMAGEN_NO_VALIDA: "Esa imagen no vale. Prueba con otra (JPG o PNG).",
    NOMBRE_LARGO: "El nombre es demasiado largo (máximo 40 letras).",
  };
  const clubMsg = (e) => {
    let m = (e && e.message) || "";
    let k = Object.keys(CLUB_ERR).find((x) => m.includes(x));
    return k ? CLUB_ERR[k] : authMsg(m);
  };
  async function clubRpc(n, args, antiguo) {
    let r = await db.rpc(n, args);
    /* Servidor aún sin supabase-supervisor.sql: unirse_club solo acepta el código */
    if (antiguo && r && r.error && /PGRST202|could not find the function|schema cache/i.test((r.error.code || "") + " " + (r.error.message || "")))
      r = await db.rpc(n, { codigo: args.codigo });
    if (r && r.error) {
      note(clubMsg(r.error));
      return null;
    }
    await loadClub();
    await loadPlan();
    render();
    showInfo("club");
    return r || {};
  }
  /* Al volver de pagar el club en Stripe, se espera a que el webhook lo active */
  let clubPending = false;
  const clubInvita = ((new URLSearchParams(location.search).get("club") || "").match(/^[A-Za-z0-9]{6,14}$/) || [""])[0].replace(/^ok$/i, "");
  async function refreshClub() {
    clubPending = false;
    for (let i = 0; i < 6; i++) {
      await loadClub();
      if (club && club.activo) {
        await loadPlan();
        render();
        showInfo("club");
        note("¡Plan Club activado! Ya podéis usar el Pro todos los entrenadores del club.", true);
        return;
      }
      await new Promise((r) => setTimeout(r, 2500));
    }
  }
  /* Tras pagar en Stripe, el plan se activa en unos segundos: se vuelve a mirar al regresar a la app */
  let payPending = false;
  async function refreshPlan() {
    if (!curUser || plan === "pro") return;
    for (let i = 0; i < 6 && plan !== "pro"; i++) {
      await loadPlan();
      if (plan === "pro") {
        payPending = false;
        $("info").classList.add("hidden");
        render();
        note("¡Plan Pro activado! Ya no tienes límites.", true);
        return;
      }
      await new Promise((r) => setTimeout(r, 2500));
    }
  }
  /* Al volver del portal de Stripe (p. ej. tras cancelar) se vuelve a mirar el plan y se refresca Mi cuenta */
  let portalPending = false;
  async function refreshPortal() {
    portalPending = false;
    for (let i = 0; i < 3; i++) {
      let antes = plan + proHasta;
      await loadPlan();
      if (plan + proHasta !== antes) {
        render();
        if (!$("info").classList.contains("hidden") && $("infoTitle").textContent === "Mi cuenta") showInfo("account");
        return;
      }
      await new Promise((r) => setTimeout(r, 2500));
    }
  }
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    if (clubPending) refreshClub();
    else if (payPending) refreshPlan();
    else if (portalPending) refreshPortal();
  });
  const enPrueba = () => plan === "pro" && !!pruebaHasta && !stripeCliente;
  const fechaLarga = (iso) =>
    new Date(iso).toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" });
  function useUser(u) {
    curUser = u.id;
    curEmail = u.email || "";
    try {
      let st = localStorage.getItem("mf_pizarra_uid");
      if (!st) localStorage.setItem("mf_pizarra_uid", u.id);
      else if (st !== u.id) {
        localStorage.removeItem("mf_pizarra_v1");
        Object.keys(MODES).forEach((k) => {
          if (boardState[k]) {
            boardState[k] = blankBoard();
          }
        });
        localStorage.setItem("mf_pizarra_uid", u.id);
      }
    } catch (e) {}
  }
  const full = (k) =>
    plan !== "pro" &&
    (k === "p"
      ? roster().length >= MODES[state.mode].maxP
      : games().length >= MODES[state.mode].maxM);
  $("auth").addEventListener("submit", (e) => e.preventDefault());
  $("auth")
    .closest(".panel")
    .addEventListener("click", async (e) => {
      let am = e.target.closest("[data-am]");
      if (am) {
        e.preventDefault();
        setAm(am.dataset.am);
        return;
      }
      let bt = e.target.closest("[data-auth]");
      if (!bt) return;
      e.preventDefault();
      if (bt.disabled) return;
      let f = $("auth"),
        email = f.email.value.trim(),
        pw = f.password.value,
        m = amode;
      if (m !== "newpass" && !/^\S+@\S+\.\S+$/.test(email))
        return loginNote("Escribe un email válido.");
      if (m === "login" && !pw) return loginNote("Escribe tu contraseña.");
      if (m === "signup" || m === "newpass") {
        if (pw.length < 8)
          return loginNote("La contraseña debe tener al menos 8 caracteres.");
        if (pw !== f.password2.value)
          return loginNote("Las contraseñas no coinciden.");
      }
      if (m === "signup" && !f.terms.checked)
        return loginNote(
          "Para crear la cuenta debes aceptar los términos y la política de privacidad.",
        );
      bt.disabled = true;
      bt.textContent = AM[m][1];
      let r;
      try {
        if (m === "login")
          r = await db.auth.signInWithPassword({
            email,
            password: pw,
            options: capOpt(),
          });
        else if (m === "signup")
          r = await db.auth.signUp({
            email,
            password: pw,
            options: {
              emailRedirectTo: location.origin + location.pathname,
              data: {
                accepted_terms_at: new Date().toISOString(),
                terms_version: TERMS_VERSION,
              },
              ...capOpt(),
            },
          });
        else if (m === "reset")
          r = await db.auth.resetPasswordForEmail(email, {
            redirectTo: location.origin + location.pathname,
            ...capOpt(),
          });
        else r = await db.auth.updateUser({ password: pw });
      } catch (x) {
        r = { error: x };
      }
      bt.disabled = false;
      bt.textContent = AM[m][0];
      if (r.error) return loginNote(authMsg(r.error.message || ""));
      if (m === "signup" && !(r.data && r.data.session))
        return loginNote(
          "Cuenta creada. Te hemos enviado un email: pulsa el enlace para confirmarla y después entra.",
          true,
        );
      if (m === "reset")
        return loginNote(
          "Si ese email tiene cuenta, te hemos enviado un enlace para cambiar la contraseña.",
          true,
        );
      if (m === "newpass") {
        recovering = false;
        try {
          history.replaceState(null, "", location.pathname);
        } catch (x) {}
        f.reset();
        setAm("login");
        enterApp();
        return;
      }
      loginNote("");
    });
  /* v11.70: la pantalla de entrada ya funciona. arranque.js avisa en pantalla si esto no llega
     (Chrome / Android System WebView antiguo o un archivo que no carga) en vez de no hacer nada. */
  window.MF_LISTO = true;
  async function doLogout() {
    saliendo = true;
    try {
      localStorage.removeItem("mf_sesion_copia");
      localStorage.removeItem("mf_directo_abierto");
    } catch (e) {}
    if (dispOk)
      try {
        await Promise.race([db.from("dispositivos").delete().eq("id", dispId()), new Promise((r) => setTimeout(r, 1500))]);
      } catch (e) {}
    try {
      await Promise.race([
        db.auth.signOut({ scope: "local" }),
        new Promise((r) => setTimeout(r, 2500)),
      ]);
    } catch (e) {}
    try {
      Object.keys(localStorage)
        .filter((k) => /^sb-.*-auth-token/.test(k))
        .forEach((k) => localStorage.removeItem(k));
    } catch (e) {}
    location.reload();
  }
  $("logout").onclick = doLogout;
  /* Buscador: jugadores y partidos de todas las modalidades */
  const fold = (t) =>
    String(t || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
  function closeSearch() {
    let d = $("srch");
    if (d) d.remove();
  }
  function searchResults(q) {
    q = fold(q).trim();
    if (!q) return [];
    let out = [];
    state.players.forEach((p) => {
      if (fold(p.nombre).includes(q))
        out.push({
          k: "p",
          id: p.id,
          mod: p.modalidad,
          t: p.nombre,
          s:
            MODES[p.modalidad].name +
            (teamsOf(p.modalidad).length > 1 ? " · " + teamName(p.modalidad, teamOf(p)) : "") +
            " · Plantilla",
          foto: p.foto,
        });
    });
    state.matches.forEach((m) => {
      if (
        fold(m.rival).includes(q) ||
        fold(jorTxt(m.alineacion)).includes(q) ||
        fold(m.fecha).includes(q) ||
        fold(fmtDate(m.fecha)).includes(q)
      )
        out.push({
          k: "m",
          id: m.id,
          mod: m.modalidad,
          t: "vs " + m.rival,
          s:
            MODES[m.modalidad].name +
            (teamsOf(m.modalidad).length > 1 ? " · " + teamName(m.modalidad, teamOf(m)) : "") +
            " · " + fmtDate(m.fecha) +
            (jorTxt(m.alineacion) ? " · " + jorTxt(m.alineacion) : ""),
        });
    });
    return out.slice(0, 40);
  }
  function drawSearch() {
    let q = $("sq").value,
      box = $("sres"),
      r = searchResults(q);
    box.innerHTML = "";
    if (!q.trim()) {
      box.innerHTML =
        '<p class="muted">Escribe el nombre de un jugador, un rival o una fecha.</p>';
      return;
    }
    if (!r.length) {
      box.innerHTML =
        '<p class="muted">No hay resultados para «' + esc(q) + "».</p>";
      return;
    }
    r.forEach((x) => {
      let b = document.createElement("button");
      b.type = "button";
      b.className = "sitem";
      b.dataset.k = x.k;
      b.dataset.id = x.id;
      b.innerHTML =
        (x.k === "p"
          ? avatar({ foto: x.foto, nombre: x.t })
          : '<div class="avatar">⚽</div>') +
        '<span class="info"><strong>' +
        esc(x.t) +
        "</strong><small>" +
        esc(x.s) +
        "</small></span>";
      box.appendChild(b);
    });
  }
  function goToResult(k, id) {
    let it = (k === "p" ? state.players : state.matches).find(
      (x) => x.id === id,
    );
    if (!it || !leaveDraft()) return;
    closeSearch();
    state.mode = it.modalidad;
    if (teamOf(it)) pickTeam(teamOf(it));
    state.tab = k === "p" ? "plantilla" : "partidos";
    state.draft = null;
    render();
    let el = document.querySelector(
      k === "p" ? '[data-pid="' + id + '"]' : '[data-mid="' + id + '"]',
    );
    if (el) {
      el.scrollIntoView({ block: "center", behavior: "smooth" });
      el.classList.add("flash");
      setTimeout(() => el.classList.remove("flash"), 2400);
    }
  }
  function openSearch() {
    closeSearch();
    let d = document.createElement("div");
    d.id = "srch";
    d.setAttribute("role", "dialog");
    d.setAttribute("aria-modal", "true");
    d.setAttribute("aria-label", "Buscar");
    d.innerHTML =
      '<div class="spanel"><div class="sbar"><input id="sq" type="search" placeholder="Buscar jugador, rival o fecha" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Buscar"><button type="button" class="ib" data-sclose aria-label="Cerrar búsqueda">×</button></div><div id="sres"></div></div>';
    document.body.appendChild(d);
    drawSearch();
    $("sq").focus();
  }
  document.addEventListener("input", (e) => {
    if (e.target.id === "sq") drawSearch();
  });
  document.addEventListener("click", (e) => {
    if (e.target.closest && e.target.closest("#sbtn")) return openSearch();
    if (
      e.target.id === "srch" ||
      (e.target.closest && e.target.closest("[data-sclose]"))
    )
      return closeSearch();
    let it = e.target.closest && e.target.closest("#srch .sitem");
    if (it) goToResult(it.dataset.k, it.dataset.id);
  });
  document.addEventListener("keydown", (e) => {
    if (!$("srch")) return;
    if (e.key === "Escape") closeSearch();
    if (e.key === "Enter" && e.target.id === "sq") {
      e.preventDefault();
      let f = document.querySelector("#srch .sitem");
      if (f) goToResult(f.dataset.k, f.dataset.id);
    }
  });
  function closeZoom() {
    let z = $("zoom");
    if (z) z.remove();
  }
  function openZoom(img) {
    closeZoom();
    let d = document.createElement("div");
    d.id = "zoom";
    d.setAttribute("role", "dialog");
    d.setAttribute("aria-modal", "true");
    d.setAttribute("aria-label", "Foto ampliada");
    let big = document.createElement("img");
    big.src = img.src;
    big.alt = img.alt.replace("Ampliar foto de ", "");
    let cap = document.createElement("div");
    cap.className = "zcap";
    cap.textContent = big.alt;
    let x = document.createElement("button");
    x.type = "button";
    x.className = "zx";
    x.setAttribute("aria-label", "Cerrar");
    x.textContent = "×";
    d.append(big, cap, x);
    d.addEventListener("click", closeZoom);
    document.body.appendChild(d);
    x.focus();
  }
  document.addEventListener("click", (e) => {
    let im = e.target.closest && e.target.closest("img.avatar.zoomable");
    if (im) openZoom(im);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeZoom();
    if (
      (e.key === "Enter" || e.key === " ") &&
      e.target.matches &&
      e.target.matches("img.avatar.zoomable")
    ) {
      e.preventDefault();
      openZoom(e.target);
    }
  });
  const LG = () => ({
    n: c.legalNombre || "Francisco Javier Casado García",
    nif: c.legalNif || "",
    dir: c.legalDir || "Granada, España",
    mail: c.contactEmail || "",
  });
  function legalHtml(k) {
    let L = LG(),
      id = `<b>${esc(L.n)}</b>${L.nif ? " (NIF " + esc(L.nif) + ")" : ""}, con domicilio en ${esc(L.dir)}`,
      ct = L.mail
        ? `<a href="mailto:${esc(L.mail)}">${esc(L.mail)}</a>`
        : "el contacto indicado en la web desde la que accedes a la app";
    if (k === "privacy")
      return [
        "Política de privacidad",
        `<p>Última actualización: noviembre de 2026.</p><h3>Quién es el responsable</h3><p>${id}. Contacto: ${ct}.</p><h3>Qué datos tratamos</h3><p>Tu email y contraseña (la contraseña se guarda cifrada), tu foto de perfil y tu nombre si decides ponerlos, y el contenido que introduces: jugadores (nombre y foto opcional), partidos, alineaciones, resultados y estadísticas. Los dibujos de la pizarra se guardan en tu dispositivo y, si usas «Mis jugadas» en la pizarra, también en tu cuenta. Si creas el <b>enlace del equipo</b>, quien tenga ese enlace ve el nombre del equipo, el nombre y dorsal de los jugadores, la convocatoria, los próximos entrenos y los vídeos que compartas; las respuestas «Voy» / «No puedo ir» y su motivo se guardan en tu cuenta (el motivo solo lo ves tú) y se borran a los 120 días. Si pides el esfuerzo, el número del 1 al 10 que anota cada jugador se guarda igual (120 días) y solo lo ves tú y, si creas su enlace, el preparador físico; los demás solo ven que ya lo ha anotado. Quien tenga el <b>enlace del preparador físico</b> ve el nombre y dorsal de los jugadores, su esfuerzo y su carga física (minutos × esfuerzo), sin poder cambiar nada. Puedes desactivar los enlaces cuando quieras.</p><h3>Para qué y con qué base</h3><p>Solo para darte el servicio de la app (art. 6.1.b RGPD, ejecución del contrato). No hacemos publicidad, no vendemos datos ni elaboramos perfiles.</p><h3>Con quién se comparten</h3><p>Con nuestros proveedores técnicos: <b>Supabase</b> (base de datos y autenticación, servidores en la Unión Europea), <b>GitHub Pages</b> (alojamiento de la web), <b>Resend</b> (envío de correo) y <b>Stripe</b> (cobro del plan Pro: los datos de la tarjeta los trata Stripe directamente, nosotros nunca los vemos).${c.turnstileSiteKey ? " Y <b>Cloudflare</b> (verificación anti-robots)." : ""} No se ceden datos a otros terceros salvo obligación legal.</p><h3>Lista de avisos del plan Pro</h3><p>Si pulsas «Avísame cuando esté disponible», guardamos tu email en una lista para avisarte una sola vez cuando el plan Pro esté disponible. Puedes pedirnos que te quitemos cuando quieras; se borra también si eliminas tu cuenta.</p><h3>Plan para clubes</h3><p>Si te unes a un club con su código, el encargado del club ve tu email y la fecha en que te uniste, para poder gestionar las plazas. Si pones tu foto de perfil y tu nombre en «Mi cuenta», además de ti solo los ve el supervisor del club, para saber de quién es cada cuenta; puedes quitarlos cuando quieras. El escudo que sube el encargado lo ven todos los entrenadores del club. Los demás entrenadores del club no ven nada tuyo. Solo si lo aceptas (al unirte o después, en «Mi cuenta › Plan para clubes»), el <b>supervisor del club</b> (el encargado y las personas del club que él nombre supervisoras) puede <b>ver, sin poder cambiarlos</b>, tus equipos, jugadores, partidos, alineaciones, convocatorias y entrenamientos, mientras el club esté pagado. Nunca ve tu contraseña, tu plan ni tus pagos. Puedes dejar de compartirlos cuando quieras desde el mismo sitio. El encargado puede quitarte del club (pierdes el plan Pro del club, pero conservas tu cuenta y tus datos) y tú puedes salir cuando quieras.</p><h3>Directo de partidos</h3><p>Si activas el directo de un partido, se crea un enlace secreto. Cualquiera que tenga ese enlace puede ver, sin cuenta, los nombres de los dos equipos, el marcador, el minuto, y el nombre y dorsal de quien marca cada gol, de los jugadores que entran y salen en los cambios y de quien recibe una tarjeta en ese partido, también los del rival que apuntes (nada más). Tú decides con quién compartirlo y puedes desactivarlo cuando quieras; también se borra si borras el partido o tu cuenta.</p><h3>Vídeo del partido</h3><p>Si usas la cámara del directo, el vídeo se graba en tu móvil y se guarda solo en tu dispositivo: no lo subimos a ningún sitio. Si además pulsas «Emitir», el vídeo y el sonido se envían en vivo, a través de <b>Cloudflare</b> (que solo los reparte y no los guarda), a quien abra el enlace del directo, mientras emites. No grabamos ni conservamos esa emisión. Si en el vídeo aparecen menores, eres responsable de contar con la autorización de sus tutores antes de grabar o emitir.</p><h3>Cuánto tiempo</h3><p>Mientras mantengas la cuenta. Si la borras desde «Mi cuenta», se eliminan tus datos de forma definitiva.</p><h3>Tus derechos</h3><p>Puedes acceder, rectificar, suprimir, portar, limitar u oponerte al tratamiento. Desde «Mi cuenta» puedes descargar y borrar tus datos tú mismo; también puedes escribirnos. Si no estás conforme, puedes reclamar ante la Agencia Española de Protección de Datos (aepd.es).</p><h3>Datos de jugadores y menores</h3><p>La app es para entrenadores y responsables adultos. Si introduces datos de otras personas, y en especial de menores, eres responsable de contar con su autorización (o la de sus tutores). Te recomendamos usar solo el nombre de pila y subir fotos solo con permiso. En relación con esos datos de terceros, tú eres quien decide para qué se usan y nosotros actuamos como encargados del tratamiento: los guardamos solo para prestarte el servicio, no los usamos para ningún otro fin y los borramos cuando borras la cuenta o el dato.</p><h3>Almacenamiento en tu dispositivo</h3><p>Usamos únicamente almacenamiento técnico necesario (sesión y pizarra). Si activas «Entrar con Face ID / huella», la comprobación de tu cara o tu huella la hace tu propio dispositivo: nunca recibimos ni guardamos esos datos, solo se guarda en tu dispositivo un identificador de la llave creada. No usamos cookies de publicidad ni de analítica.${c.turnstileSiteKey ? " Para evitar registros automáticos, al crear la cuenta o entrar se usa la verificación anti-robots de <b>Cloudflare Turnstile</b>, que puede tratar datos técnicos del navegador." : ""}</p>`,
      ];
    return [
      "Términos de uso",
      `<p>Última actualización: noviembre de 2026.</p><h3>Qué es</h3><p>Mi Fútbol JV32 es una aplicación web para gestionar plantillas, alineaciones, partidos, estadísticas y pizarra táctica. Titular del servicio: ${id}.</p><h3>Cuenta</h3><p>Debes ser mayor de edad. Eres responsable de mantener tu contraseña en secreto y de la actividad de tu cuenta.</p><h3>Tu contenido</h3><p>Los datos que introduces son tuyos. Garantizas que tienes derecho a usarlos y que cuentas con la autorización de las personas cuyos datos introduces. No puedes usar la app para fines ilícitos ni subir contenido ofensivo o que vulnere derechos de terceros.</p><h3>Plan gratuito y plan Pro</h3><p>El plan gratuito permite, en cada modalidad, un equipo, hasta 5 partidos, 5 entrenamientos y un máximo de jugadores (16 en Fútbol 11, 10 en Fútbol 7 y 10 en Fútbol sala; quien ya tuviera más antes de este cambio los conserva, pero no puede añadir otros), usar la cuenta en un máximo de 3 dispositivos y algunas funciones con tope (por ejemplo, convocatorias, envíos de entrenos y partidos con anotador, con cámara externa, con «Seguir la jugada» o con control de ventanas de cambios al mes, vídeos de jugadas, pasos de una jugada, jugadas guardadas, lo que se ve en el enlace del equipo o en el del preparador físico, o los campos guardados en «Mis campos»), tal como se indica en la app. Para superar esos límites o llevar varios equipos existe el plan Pro, de 39,99 € al año (IVA incluido), con renovación anual, o de 4,99 € al mes (IVA incluido), con renovación mensual y sin permanencia. Quien ya lo tenga contratado a un precio anterior lo mantiene mientras no cancele su suscripción. Las suscripciones mensuales contratadas antes se mantienen hasta que se cancelen. Los clubes pueden contratar un plan para clubes: un pack anual según el número de entrenadores, con el que todos los entrenadores que se unan al club con su código tienen el plan Pro mientras el club esté pagado y sigan en el club. El encargado del club es quien lo contrata y gestiona, y puede quitar entrenadores del club. El encargado y los supervisores que él nombre pueden ver, sin modificarlos, los datos de los entrenadores del club que lo hayan aceptado. Podemos ofrecer códigos promocionales que dan el plan Pro gratis durante unos días, sin tarjeta y sin renovación: cada código se puede usar una vez por cuenta, puede tener fecha de fin o un número máximo de usos, y al terminar la cuenta vuelve al plan gratuito sin perder sus datos. Solo se contrata y se cobra con tu aceptación expresa y puedes cancelarlo cuando quieras. Podremos modificar planes y precios avisando con antelación; el cambio no se aplicará a una suscripción en curso sin tu consentimiento.</p><h3>Disponibilidad</h3><p>La app se ofrece «tal cual». Hacemos copias razonables, pero te recomendamos descargar tus datos de vez en cuando desde «Mi cuenta». No respondemos de pérdidas indirectas ni de interrupciones ajenas a nuestro control, en los límites que permite la ley.</p><h3>Propiedad</h3><p>El nombre, logo, diseño y código de la app son propiedad de su titular y no pueden copiarse ni reutilizarse sin permiso.</p><h3>Cambios y baja</h3><p>Podemos actualizar estos términos avisando en la app. Puedes darte de baja y borrar tus datos cuando quieras desde «Mi cuenta». Podemos suspender cuentas que incumplan estos términos.</p><h3>Ley aplicable</h3><p>Legislación española. Si eres consumidor, te amparan además las normas de tu lugar de residencia.</p>`,
    ];
  }
  /* Si algún enlace vuelve a ser de modo prueba (test_), el pago solo se ve abriendo la app con ?probarpago */
  const probarPago = (() => {
    try {
      if (/[?&]probarpago/.test(location.search)) sessionStorage.setItem("mf_probarpago", "1");
      return sessionStorage.getItem("mf_probarpago") === "1";
    } catch (e) {
      return false;
    }
  })();
  const pagoActivo = !!c.proUrl && (!/\/test_/.test(c.proUrl) || probarPago);
  /* Pro anual (proUrl) o mensual (proUrlMes, v11.18) */
  function proLink(mes) {
    let u = pagoActivo ? (mes ? c.proUrlMes || "" : c.proUrl) : "";
    if (!u || !curUser) return "";
    return (
      u +
      (u.includes("?") ? "&" : "?") +
      "client_reference_id=" + encodeURIComponent(curUser) +
      "&prefilled_email=" + encodeURIComponent(curEmail) +
      "&locale=es"
    );
  }
  function proBtn() {
    if (enAndroid) return "";
    let u = proLink();
    return u
      ? `<a class="primary" href="${esc(u)}" target="_blank" rel="noopener" data-pro-pay>Pro anual · 39,99 €/año <small class="ahorro">ahorras un 33 %</small></a>${proLink(true) ? `<a class="secondary" href="${esc(proLink(true))}" target="_blank" rel="noopener" data-pro-pay data-pro-mes>Pro mensual · 4,99 €/mes</a>` : ""}<p class="muted">El pago se hace en Stripe, de forma segura. Al volver a la app, el plan Pro se activa solo. El mensual se renueva cada mes y lo cancelas cuando quieras.</p>`
      : `<button type="button" class="primary" id="wl" data-acct="waitlist">Avísame cuando esté disponible</button><p class="muted" id="wlmsg">Te avisaremos por correo a <b>${esc(curEmail)}</b>. Sin compromiso.</p>`;
  }
  async function checkWaitlist() {
    try {
      let r = await db.from("interesados_pro").select("id");
      if (r.data && r.data.length) markWaitlisted();
    } catch (e) {}
  }
  function markWaitlisted() {
    let b = $("wl"),
      m = $("wlmsg");
    if (b) {
      b.disabled = true;
      b.textContent = "✓ Estás en la lista";
    }
    if (m)
      m.innerHTML =
        "Te avisaremos por correo en cuanto el plan Pro esté disponible. ¡Gracias!";
  }
  function usageHtml() {
    return `<div class="usage">${Object.keys(MODES)
      .map((k) => {
        let M = MODES[k];
        return `<div><span>${esc(M.name)}</span><span><b>${state.players.filter((p) => p.modalidad === k).length}</b>/${M.maxP} jug. · <b>${state.matches.filter((m) => m.modalidad === k).length}</b>/${M.maxM} part.${entrenosOn() ? ` · <b>${state.trainings.filter((t) => t.modalidad === k).length}</b>/${M.maxE} entr.` : ""}</span></div>`;
      })
      .join("")}</div>`;
  }
  /* Tutorial de bienvenida: ventana flotante paso a paso que señala cada parte de la app */
  const TUT = [
    {
      t: "¡Bienvenido a Mi Fútbol JV32!",
      p: "Aquí llevas tu equipo: plantilla, partidos, alineaciones, minutos, goles, pizarra táctica y marcador en directo. Te lo enseño en un minuto.",
    },
    {
      el: '[data-tab="inicio"]',
      t: "Inicio",
      p: "Es lo primero que ves al abrir la app: tu próximo partido con el botón para empezar el Directo, cómo va la temporada, accesos rápidos, tus mejores jugadores y el próximo entreno. Mientras empiezas, te marca los primeros pasos.",
    },
    {
      el: ".switch",
      t: "Elige la modalidad",
      p: "Fútbol 7, Fútbol 11 o Fútbol sala. Cada modalidad tiene sus jugadores y sus partidos por separado.",
    },
    {
      el: "#teams",
      t: "Tu equipo",
      p: "Con el lápiz le pones nombre a tu equipo y debajo eliges su categoría (así cada parte dura lo que toca). Con el botón + puedes llevar varios equipos en la misma modalidad (plan Pro).",
    },
    {
      el: "#stats",
      t: "El resumen de un vistazo",
      p: "Jugadores, partidos, minutos y goles del equipo que tienes elegido.",
    },
    {
      el: '[data-tab="plantilla"]',
      t: "Plantilla",
      p: "Pulsa «+ Jugador» para añadir a cada jugador con su nombre, su posición y, si quieres, su foto. Toca su nombre para ver su ficha con todas sus estadísticas, el lápiz para editarlo y la foto para verla en grande.",
    },
    {
      el: '[data-tab="partidos"]',
      t: "Partidos",
      p: "Pulsa «+ Partido»: pon fecha, rival y, si quieres, la jornada, marca convocados y titulares, elige la formación y arrastra a cada jugador a su sitio en el campo. Elige capitán y portero, y después apunta minutos, goles, cambios, tarjetas (también las del rival) y el resultado.",
    },
    {
      el: '[data-tab="partidos"]',
      t: "Comparte y juega en directo",
      p: "En cada partido puedes sacar una imagen de la alineación para mandarla por WhatsApp, y abrir el Directo: marcador, minuto, goleadores, cambios, tarjetas, faltas acumuladas y estadísticas de cada jugador (robos, pérdidas, tiros…) en vivo, tocando en el campo dónde fue cada una para sacar el mapa de calor y el campograma de tiro, con un enlace para que la familia lo siga sin cuenta. Con la cámara del Directo grabas el partido con el marcador encima.",
    },
    {
      el: '[data-tab="pizarra"]',
      t: "Pizarra táctica",
      p: "Campo grande con los botones alrededor: pon jugadores con su dorsal, porteros, rivales, balón, conos y vallas, y arrástralos. Toca un jugador para cambiarle el color y con − / + haz las fichas más pequeñas o más grandes. Flecha continua para el pase o el tiro y discontinua para el movimiento del jugador. Crea pasos con el + y pulsa ▶ para ver la jugada en movimiento, o sácala en imagen o vídeo. En Fútbol sala tienes además «Estrategias de fútbol sala» y en fútbol 7 y 11, «Jugadas a balón parado (ABP)»: córners, faltas, saques de banda y más, listos para cargar y verlos moverse.",
    },
    {
      el: '[data-tab="resumen"]',
      t: "Estadísticas",
      p: "Ranking de tus jugadores por goles, minutos, partidos y titularidades. Toca un jugador para ver su ficha y con «Exportar a Excel» te llevas todos los datos (con el minuto de cada acción) para analizarlos. En «Resultados» toca un partido para ver su resumen y mandarlo por WhatsApp.",
    },
    {
      el: "#sbtn",
      t: "Buscador",
      p: "Encuentra cualquier jugador o partido de todas tus modalidades.",
    },
    {
      el: "#acct",
      t: "Mi cuenta",
      p: "Tu foto de perfil, tu plan, el plan para clubes (si eres supervisor del club, desde ahí ves a tus entrenadores), el control de entrenamientos (actívalo aquí si quieres pasar lista, poner ejercicios y circuitos de fuerza y coordinación y llevar la carga física en cada entreno, con el contexto del equipo y las fases del juego), la guía de uso, descargar tus datos, privacidad y borrar la cuenta. Desde aquí puedes volver a ver este tutorial cuando quieras.",
    },
    {
      t: "¡Listo para empezar!",
      p: "Empieza añadiendo a tus jugadores en la Plantilla. Luego crea tu primer partido.",
    },
  ];
  /* Novedades: tras cada actualización se muestra una vez lo que ha cambiado.
     v11.46: version.json guarda el historial: cada novedad lleva "v" (la versión en que salió)
     y, si tiene tutorial paso a paso, "tut" (id de FTUT). Solo se enseña lo que el usuario
     no ha visto: lo de las versiones posteriores a la última que vio (mf_novedades_visto, o si
     no, la última que abrió, mf_version_abierta). Si no se sabe cuál vio, solo lo de esta versión.
     Cada versión nueva añade arriba sus novedades con "v". Se pueden quitar las muy antiguas
     (más de ~40 versiones), solo las verán quien lleve todo ese tiempo sin abrir la app.
     soloWeb: no se muestra en la app de Android. */
  const NOV_KEY = "mf_novedades_visto";
  const appVer = () =>
    (document.querySelector('meta[name="app-version"]') || {}).content || "0";
  /* La versión que tenía abierta antes de esta (se lee antes de que actualizaRevisa la cambie) */
  let verAntes = null;
  try {
    verAntes = localStorage.getItem("mf_version_abierta");
  } catch (e) {}
  /* Compara versiones «11.9» < «11.10» < «12.0» */
  function vcmp(a, b) {
    let x = String(a || "0").split("."),
      y = String(b || "0").split(".");
    for (let i = 0; i < Math.max(x.length, y.length); i++) {
      let d = (parseInt(x[i], 10) || 0) - (parseInt(y[i], 10) || 0);
      if (d) return d;
    }
    return 0;
  }
  let novedades = null,
    novVer = null;
  async function novedadesCarga() {
    if (novedades && novedades.version === appVer()) return novedades;
    try {
      let r = await fetch("version.json?_=" + Date.now(), { cache: "no-store" });
      if (!r.ok) return null;
      let j = await r.json();
      if (!j || j.version !== appVer()) return null;
      let l = (Array.isArray(j.novedades) ? j.novedades : [])
        .map((x) => (typeof x === "string" ? { texto: x } : x || {}))
        .filter((x) => x.texto && !(x.soloWeb && enAndroid))
        .map((x) => ({ texto: x.texto, v: x.v || j.version, tut: x.tut && FTUT[x.tut] ? x.tut : "" }));
      if (!l.length && j.notas) l = [{ texto: j.notas, v: j.version, tut: "" }];
      novedades = { version: j.version, todas: l };
      return novedades;
    } catch (e) {
      return null;
    }
  }
  /* Lo que no ha visto quien venía de la versión «desde» (null: solo lo de esta versión) */
  function novDesde(n, desde) {
    if (!n) return [];
    let act = n.version,
      viejo = desde && vcmp(desde, act) < 0;
    return n.todas.filter((x) => (viejo ? vcmp(x.v, desde) > 0 : vcmp(x.v, act) === 0));
  }
  function novedadesMarca() {
    try {
      localStorage.setItem(NOV_KEY, appVer());
    } catch (e) {}
  }
  async function novedadesRevisa() {
    let visto;
    try {
      visto = localStorage.getItem(NOV_KEY);
    } catch (e) {
      return;
    }
    /* Las pruebas automáticas no lo muestran salvo que lo pidan */
    if (navigator.webdriver && !window.__probarNovedades) return;
    /* Quien estrena la app ve el tutorial de bienvenida, no las novedades */
    if ($("tut")) return novedadesMarca();
    if (visto === appVer()) return ftAvisoRevisa();
    let n = await novedadesCarga();
    let l = novDesde(n, visto || verAntes);
    if (!l.length) {
      novedadesMarca();
      return ftAvisoRevisa();
    }
    if ($("tut") || !$("info").classList.contains("hidden")) return;
    novVer = { lista: l, desde: visto || verAntes, aviso: ftPend() };
    showInfo("novedades");
    novedadesMarca();
  }
  /* v11.47: aviso grande para hacer los tutoriales nuevos. Sale arriba en las novedades o,
     si no hay novedades, solo, al abrir la app. Cada tutorial se ofrece como mucho
     FTA_MAX veces (mf_ftut_av:<id>) y deja de salir en cuanto se hace (mf_ftut:<id>). */
  const FTA_MAX = 2;
  function ftAvVeces(id) {
    try {
      return parseInt(localStorage.getItem("mf_ftut_av:" + id), 10) || 0;
    } catch (e) {
      return FTA_MAX;
    }
  }
  function ftPend() {
    if (viendo) return [];
    return Object.keys(FTUT)
      .filter((id) => !ftutVisto(id) && ftAvVeces(id) < FTA_MAX && (!FTUT[id].si || FTUT[id].si()))
      .sort((a, b) => vcmp(FTUT[b].v, FTUT[a].v));
  }
  function ftAvCuenta(ids) {
    ids.forEach((id) => {
      try {
        localStorage.setItem("mf_ftut_av:" + id, String(ftAvVeces(id) + 1));
      } catch (e) {}
    });
  }
  function ftAvisoHtml(ids) {
    if (!ids || !ids.length) return "";
    return `<div class="ft-aviso" role="note"><div class="ft-av-ic" aria-hidden="true">🎓</div><b>${ids.length > 1 ? "Aprende lo nuevo en 1 minuto" : "Aprende a usarlo en 1 minuto"}</b><p>Un tutorial te va señalando en la pantalla dónde tocar, paso a paso. No se cambia nada mientras miras.</p><div class="ft-av-b">${ids
      .map((id) => `<button type="button" class="primary" data-ftut="${id}">▶ Tutorial: ${esc(FTUT[id].t)}</button>`)
      .join("")}</div></div>`;
  }
  function ftAvisoRevisa() {
    let ids = ftPend();
    if (!ids.length || $("tut") || !$("info").classList.contains("hidden")) return;
    ftAvAhora = ids;
    showInfo("ftaviso");
  }
  let ftAvAhora = [];
  /* Novedades agrupadas por versión (la más nueva arriba), con su botón de tutorial */
  function novHtml(l) {
    let vs = [...new Set(l.map((x) => x.v))].sort((a, b) => vcmp(b, a));
    return vs
      .map(
        (v) =>
          `${vs.length > 1 ? `<h3 class="nov-v">Versión ${esc(v)}</h3>` : ""}<ul class="novedades">${l
            .filter((x) => x.v === v)
            .map(
              (x) =>
                `<li>${esc(x.texto)}${x.tut && !viendo ? `<div class="btools"><button type="button" class="secondary small" data-ftut="${esc(x.tut)}">▶ Ver cómo se usa, paso a paso</button></div>` : ""}</li>`,
            )
            .join("")}</ul>`,
      )
      .join("");
  }
  /* v11.29: pedir una valoración en Google Play (solo en Android). Sale una vez, cuando ya se
     ha usado la app 3 días distintos y hay algún partido guardado. «Ahora no» vuelve a preguntar
     a los 14 días; «No, gracias» o «Valorar» no vuelven a preguntar. Sin premios a cambio (norma de Google Play). */
  const PLAY_ID = "com.monetizaplus.mifutbol";
  const VAL_KEY = "mf_valora";
  function valoraLee() {
    try {
      return JSON.parse(localStorage.getItem(VAL_KEY) || "{}") || {};
    } catch (e) {
      return {};
    }
  }
  function valoraGuarda(v) {
    try {
      localStorage.setItem(VAL_KEY, JSON.stringify(v));
    } catch (e) {}
  }
  function valoraRevisa() {
    if (navigator.webdriver && !window.__probarValora) return;
    if (!/Android/i.test(navigator.userAgent || "") || viendo) return;
    let v = valoraLee();
    if (v.hecho) return;
    let hoy = new Date().toISOString().slice(0, 10);
    v.dias = (v.dias || []).filter((d) => d !== hoy).concat(hoy).slice(-5);
    valoraGuarda(v);
    if (v.dias.length < 3 || !state.matches.length) return;
    if (v.otra && Date.now() < v.otra) return;
    if ($("tut") || !$("info").classList.contains("hidden")) return;
    showInfo("valora");
  }
  function valoraUrl() {
    let web = "https://play.google.com/store/apps/details?id=" + PLAY_ID;
    try {
      if (sessionStorage.getItem("mf_twa") === "1" || /^android-app:/.test(document.referrer))
        return "market://details?id=" + PLAY_ID;
    } catch (e) {}
    return web;
  }
  let tutI = -1;
  /* Guía de uso (Mi cuenta › Guía de uso). Cada cambio que se note en la app o
     traiga opciones nuevas debe actualizar también esta guía y, si hace falta, el tutorial.
     soloWeb: el texto no se muestra en la app de Android (precios y pagos). */
  /* Precio del plan Pro y por qué cuesta eso (se explica para ser transparentes) */
  const POR_QUE_PRECIO =
    "¿Por qué 39,99 €? Desde que salió el plan Pro la app ha crecido mucho: vídeo en directo, control de entrenamientos, grabar el entreno, pizarra con jugadas animadas, varios equipos, plan para clubes y supervisor. El vídeo en directo y los servidores donde se guardan tus datos tienen un coste que sube con cada partido que se emite. Con este precio cubrimos esos costes y podemos seguir mejorando la app sin anuncios y sin vender tus datos. Quien ya pagaba un precio anterior lo mantiene mientras no cancele.";
  const precioProHtml = () =>
    enAndroid
      ? ""
      : `<p class="price">39,99 € <small>al año · IVA incluido · unos 3,33 € al mes · cancela cuando quieras</small></p>${c.proUrlMes ? '<p class="price-mes">o <b>4,99 € al mes</b>, sin permanencia (al año son 59,88 €: con el anual ahorras un 33 %)</p>' : ""}<details class="porque"><summary>¿Por qué cuesta esto?</summary><p>${POR_QUE_PRECIO.replace(/^¿Por qué 39,99 €\? /, "")}</p></details>`;
  const AYUDA = [
    {
      t: "Empezar",
      p: [
        "Arriba eliges la modalidad: <b>Fútbol 7</b>, <b>Fútbol 11</b> o <b>Fútbol sala</b>. Cada una tiene sus jugadores y partidos por separado.",
        "Añade a tus jugadores en <b>Plantilla</b> y luego crea tu primer partido en <b>Partidos</b>.",
        "Al abrir la app sale el <b>Inicio</b>: tu próximo partido con el botón «Empezar el Directo» (o «Volver al directo» si ya está en marcha), cómo va la temporada, accesos rápidos a todo, tus mejores jugadores, el próximo entreno con «Pasar lista» y la carga de la semana. Mientras empiezas, te marca los <b>primeros pasos</b>. Vuelves a él con el botón «Inicio».",
        "Cada vez que abres la app sale una animación de entrada de unos segundos. Tócala o pulsa «Saltar» si tienes prisa.",
        "Puedes volver a ver el tutorial de bienvenida en «Mi cuenta › Ver el tutorial».",
      ],
    },
    {
      t: "Novedades y tutoriales paso a paso",
      p: [
        "Cuando la app se actualiza, al abrirla te salen las <b>novedades</b>: solo lo nuevo que no habías visto. Si estabas al día, lo de la última versión; si llevabas varias versiones sin abrirla, todo lo de esas versiones, ordenado por versión. Lo que ya habías visto no vuelve a salir.",
        "Las vuelves a ver en <b>«Mi cuenta › Novedades de esta versión»</b>, y con <b>«Ver novedades anteriores»</b> tienes todo lo que ha ido llegando.",
        "Las funciones nuevas traen un <b>tutorial paso a paso</b>: la pantalla se oscurece y se ilumina dónde tienes que tocar, con lo que hace cada cosa. Pulsa «Siguiente» para avanzar, «Atrás» para volver o «Salir» para cerrarlo. Mientras miras no se guarda ni se cambia nada.",
        "Ábrelo desde la novedad («▶ Ver cómo se usa, paso a paso»), desde <b>«Mi cuenta › Tutoriales paso a paso»</b> o desde los botones del principio de esta guía. Los primeros: «Campo en el mapa» y «Clasificación de la liga».",
        "Cuando hay un tutorial nuevo que no has hecho, al abrir la app sale un <b>aviso grande</b> («🎓 Aprende lo nuevo en 1 minuto») con el botón para hacerlo; si hay novedades, va arriba del todo. Si pulsas «Ahora no», te lo recuerda <b>una vez más</b> otro día y ya no insiste. Cuando lo haces, deja de salir.",
      ],
    },
    {
      t: "Tus equipos",
      p: [
        "Con el lápiz junto al nombre del equipo le cambias el nombre.",
        "Con el botón <b>+</b> creas otro equipo en la misma modalidad, cada uno con su plantilla y sus partidos. Tener varios equipos es del plan Pro; en el plan gratuito tienes un equipo por modalidad.",
        "Toca el nombre de un equipo para cambiar de uno a otro. Con la papelera borras un equipo.",
        "Debajo eliges la <b>categoría</b> del equipo. Marca cuánto dura cada parte: prebenjamín 25', benjamín 30', alevín 35', infantil 40' y de cadete en adelante 45'. En <b>fútbol sala</b>: de prebenjamín a infantil 25' y de cadete en adelante 20'. Sin categoría se usa la duración normal de la modalidad.",
      ],
    },
    {
      t: "Plantilla",
      p: [
        "Pulsa «+ Jugador» y escribe el nombre. Si quieres, añade su <b>dorsal</b> (el número de su camiseta) y su foto.",
        "El dorsal sale junto a su nombre, en el campo de la alineación, en la imagen para WhatsApp y en la pizarra.",
        "Toca el lápiz para editar a un jugador y su foto para verla en grande. Al crearlo o editarlo también puedes poner su <b>fecha de nacimiento</b>: en su ficha sale con su edad.",
        "<b>Importar desde Excel</b> (para clubes y equipos con muchos jugadores): en «Plantilla», «Importar desde Excel». Pulsa «Descargar la plantilla de Excel», rellena una fila por jugador con <b>Nombre</b>, <b>Dorsal</b>, <b>Posición</b>, <b>Fecha de nacimiento</b> y <b>Pie</b> (solo el nombre es obligatorio) y elige el archivo (.xlsx o .csv, también de Google Sheets o Numbers). Si lo tienes copiado, pégalo en «¿Lo tienes copiado? Pégalo aquí».",
        "Vale también tu propio Excel: las columnas se reconocen por su título («Jugador», «Apellidos», «Número», «Demarcación», «F. nacimiento»…) y la posición escrita normal («portero», «central», «delantero», «pívot»…). Un Excel antiguo (.xls) guárdalo antes como .xlsx o CSV.",
        "Antes de guardar ves una <b>vista previa</b>: ✅ se importa, ⚠️ se importa con aviso (dorsal repetido, posición, pie o fecha que no se entiende: ese dato se deja sin poner), ↩︎ ya está en tu plantilla o repetido en el archivo (no se duplica), ❌ falta el nombre y 🔒 no cabe en el plan gratuito. Se importa al equipo y la modalidad en los que estás.",
        "Importar es gratis. El tope es el de jugadores: en el plan gratuito, 10 en fútbol 7, 10 en fútbol sala y 16 en fútbol 11; con Pro, todos los que quieras.",
      ],
    },
    {
      t: "Ficha del jugador",
      p: [
        "Al crear o editar un jugador (lápiz) eliges su <b>posición habitual</b>, <b>otra posición</b> en la que también juega y su <b>pie</b> (diestro, zurdo o ambidiestro). En fútbol 7 y 11: portero, laterales, central, carrilero, mediocentros, mediapunta, extremos y delantero centro; en fútbol sala: portero, cierre, alas, pívot y universal. La posición sale con sus siglas junto al nombre.",
        "Toca el <b>nombre</b> de un jugador en «Plantilla» («Ver ficha ›») o el jugador en «Estadísticas» para abrir su <b>ficha</b>: partidos, titularidades, minutos, goles, asistencias, goles + asistencias, minutos por partido y por gol, y lo que apuntaste en el Directo (robos, pérdidas, tiros y % a puerta, paradas, faltas, tarjetas y veces de capitán).",
        "Debajo está <b>partido a partido</b>: resultado, si fue titular, sus minutos, sus goles con el minuto (si usaste el Directo) y sus estadísticas de ese partido.",
        "Con el plan gratuito, en la ficha ves sus <b>3 últimos partidos</b>; con Pro, todos.",
        "<b>Informe del jugador en Excel</b>: en su ficha, «Informe de … en Excel». Trae una hoja «Partido a partido» con una fila por partido (minutos, goles y su minuto, asistencias, tiros a puerta y fuera, % a puerta, robos, pérdidas, balance, paradas, faltas, tarjetas, capitán, portero), la fila <b>TOTAL</b> y la <b>MEDIA POR PARTIDO</b>, y una hoja «Resumen» con los porcentajes y medias (titularidades, minutos por gol, % a puerta, % de acierto, % de balones ganados…). Todo con fórmulas: si cambias un número en Excel, los totales se recalculan. Cuenta como una de las exportaciones a Excel del mes.",
        "<b>Resumen del jugador en un partido</b>: en «Partido a partido» de su ficha pulsa «Resumen de este partido» (o, en el resumen del partido, toca su nombre en «Resumen de cada jugador»). Sale solo lo suyo: minutos (y cuándo entró o salió), goles con su minuto, asistencias, tiros, robos, pérdidas, paradas, faltas, tarjetas, si fue titular, capitán o portero, y su mapa de calor si marcaste en el campo. Mándalo a su familia con «Enviar por WhatsApp» o «Imagen del jugador».",
      ],
    },
    {
      t: "Mapa de calor y campograma de tiro",
      p: [
        "En el <b>Directo</b>, cuando apuntas un robo, una pérdida, un tiro, una parada, una asistencia, una falta o un gol de un jugador, abajo sale un campo: <b>toca dónde ha sido</b>. Es opcional: si no quieres marcarlo, pulsa «Sin marcar» o sigue apuntando y se quita solo.",
        "El campo se ve siempre <b>atacando hacia la derecha</b> (hacia la portería del rival), también en la segunda parte. Así todos los partidos se comparan igual.",
        "Con el botón <b>«📍 Marcar en el campo dónde fue»</b> lo activas o lo quitas. Si te equivocas, «↶ Deshacer» quita el dato y su marca; si quitas un gol, también se quita su marca.",
        "<b>Después del partido</b> (o viendo el vídeo): abre el partido con el lápiz ✏️ y baja hasta <b>«📍 Dónde fue cada acción»</b>. Elige el jugador y la acción, escribe el minuto si quieres y <b>toca en el campo dónde fue</b>. Ves cuántas llevas marcadas de las que tiene (por ejemplo «Robos (1 de 3)»); si ya están todas, otro toque suma una más a ese dato (los goles no). «↶ Quitar la última» y «Borrar» corrigen los errores. Luego pulsa «Guardar partido».",
        "En la <b>ficha del jugador</b> y en el <b>resumen del partido</b> salen el <b>mapa de calor</b>, como en Power BI: el campo verde a rayas y manchas suaves, <b>azul</b> donde hay pocas acciones y <b>turquesa o verde claro</b> donde más se repiten (puedes ver todas o solo robos, pérdidas, tiros…) y el <b>campograma de tiro</b>: en verde los goles, en amarillo los tiros a puerta y en rojo los tiros fuera, con el porcentaje de acierto.",
        "En el <b>Excel</b> hay una hoja <b>«Mapa»</b> con cada acción marcada: minuto, parte, jugador, las coordenadas X e Y (de 0 a 100 y en metros), el tercio del campo y el carril. Sirve para llevarlo a <b>Power BI</b> u otra herramienta de análisis.",
        "Con el plan gratuito puedes marcar en el campo en <b>2 partidos al mes</b> (apuntar los datos sigue siendo gratis). Con Pro, sin límite.",
      ],
    },
    {
      t: "Exportar a Excel",
      p: [
        "En «Estadísticas», en el apartado Jugadores, pulsa <b>«Exportar a Excel»</b> (también está dentro de la ficha de cada jugador). Se crea un archivo <b>.xlsx</b> del equipo que tienes elegido que se abre en Excel, Google Sheets o Numbers.",
        "Tiene 5 hojas: <b>Jugadores</b> (totales de cada uno con su posición, minutos, goles, asistencias, robos, pérdidas, tiros, paradas, faltas, tarjetas y, si llevas el control de entrenamientos, su asistencia), <b>Partidos</b> (una fila por jugador y partido), <b>Acciones</b> (cada gol, asistencia, robo, pérdida, tiro, parada, falta, cambio y tarjeta con su <b>minuto</b> y su parte) <b>Equipo</b> (resultado y totales de cada partido) y <b>Mapa</b> (dónde fue cada acción marcada en el campo, con sus coordenadas X e Y).",
        "Lo que apuntas en el Directo se guarda con su minuto. Lo que pongas a mano después del partido sale en «Acciones» sin minuto.",
        "En el móvil se abre el menú de compartir: guárdalo en Archivos, mándalo por WhatsApp o por email a tu analista. Con el plan gratuito puedes exportar <b>2 veces al mes</b>; con Pro, sin límite.",
      ],
    },
    {
      t: "Convocatoria",
      p: [
        "En <b>Partidos</b>, pulsa «Convocatoria». Pon el <b>rival</b>, el <b>lugar</b>, el <b>día</b>, la <b>hora del partido</b> y la <b>hora de citación</b>, y marca a los convocados (con «Todos» los marcas de golpe). Si quieres, añade una nota, por ejemplo «equipación azul» o «traed la ficha».",
        "Abajo ves el mensaje ya escrito. «Enviar por WhatsApp» lo abre en WhatsApp para mandarlo al grupo; también puedes «Copiar el mensaje» y pegarlo donde quieras.",
        "La convocatoria se queda guardada en tu móvil y sale arriba en Partidos hasta que empieces una nueva. «Crear el partido con estos convocados» abre el partido con ellos ya marcados: solo te queda elegir titulares.",
        "Dentro de un partido también tienes el botón «Convocatoria», que coge los convocados de ese partido. La citación y el lugar se guardan en el partido y salen en la lista.",
        "En el plan gratuito puedes enviar <b>3 convocatorias al mes</b>; volver a mandar la misma no gasta otra. Con el plan Pro, ilimitadas.",
        "Si el lugar está en el mapa (mira «Campo en el mapa y cómo llegar»), el mensaje lleva también el enlace <b>«🧭 Cómo llegar»</b>.",
      ],
    },
    {
      t: "Campo en el mapa y cómo llegar",
      p: [
        "Al crear o editar un partido, en <b>«📍 Campo del partido»</b>, escribe el nombre del campo y el pueblo (por ejemplo «Campo Municipal de Armilla») o la dirección y pulsa <b>«🔎 Buscar en el mapa»</b>. Te salen los sitios que coinciden: toca el bueno.",
        "Sale un mapa pequeño con un <b>punto rojo</b>. Si no está justo en el campo, <b>toca en el mapa dónde está</b> y el punto se mueve ahí. Con ＋ y － acercas o alejas el mapa. «Quitar del mapa» deja solo el nombre.",
        "Si no lo encuentra, prueba con la calle y el pueblo, o busca algo que esté al lado y toca en el mapa dónde está el campo.",
        "<b>Si tu liga está conectada con la Federación Andaluza</b>, pulsa <b>«🏟️ Poner el campo de la federación»</b>: la app busca tu partido en su jornada (por el número de jornada o por la fecha), escribe el campo donde se juega, pone el rival si no lo tenías y lo busca en el mapa. Toca el bueno; si solo sale el pueblo, toca en el mapa dónde está el campo. Cuenta como un día de federación en el plan gratuito (4 al mes); con Pro, ilimitado.",
        "<b>«🧭 Cómo llegar»</b> abre Google Maps con la ruta hasta el campo (en iPhone y iPad también tienes Apple Maps).",
        "Lo mismo puedes hacer en la <b>convocatoria</b> («📍 Lugar») y en cada <b>entreno</b> («📍 Dónde entrenamos»).",
        "Lo ven tus jugadores y las familias: en el mensaje de WhatsApp de la convocatoria y del entreno (con el enlace «Cómo llegar»), en el <b>enlace del equipo</b> (con el mapa) y en el <b>enlace del directo</b>. En el Inicio, debajo de tu próximo partido, tienes también «Cómo llegar».",
        "Los campos que buscas se quedan en <b>«⭐ Mis campos»</b> (en este dispositivo): la próxima vez lo eliges con un toque. Quita uno con su ✕.",
        "Buscar y ver el mapa es gratis siempre. En el plan gratuito guardas <b>3 campos</b> en «Mis campos»; con Pro, todos los que quieras.",
        "Los mapas son de <b>OpenStreetMap</b>, un mapa libre hecho por voluntarios.",
      ],
    },
    {
      t: "Enlace del equipo",
      p: [
        "Arriba, junto a tus equipos, pulsa <b>«Enlace»</b> y luego «Crear el enlace del equipo». Mándalo al grupo de WhatsApp con «Enviar por WhatsApp» o «Copiar el enlace». Cada equipo tiene el suyo.",
        "Tus jugadores lo abren <b>sin crearse cuenta</b> (en el móvil o en el ordenador), eligen su nombre una vez y ven: la <b>convocatoria</b> del próximo partido (rival, día, hora, citación, lugar y convocados), los <b>próximos entrenos</b> con la hora, qué se va a trabajar y los ejercicios, y los <b>vídeos de las jugadas</b> para repasarlas antes del partido.",
        "En cada entreno y en el partido tienen los botones <b>«Voy»</b> y <b>«No puedo ir»</b> (con el motivo, por ejemplo «lesionado» o «examen»). Tú lo ves en el enlace («Quién va y quién no puede»), al <b>pasar lista</b> junto a cada jugador y en la <b>convocatoria</b>. El motivo solo lo ves tú.",
        "El enlace se pone al día solo cada vez que cambias la convocatoria o los entrenos desde tu móvil. Para que el partido salga, haz la convocatoria en «Partidos › Convocatoria».",
        "<b>Vídeos para el equipo</b>: en el enlace pulsa «Subir un vídeo» (máximo 50 MB cada uno), o en la pizarra › Vídeos abre uno y pulsa «Compartir con el equipo». Así puedes subir la jugada que preparas en el ordenador. Con la papelera lo quitas. Cada vídeo <b>se borra solo a los 30 días</b> (del enlace y del servidor); si lo quieres más tiempo, vuelve a subirlo.",
        "<b>Esfuerzo</b>: si tienes activado el control de entrenamientos, después de cada entreno o partido les sale «¿Cuánto te ha costado?» (del 1 al 10) y se suma solo a tu carga física. Desde aquí también creas el <b>enlace del preparador físico</b> (ver «Carga física»).",
        "Plan gratuito: los jugadores ven el próximo partido y los <b>2 próximos entrenos</b>, puedes compartir <b>2 vídeos</b> y anotan el esfuerzo de la última sesión. Con el plan Pro, todos los entrenos, vídeos ilimitados y el esfuerzo de los últimos 7 días.",
        "«Desactivar el enlace» lo borra: el enlace deja de funcionar y se quitan los avisos y los vídeos compartidos. Puedes crear otro cuando quieras.",
      ],
    },
    {
      t: "Partidos y alineaciones",
      p: [
        "Pulsa «+ Partido»: pon la fecha y el rival, marca convocados y titulares y elige la formación.",
        "<b>Jornada</b>: debajo del rival elige la <b>competición</b> (Liga, Copa, Torneo o Amistoso) y escribe la <b>jornada o la ronda</b> (por ejemplo «7» u «Octavos»). Es opcional. En un partido nuevo te propone sola la siguiente jornada de liga. La jornada sale en la lista de partidos, en el resumen, en la convocatoria, en el Directo, en el enlace de la familia, en la imagen de la alineación y en el Excel, y puedes buscar «jornada 7» con la lupa.",
        "Arrastra a cada jugador a su sitio en el campo.",
        "<b>Color de las fichas</b>: toca a un jugador del campo y, debajo, elige su color con las muestras o moviendo la barra de color (y la de claro u oscuro). «Poner este color a todo el equipo» pinta a todos igual y «Color normal» lo deja en verde (o en amarillo si es el portero); el portero no coge el color del equipo. El color sale también en la imagen para WhatsApp.",
        "Después del partido apunta los minutos, los goles y el resultado.",
        "En <b>Datos del partido</b> (al crear o editar un partido) eliges el <b>capitán</b> y el <b>portero</b>. El capitán lleva una «C» y el portero sale de otro color en el campo y en la imagen. Si no eliges portero, es el que pongas en la portería (POR).",
        "<b>Minuto de los goles</b>: si no llevaste el partido en el Directo, al editarlo escribe en «Minuto de los goles» los minutos de vuestros goles y de los del rival, separados por comas (por ejemplo 12, 34, 78). Sirven para «¿En qué minutos marcamos?» y para los goles encajados de cada portero, en Estadísticas. Con el Directo se apuntan solos.",
        "En «Datos del partido» también están los <b>minutos por parte</b> de ese partido (salen de la categoría o del Directo). «Calcular minutos» los usa.",
        "Ahí mismo apuntas los <b>cambios</b> (minuto, quién sale y quién entra, con su dorsal) y las <b>tarjetas</b> amarillas y rojas. «Calcular minutos» rellena los minutos de cada jugador con los titulares, los cambios y las expulsiones.",
        "Más abajo está el apartado del <b>rival</b>: sus cambios (dorsal que sale y dorsal que entra) y sus tarjetas (dorsal y nombre opcional), cada uno con su minuto.",
        "Los cambios y tarjetas que apuntes en el Directo aparecen solos aquí. Si el partido va con <b>ventanas de cambios</b>, debajo de los cambios ves cuántas ventanas has usado en cada parte (los cambios del mismo minuto cuentan como una sola ventana) y puedes quitarlas o ponerlas con la casilla. Las tarjetas de cada jugador salen en su ficha de Plantilla y en Estadísticas.",
        "En <b>Estadísticas de cada jugador</b> tienes una tabla con los robos, pérdidas, tiros a puerta, tiros fuera, paradas, asistencias y faltas de cada convocado (desliza a los lados si no cabe). Se rellena sola desde el Directo y puedes corregirla o apuntarla a mano después del partido. Debajo están las <b>faltas acumuladas</b> de cada parte y, en el apartado del rival, sus <b>tiros</b>.",
        "Puedes sacar una imagen de la alineación para mandarla por WhatsApp.",
        "<b>Ver un partido terminado sin editarlo</b>: en «Partidos», debajo de cada partido, pulsa «Ver resumen y estadísticas». Ves el resultado, los goles (con su minuto si usaste el Directo), los <b>minutos que ha jugado cada uno</b> (★ = titular), las tarjetas, los cambios, las estadísticas de cada jugador y lo del rival. Para cambiar algo, «Editar el partido» o el lápiz.",
        "<b>Compartir el resumen con quien no tiene la app</b> (un segundo entrenador, el coordinador, la familia): dentro del resumen pulsa «Enviar por WhatsApp» (le llega como mensaje), «Imagen del resumen» (una imagen con el marcador y los minutos) o «Copiar el texto». Así se queda guardado en el chat y lleváis el registro de todos los partidos.",
        "<b>Resumen de la temporada</b>: en «Partidos» (arriba de la lista) o en «Estadísticas › Resultados». Es un mensaje con todos los partidos y sus resultados y los partidos, minutos, goles y tarjetas de cada jugador, listo para mandar por WhatsApp.",
        "<b>Resumen de cada jugador</b>: dentro del resumen del partido, en «Resumen de cada jugador», toca un nombre y verás solo lo suyo en ese partido (minutos, goles, asistencias, tiros, robos, pérdidas, tarjetas y su mapa de calor). Con «Enviar por WhatsApp» o «Imagen del jugador» se lo mandas a su familia.",
        "Ver los resúmenes es gratis siempre. Con el plan gratuito puedes <b>compartir 3 resúmenes al mes</b> (cada partido cuenta una vez aunque lo mandes varias veces) y <b>3 resúmenes de jugador</b> (cada jugador de cada partido cuenta una vez); con Pro, ilimitados.",
      ],
    },
    {
      t: "Clasificación de la liga",
      p: [
        "En <b>Partidos</b> (o en la tarjeta «Liga» del Inicio) toca <b>«🏆 Clasificación de la liga»</b> para ver cómo van todos los equipos de tu liga y en qué puesto vais. Tu equipo sale marcado en verde.",
        "Primero pulsa <b>«Guardar el enlace de mi liga»</b> y pega la dirección de la clasificación de tu grupo en la web de tu federación. Después, cada jornada, pulsa <b>«Abrir la web de mi liga»</b>.",
        "<b>Pegar la clasificación</b>: en la web de la federación mantén el dedo sobre el primer equipo, arrastra hasta el último y pulsa «Copiar» (en el ordenador, selecciona la tabla y Ctrl + C). Vuelve a la app, pégala en el recuadro y pulsa «Leer»: te enseña los equipos con sus puntos, partidos y goles para que lo revises, y pulsas «Guardar».",
        "<b>Pegar los resultados de una jornada</b>: igual, pero con los resultados (por ejemplo «CD Norte 2 - 1 UD Sur») y el número de jornada. Si no hay tabla pegada, la app calcula la clasificación con los resultados (3 puntos por victoria y 1 por empate).",
        "<b>Apuntar un resultado a mano</b>: elige la jornada, el local, el visitante y los goles. Tus partidos de liga con resultado y número de jornada se suman solos.",
        "<b>Si juegas en Andalucía</b>, pulsa <b>«Conectar con la Federación Andaluza»</b> y elige tu delegación (por ejemplo Granada). Lo más fácil es <b>«🔎 Buscar mi equipo»</b>: escribe el nombre de tu equipo (el del club o el pueblo, por ejemplo «Valderrubio»), comprueba la categoría y pulsa «Buscar mi equipo»; la app mira en todas las competiciones de tu categoría y te enseña en qué competición y grupo estáis. Tócalo y queda conectado. Si prefieres elegirlo tú, escribe tu categoría en «Buscar la competición» (por ejemplo «prebenjamín») para ver solo las suyas, elige la competición y el grupo y pulsa «Conectar». Si la web de la federación está fallando, la app te lo dice y con «Volver a probar» lo intentas otra vez. La clasificación y los resultados de la última jornada se ponen solos y se actualizan cada vez que abres la clasificación (si han pasado 3 horas) o con «Actualizar ahora». Con «Desconectar» dejas de leerla.",
        "En cada partido, <b>«🏟️ Poner el campo de la federación»</b> (en «📍 Campo del partido») escribe solo el campo donde se juega según la federación y lo pone en el mapa.",
        "Con la liga de Andalucía conectada, en <b>«Ver jornada»</b> eliges cualquier jornada, pasada o futura, y ves sus partidos con el resultado, la fecha, la hora, el campo y si se ha jugado. Las actas solo están en la web de la Federación Andaluza (hay un enlace). Ver otra jornada cuenta como un día de federación en el plan gratuito.",
        "Si la app no reconoce tu equipo, elígelo en «Mi equipo en la tabla». Con «Enviar la clasificación por WhatsApp» la mandas al grupo de las familias.",
        "Ver la clasificación y apuntar resultados a mano es gratis siempre. Plan gratuito: pegar la tabla o los resultados, o actualizar desde la Federación Andaluza, <b>4 días al mes</b>. Con Pro, ilimitado.",
      ],
    },
    {
      t: "Directo",
      p: [
        "En «Partidos», pulsa el botón de directo de un partido: llevas el marcador, el minuto y los goleadores en vivo.",
        "<b>El reloj</b>: «Empezar partido», «Pausar» / «Reanudar», «Descanso», «Empezar 2ª parte» y «Terminar partido». Con «−1'» y «+1'» corriges el minuto. <b>«↺ Reiniciar reloj»</b> lo deja otra vez en «Sin empezar» (0'), por ejemplo después de un partido de prueba; los goles y lo apuntado se quedan (los quitas con la ✕ si quieres).",
        "<b>Cambios</b>: pulsa «🔄 Cambio» y marca a <b>todos los que salen</b> y a <b>todos los que entran</b> a la vez (salen con su dorsal). Van por parejas en el orden en que los toques: el 1º que sale por el 1º que entra, el 2º por el 2º… Abajo ves las parejas y pulsas «Hacer 2 cambios» (o los que sean). Si sale uno y no entra nadie (por una lesión sin cambios), márcalo solo a él. Toca otra vez a un jugador para desmarcarlo. <b>Tarjetas</b>: pulsa «Amarilla» o «Roja» y elige al jugador. La segunda amarilla cuenta como expulsión. Con la ✕ quitas un gol, cambio o tarjeta apuntado por error.",
        "<b>Ventanas de cambios</b>: desde <b>juvenil en fútbol 11</b> (categoría Juvenil o Senior) se juega con <b>3 ventanas de cambios por parte</b> y en cada ventana cambias a los jugadores que quieras. En el Directo te salen las ventanas de la 1ª y la 2ª parte: toca la que toca («Ventana 1», «Ventana 2»…) o «🔄 Cambio», marca a los que salen y a los que entran y listo, esa ventana queda hecha con sus cambios. En la <b>penúltima</b> te avisa de que después solo te queda una, y en la <b>última</b> te avisa de que metas en ella todos los cambios que quieras hacer. Si ya no te quedan y apuntas otro, te pregunta antes.",
        "<b>Cambios del descanso</b>: no gastan ventana. Entre la 1ª y la 2ª parte tienes la fila «Descanso»: durante el descanso pulsa «🔄 Cambio» o «+ Cambio del descanso», y si se te olvidó apuntarlos, también puedes hacerlo ya en la 2ª parte con «+ Cambio del descanso». Se guardan con el minuto del descanso y en la lista salen como «Desc.».",
        "<b>En diferido</b>: si no pudiste apuntar los cambios durante el partido, pulsa «Terminar partido» y luego, en la fila de cada parte, toca la ventana que quieras («apuntar»). Pon el minuto, marca los que salen y los que entran y listo. Los del descanso, con «+ Cambio del descanso». Los minutos de cada jugador se recalculan solos.",
        "Las ventanas se activan solas con la categoría Juvenil o Senior en fútbol 11. En cualquier otro partido (fútbol 7 o fútbol 11 de otra categoría) puedes ponerlas o quitarlas con la casilla «Ventanas de cambios (3 por parte)». En fútbol sala no salen, porque los cambios son libres. Gratis: control de ventanas en 3 partidos al mes; con Pro, ilimitado. Cambiar a varios jugadores a la vez es gratis siempre.",
        "<b>Del rival</b>: al pulsar «🔄 Cambio», «Amarilla» o «Roja», elige arriba el nombre del rival. Pon el dorsal (en las tarjetas, también el nombre si quieres) y pulsa «Apuntar». Salen marcados con el nombre del rival.",
        "Los <b>minutos por parte</b> salen de la categoría del equipo. Si un día se juega con otra duración, cámbialos antes de pulsar «Empezar partido».",
        "Debajo eliges el <b>capitán</b> y el <b>portero</b>. Al pulsar «Terminar partido», los minutos de cada jugador se calculan solos con los cambios.",
        "<b>Estadísticas en directo</b>: elige arriba qué quieres apuntar (<b>Robo</b>, <b>Pérdida</b>, <b>Tiro a puerta</b>, <b>Tiro fuera</b>, <b>Parada</b>, <b>Asistencia</b> o <b>Falta</b>) y toca al jugador. El número de cada jugador sube al momento. Primero salen los que están en el campo y debajo el banquillo.",
        "<b>Faltas acumuladas</b>: cada «Falta» de un jugador tuyo y cada «Falta del rival» suman a las faltas de esa parte, que salen debajo del reloj (también en el enlace para la familia). En <b>fútbol sala</b>, al llegar a 5 faltas en una parte se pone en rojo y te avisa de que la siguiente es <b>doble penalti</b>. En la 2ª parte empiezan de cero.",
        "«Tiro del rival» cuenta sus tiros. Si te equivocas, «↶ Deshacer» quita lo último que apuntaste. Debajo tienes el resumen del partido: robos, pérdidas, tiros y faltas de los dos equipos.",
        "Con «Compartir enlace» mandas un enlace para que la familia siga el partido sin tener cuenta: ve el marcador, el minuto, los goles, los cambios, las tarjetas y las faltas acumuladas. Las estadísticas de cada jugador solo las ves tú. Con «Desactivar enlace» deja de funcionar.",
        "<b>Cámara externa (YouTube, Veo, XbotGo…)</b>: si grabas el partido con otra cámara (por ejemplo un soporte <b>XbotGo</b> con su app, que usa la cámara del móvil, o una <b>Veo</b>), emítelo a <b>YouTube</b> (mejor en «Oculto», para que solo lo vea quien tenga el enlace) y copia el enlace del directo de YouTube («Compartir › Copiar enlace»). En el Directo, en <b>«📺 Cámara externa»</b>, pégalo y pulsa <b>«Poner el vídeo»</b>. Quien abra el enlace del directo ve ese vídeo de YouTube <b>justo debajo del marcador</b>, que se queda arriba al bajar. Tú (o el anotador) sigues llevando el marcador, los goles y las estadísticas en esta app. Otros enlaces, como el de Veo, salen como un botón «▶ Ver el vídeo». Con «Cambiar el enlace» o «Quitar el vídeo» lo cambias cuando quieras. El vídeo de YouTube va unos segundos por detrás del marcador. Plan gratuito: <b>2 partidos o entrenos al mes</b> (cada uno cuenta una vez); con Pro, ilimitado.",
        "«Cámara: grabar el partido» graba vídeo con el marcador y el minuto dentro. Pon el móvil en horizontal. El vídeo se guarda solo en tu móvil. Grabar es gratis.",
        "«Emitir» envía el vídeo en vivo a quien tenga el enlace del directo (plan Pro). Puedes emitir y grabar a la vez.",
        "El vídeo en vivo lo pueden ver hasta <b>25 personas a la vez</b> en cada partido. Si ya hay 25, los demás siguen viendo el marcador y los goles, y el vídeo les entra solo en cuanto alguien lo deja de ver. El marcador no tiene límite.",
        "Consejo: para y guarda en el descanso, así los archivos son más pequeños.",
        "<b>Grabar con el móvil en el trípode</b>: mientras la cámara está abierta, la pantalla se queda encendida sola y el móvil no se bloquea (también en iPhone y iPad antiguos), <b>también antes de darle a grabar</b>: puedes dejarlo en el trípode con la cámara abierta esperando a que el anotador empiece a grabar. Arriba de los botones lo ves: «🔆 Pantalla encendida». Si sale «👆 Toca la pantalla una vez», tócala (en algunos iPhone hace falta un toque para que no se apague). No bloquees tú el móvil ni salgas de la app mientras grabas, porque el móvil corta la cámara. Si la cámara se corta, la app la vuelve a abrir sola y la grabación sigue.",
        "<b>Si aun así se apaga la pantalla</b> (emitiendo o grabando): en iPhone y iPad ve a Ajustes › Pantalla y brillo › Bloqueo automático y pon «Nunca» durante el partido, y quita el Modo de bajo consumo, que bloquea el iPhone a los 30 segundos. En Android, Ajustes › Pantalla › Tiempo de espera de la pantalla al máximo y sin ahorro de batería. Si ya la tenías abierta, cierra la app del todo y vuelve a abrirla para tener la última versión.",
        "<b>Imagen de lado</b>: si pones el móvil en horizontal con la rotación bloqueada, la app endereza la imagen sola (botón «🔄 Imagen: Automática»), así la familia y la grabación ven el campo derecho. Si aun así sale girada, toca ese botón para elegir «Girada ↶», «Girada ↷» o «Sin girar»; la app lo recuerda.",
        "<b>🎯 Seguir la jugada (estilo Veo)</b>: en la cámara, toca <b>«🎯 Seguir la jugada»</b>. Pon el móvil <b>quieto en el trípode</b>, lo más alto posible y en el centro de la banda, viendo <b>todo el campo</b> (si tu móvil tiene la cámara <b>0,5x</b> o gran angular, la app intenta ponerla sola). La app mira en el propio móvil dónde se mueven los jugadores y el balón y <b>se acerca y mueve la imagen sola</b> hacia la jugada, suave, como si hubiera un cámara. Lo que ves en la pantalla es lo que se graba y lo que ve la familia en el directo. Si nadie se mueve, se queda quieta; si mueves el móvil, espera a que se quede quieto. <b>No se va detrás de la gente que pasa pegada a la cámara</b> (entrenador, público) y solo cambia de lado si la jugada se ha ido de verdad, así que tarda un segundo en girar: es a propósito, para no ir y venir. Ponlo algo separado del banquillo, viendo las dos porterías. Con <b>«🔍 Encuadre»</b> eliges cuánto se acerca: <b>Abierto</b> (el normal: se ve más campo y el balón), <b>Medio</b> o <b>Cerrado</b> (acerca más, pero se ve menos campo y algo menos nítido); la app lo recuerda. Cuando la jugada se va hacia un lado, la imagen llega hasta esa portería. Se quita tocando otra vez el botón. No hace falta internet ni soporte motorizado. En móviles o iPad antiguos mira menos veces por segundo y, si van muy justos, se quita sola y avisa. Plan gratuito: <b>2 partidos o entrenos al mes</b>; con Pro, ilimitado.",
        "<b>Cuántos te siguen</b>: en el Directo, debajo del marcador (y en la cámara), ves cuántas personas tienen abierto ahora el enlace del directo, por ejemplo «👁 12 personas están viendo el directo ahora». Cuenta a todos los que lo miran, con vídeo o solo el marcador, y se actualiza cada 15 segundos. Quien sigue el partido desde el enlace también ve cuántos son. Gratis para todos.",
        "<b>La familia en el enlace del directo</b>: mientras ven el vídeo, su pantalla tampoco se apaga. Si giran el móvil, el vídeo se pone en grande en toda la pantalla, con el marcador dentro. Si se les corta la conexión, el vídeo vuelve solo.",
        "<b>Si te llaman mientras grabas o emites</b>: no se corta nada. La grabación y el vídeo en directo siguen; mientras dura la llamada la cámara o el sonido pueden quedarse en pausa y sale el aviso «Cámara o sonido en pausa», y la familia ve «Pausa» con el marcador al día. Tu conversación no se graba ni se oye en el directo. Al colgar, la cámara y el sonido vuelven solos (no cierres la cámara). Si contestas y sales de la app, vuelve a ella al colgar. <b>Avisos del móvil</b> (por ejemplo el de batería baja al 20 % en iPhone, o una alarma): cortan un momento el micrófono, pero la grabación sigue; ese momento queda en silencio y el sonido vuelve solo en el mismo vídeo. Para un partido entero, conecta el móvil a una batería externa. Para que no te interrumpan, pon el móvil en modo «No molestar» o en modo avión con wifi durante el partido (en modo avión solo puedes emitir con wifi).",
        "Grabar vídeo gasta mucha batería y calienta el móvil. Para un partido entero, conéctalo a una <b>batería externa</b> o al cargador, quita el <b>ahorro de batería</b>, baja el brillo y no lo dejes al sol: si se calienta demasiado o se queda sin batería, el móvil se puede apagar solo.",
        "<b>Enlaces antes del partido</b>: no hace falta esperar a estar en el campo. En «Partidos», debajo de un partido que aún no se ha jugado, pulsa <b>«Preparar enlaces del directo»</b> (o, al editar el partido, «Enlaces del directo»). Ahí mandas por WhatsApp el <b>enlace para la familia</b> y creas y mandas el <b>enlace del anotador</b>. Son los mismos enlaces del Directo: cuando pulses «Empezar partido» se ponen en marcha solos, sin mandar nada más. Si cambias el rival o los convocados, el anotador los ve al momento.",
        "Si prefieres mandarlo todo junto, en la <b>Convocatoria</b> (la tarjeta «Ver y enviar» de «Partidos» o «Editar partido › Convocatoria») marca <b>«Añadir el enlace del directo»</b> y el enlace va al final del mensaje. Sale cuando el partido ya está guardado con el mismo día (y rival) que la convocatoria.",
        "Con el plan gratuito puedes preparar los enlaces antes del partido en <b>3 partidos al mes</b> (cada partido cuenta una vez); con Pro, ilimitado. El enlace del directo lo tienes siempre gratis dentro del Directo.",
        "<b>Anotador</b>: si tú grabas o estás dirigiendo, otra persona (el delegado, un padre…) puede apuntarlo todo desde su móvil. En el Directo pulsa «Crear enlace de anotador» y mándaselo con «Enviar al anotador». No necesita cuenta.",
        "El anotador tiene botones grandes: <b>«⚽ Gol nuestro»</b> (elige quién ha marcado), <b>«⚽ Gol rival»</b>, <b>«Falta nuestra»</b> y <b>«Falta del rival»</b> (en fútbol sala avisa del doble penalti), <b>«🔄 Cambio»</b> (quién sale y quién entra), <b>«Amarilla»</b> y <b>«Roja»</b>, de tu equipo o del rival (del rival, con el dorsal). El <b>minuto se pone solo</b> con tu reloj del partido.",
        "<b>Tiros desde el anotador</b>: también tiene <b>«🎯 Tiro a puerta»</b> y <b>«Tiro fuera»</b> (elige quién ha tirado; primero salen los que están en el campo) y <b>«Tiro del rival»</b>. En tu Directo se suman solos a las estadísticas de cada jugador y a los tiros del rival, y salen en el resumen, en su ficha y en el Excel. Si el anotador quita un tiro con la ✕, se resta. Plan gratuito: tiros desde el anotador en <b>2 partidos al mes</b> (el resto del anotador sigue igual y tú los puedes apuntar en tu Directo siempre). Con Pro, ilimitado.",
        "<b>El anotador también lleva el reloj</b>: en su enlace tiene «Empezar partido», «Pausar» / «Reanudar», «Descanso», «Empezar 2ª parte» y «Terminar partido». El reloj es el mismo para los dos: lo que toque el anotador te sale al momento en tu Directo, y tú también puedes seguir tocándolo. Si lo tocáis los dos a la vez, vale lo que hagas tú.",
        "<b>Móvil en el trípode, el anotador abre la cámara</b>: en el Directo (con el enlace del anotador ya creado), pulsa <b>«📱 Dejar en el trípode: el anotador abre la cámara»</b>. La primera vez el móvil te pide permiso para la cámara y el micro: pulsa «Permitir». Sale una pantalla negra «Esperando al anotador…» con la pantalla siempre encendida y la cámara todavía cerrada (así no gasta batería ni se calienta). Cuando empiece el partido, el anotador pulsa en su enlace <b>«🎥 Abrir la cámara»</b> o <b>«🎥 Abrir y emitir para la familia»</b> y en unos segundos se abre sola. Después, desde su enlace, también puede <b>«📡 Emitir para la familia»</b> o «Cortar el directo» (emitir es del plan Pro del entrenador). Si quieres abrirla tú, «🎥 Abrir la cámara ya»; para dejarlo, «Salir».",
        "<b>El anotador también lleva la grabación</b>: con la cámara abierta en el móvil que graba (Directo › «Cámara: grabar el partido»), en el enlace del anotador sale «Grabación» con <b>«● Empezar a grabar»</b>, <b>«⏸ Pausar grabación»</b> y <b>«▶ Reanudar grabación»</b> y <b>«■ Parar grabación»</b>. El móvil que graba lo hace solo en unos segundos y el anotador ve si está grabando o en pausa. Al pausar y reanudar sigue siendo un solo vídeo, sin el rato de la pausa. En el móvil que graba también tienes «⏸ Pausar» y «▶ Reanudar». <b>Guardar el vídeo se hace siempre en el móvil que graba</b> (el anotador no puede): cuando el anotador pulsa «■ Parar grabación», en el móvil del trípode sale «Guardar en Fotos» (iPhone) o «Guardar en el móvil». Si a la vez emites el directo para la familia (Pro), lo que se graba se queda igualmente guardado en ese móvil. Va con el anotador (plan gratuito: 3 partidos al mes; con Pro, ilimitado).",
        "<b>📐 Lente 0,5x o 1x</b>: en la cámara, el botón <b>«📐 Lente»</b> cambia entre la <b>1x</b> (la normal del móvil) y la <b>0,5x</b> (gran angular, más campo). Con el móvil fijo en el centro de la banda, en 0,5x deberían entrar las dos porterías. Se puede cambiar también mientras grabas o emites, sin cortar el vídeo. En Android usa el zoom de la cámara; en iPhone, la cámara ultra gran angular. El anotador también la cambia desde su enlace, en «Grabación» (botones «1x» y «0,5x (más campo)»), sin tocar el móvil del trípode. Si tu móvil no la tiene o no deja usarla desde la app, te avisa. Con «🎯 Seguir la jugada» la 0,5x se pone sola. Plan gratuito: <b>0,5x en 3 partidos o entrenos al mes</b> (la 1x siempre gratis); con Pro, ilimitado y se queda puesta para la próxima vez.",
        "<b>«🎯 Seguir la jugada» desde el anotador</b>: con la cámara abierta en el móvil que graba, en «Grabación» del enlace del anotador sale <b>«🎯 Seguir la jugada»</b>. Al pulsarlo, en unos segundos el móvil que graba empieza a acercar la imagen sola a donde están el balón y los jugadores; con <b>«Ver todo el campo»</b> lo quita. El anotador ve en todo momento si está puesto. Con el seguimiento puesto, también elige el <b>«🔍 Encuadre»</b>: «Abierto» (se ve más campo), «Medio» o «Cerrado» (acerca más); el móvil que graba lo cambia en unos segundos. También se puede poner o quitar en el propio móvil que graba. Cuenta para los 2 partidos o entrenos al mes del plan gratuito de «Seguir la jugada» del entrenador; con Pro, ilimitado.",
        "<b>Guardar el vídeo en iPhone o iPad</b>: al parar, pulsa <b>«Guardar en Fotos»</b> y elige <b>«Guardar vídeo»</b>: así sale en la galería. «Guardar en Archivos» lo descarga a la app <b>Archivos › Descargas</b> (no a Fotos), y solo si en el aviso de Safari pulsas «Descargar». No cierres la cámara ni pulses «Grabar otro trozo» hasta tenerlo guardado. Si un vídeo está en Archivos, ábrelo allí y con el botón de compartir elige «Guardar vídeo» para pasarlo a Fotos.",
        "<b>No hace falta que tengas la app abierta</b>: si el anotador empieza, apunta y termina el partido él solo, al abrir la app el partido ya sale con el resultado, los goleadores, los cambios, las tarjetas y los minutos de cada jugador. Si la tienes abierta en otra pantalla (Inicio, Partidos…), se pone al día sola en unos segundos.",
        "En el <b>descanso</b>, el anotador apunta los cambios con «🔄 Cambio del descanso» y no gastan ventana. Si se le olvidó, en la 2ª parte tiene el botón «🔄 Cambio del descanso (no gasta ventana)».",
        "En tu móvil el marcador, los goleadores y el marcador del vídeo se actualizan solos en unos segundos, y todo se guarda en el partido y en las estadísticas. El anotador puede quitar con la ✕ lo que haya apuntado él. Con «Quitar el anotador» su enlace deja de funcionar. Con el plan gratuito, el anotador se puede usar en 3 partidos al mes; con Pro, sin límite.",
        "<b>Sin cobertura en el campo</b>: la sesión ya no se cierra sola. Si se pierde la conexión, arriba sale «Sin conexión con tu cuenta»; sigue apuntando con normalidad y, en cuanto vuelva la cobertura, se guarda todo solo. Si el móvil cierra la app (por ejemplo al usar la cámara), al abrirla otra vez vuelves directamente al directo del partido.",
      ],
    },
    {
      t: "Control de entrenamientos",
      p: [
        "Es opcional: actívalo en «Mi cuenta › Activar el control de entrenamientos». Aparece la pestaña <b>Entrenos</b> abajo.",
        "Verás un calendario del mes. Toca un día y pulsa «Crear entrenamiento este día» (o «+ Entreno»). Con las flechas cambias de mes.",
        "Pasa lista con los jugadores de tu plantilla: <b>✓</b> vino, <b>🕒</b> llegó tarde, <b>✗</b> faltó y <b>J</b> falta justificada. Llegar tarde cuenta como que vino, pero se apunta aparte para que lo veas. Se guarda solo. «Todos vinieron» los marca a todos de una vez.",
        "Si falta alguien en la lista, pulsa «Añadir jugador» y escribe su nombre: queda en tu plantilla.",
        "Puedes apuntar la hora y <b>qué vais a trabajar</b> (por ejemplo, «juego de 4, defensa con cambio, activación»). Cada día del calendario sale de un color según la asistencia.",
        "<b>Enviar el entreno a los jugadores</b>: prepara el entreno antes (qué vais a trabajar, los ejercicios con su explicación y el circuito) y pulsa «Enviar el entreno a los jugadores». Te sale el mensaje escrito para mandarlo por WhatsApp al grupo, así llegan sabiendo lo que se va a hacer y pierdes menos tiempo explicando. Gratis: 3 envíos al mes; con Pro, ilimitados.",
        "<b>Grabar el entreno</b>: toca un día y pulsa «Grabar el entreno». Se abre la cámara; pulsa «● Grabar» y luego «Parar». Con «Guardar en el móvil» o «Compartir / Guardar en galería» el vídeo se queda en tu móvil (no se sube a internet). El vídeo lleva el nombre del equipo y la fecha. Grabar es gratis. Mientras la cámara está abierta la pantalla no se apaga; si grabas mucho rato, conecta el móvil al cargador. Si te llaman mientras grabas, la grabación sigue y la cámara vuelve sola al colgar.",
        "<b>🎯 Seguir la jugada en el entreno</b>: con la cámara abierta («Grabar el entreno» o «📡 Emitir en directo»), toca «🎯 Seguir la jugada» y la imagen se acerca sola a donde están jugando, por ejemplo en un partidillo. Cuenta para los 2 partidos o entrenos al mes del plan gratuito; con Pro, ilimitado.",
        "<b>Emitir el entreno en directo</b>: toca un día y pulsa «📡 Emitir en directo». Se abre la cámara. Pulsa «Enviar el enlace» para mandarlo por WhatsApp a las familias, al cuerpo técnico o al coordinador, y «📡 Emitir en directo» cuando vayas a empezar: lo ven en vivo desde el enlace, sin cuenta. Arriba ves cuántas personas lo están viendo; con «Cortar» paras la emisión. Puedes emitir y grabar a la vez. El enlace es el mismo todo el día. Plan gratuito: 2 entrenos en directo al mes (emitir varias veces el mismo día cuenta como uno); con Pro, ilimitados. Hasta 25 personas a la vez pueden ver el vídeo.",
        "<b>Cámara externa en el entreno</b>: si emites el entreno con otra cámara a YouTube (por ejemplo con XbotGo), pulsa <b>«📺 Cámara externa»</b>, pega el enlace de YouTube y pulsa «Poner el vídeo». Quien abra el enlace del entreno de hoy (el mismo de «📡 Emitir en directo») lo ve ahí. Con «Enviar el enlace» lo mandas por WhatsApp. Cuenta para los 2 partidos o entrenos al mes con cámara externa del plan gratuito; con Pro, ilimitado.",
        "Abajo tienes la <b>asistencia por jugador</b>: cuántas veces ha venido (y cuántas llegó tarde), faltado o justificado, y su porcentaje.",
        "Cada equipo tiene sus propios entrenamientos. En el plan gratuito puedes guardar hasta 5 entrenamientos por modalidad; con el plan Pro, ilimitados.",
        "Si lo desactivas, la pestaña se oculta pero tus entrenamientos no se borran.",
      ],
    },
    {
      t: "Circuitos de fuerza y coordinación",
      p: [
        "Están en la pestaña <b>Entrenos</b>. Toca un día con entrenamiento y pulsa «Añadir circuito de fuerza o coordinación».",
        "Puedes empezar con una <b>plantilla</b> (fuerza básica, coordinación con escalera y conos, velocidad y reacción, prevención de lesiones, calentamiento con balón, fuerza de tren inferior y las de prevención y arrancada de tu modalidad) y luego cambiarla a tu gusto.",
        "Escribe el tiempo de <b>trabajo</b> de cada ejercicio, el <b>descanso</b> y la pausa entre series en <b>minutos y segundos</b>, el que tú quieras (por ejemplo 0 min 45 s o 2 min 30 s; hasta 30 min por ejercicio), y elige cuántas <b>series</b>. La app te dice cuánto dura el circuito.",
        "Si un ejercicio necesita <b>otro tiempo</b>, escríbelo en su ⏱ Tiempo, debajo del ejercicio. Si lo dejas vacío usa el tiempo general. «Usar el general» le quita el tiempo propio.",
        "«Ejercicio de la biblioteca»: hay 70 ejercicios con su dibujo y cómo se hacen, por tipos: fuerza, core, coordinación, velocidad, calentamiento, <b>prevención de lesiones</b> y <b>arrancada</b>. Todos con el peso del cuerpo, una goma o un compañero, aptos para fútbol base.",
        "<b>Prevención de lesiones</b> (rodilla, cuádriceps, aductores, isquios y tobillo) y <b>Arrancada</b> (salir más rápido): cada ejercicio dice qué zona trabaja y para qué modalidad es, y solo te salen los de la modalidad en la que estás. En <b>fútbol sala</b>, salidas de 3-5 m, frenadas, cambios de dirección y aductores; en <b>fútbol 11</b>, aceleraciones de 10 a 30 m, sprints repetidos e isquios; en <b>fútbol 7</b>, una mezcla de los dos. Hay también plantillas de cada modalidad: «Prevención…» y «Arrancada…».",
        "Plan gratuito: los ejercicios de prevención y arrancada marcados <b>TOP</b> (5 de prevención y 4 de arrancada) y la plantilla de prevención de tu modalidad. Con el <b>plan Pro</b>, los 30 y todas las plantillas (arrancada de cada modalidad y fuerza de tren inferior).",
        "«Ejercicio propio»: escribe uno tuyo con su explicación. Con las flechas cambias el orden y con la ✗ lo quitas.",
        "Pulsa <b>▶ Iniciar</b> en el campo: sale un cronómetro grande que pita al empezar cada ejercicio y en los 3 últimos segundos, y te dice qué ejercicio viene después. Tienes Pausa, Atrás y Saltar. La pantalla no se apaga mientras corre.",
        "Marca «Guardar también en Mis circuitos» para reutilizarlo otro día. Abajo, en <b>Circuitos</b>, tienes tus circuitos guardados y la biblioteca de ejercicios.",
        "En el plan gratuito puedes guardar 3 circuitos en «Mis circuitos»; con el plan Pro, todos los que quieras. Poner un circuito en un entreno siempre es gratis.",
        "Consejo: con los más pequeños, menos tiempo de trabajo y más descanso.",
      ],
    },
    {
      t: "Ejercicios del entreno",
      p: [
        "Para ejercicios que no son de ningún circuito: un rondo, un partidillo, una finalización, un trabajo táctico…",
        "En la pestaña <b>Entrenos</b>, toca un día con entrenamiento y pulsa <b>«Añadir ejercicio»</b> (está debajo de «Añadir circuito de fuerza o coordinación»).",
        "Escribe el <b>nombre</b>, cómo se hace (opcional) y su <b>tiempo</b> en minutos y segundos, el que tú quieras, sin límite. La app te dice cuánto suman todos.",
        "Con <b>▶</b> sale el cronómetro grande de ese ejercicio, el mismo de los circuitos: pita al empezar y en los 3 últimos segundos.",
        "<b>Fase del juego</b> (opcional): al añadir o editar un ejercicio, marca de qué fase es: <b>Ataque</b> (ataque organizado o contraataque), <b>Defensa</b> (defensa organizada o reorganización defensiva) o <b>ABP</b> (acciones a balón parado). Toca otra vez para quitarla. Sale en el ejercicio y en el mensaje del entreno.",
        "<b>Fases del juego</b>: en Entrenos, debajo de «Carga física», ves los minutos de esta semana en cada fase y su carga (minutos × esfuerzo medio del entreno), para no olvidarte de ninguna. Gratis la semana actual; con el plan Pro, las 6 últimas semanas y el reparto en %. El contraataque es la transición defensa-ataque y la reorganización defensiva, la de ataque-defensa.",
        "Con «Editar» lo cambias y con la ✗ lo quitas. En el plan gratuito puedes poner 3 ejercicios en cada entreno y guardar 5 en «Mis ejercicios»; con el plan Pro, sin límite.",
        "<b>Mis ejercicios</b>: marca «Guardar también en Mis ejercicios» y el ejercicio queda guardado para otros días. Al pulsar «Añadir ejercicio» te salen arriba: toca uno y se pone en el entreno con su tiempo. Con la papelera lo borras de «Mis ejercicios» (los entrenos que ya lo tienen lo conservan). Si guardas otro con el mismo nombre, se actualiza.",
      ],
    },
    {
      t: "Carga física",
      p: [
        "Está en la pestaña <b>Entrenos</b>, en el apartado <b>Carga física</b>. Mide cuánto ha trabajado cada jugador: <b>esfuerzo (del 1 al 10) × minutos</b>.",
        "Al terminar el entreno, pregunta a cada jugador: «¿cuánto te ha costado, del 1 al 10?». Toca el día, pulsa «Anotar esfuerzo (1-10)», pon los minutos que ha durado y marca el número de cada uno. «Poner a todos» rellena a todos con el mismo número y luego cambias a quien haga falta.",
        "Solo salen los que has marcado como que <b>vinieron</b>. Si aún no has pasado lista, salen todos.",
        "Partidos: en «Carga física» salen los partidos de las últimas 3 semanas sin esfuerzo anotado. Tócalo y marca el esfuerzo; los minutos de cada jugador ya los pone la app.",
        "<b>Que lo anoten ellos</b>: con el <b>enlace del equipo</b> (botón «Enlace», arriba), al terminar cada entreno o partido a cada jugador le sale «¿Cuánto te ha costado?» y toca un número del 1 al 10, sin app ni cuenta. Solo pueden los que vinieron al entreno (si has pasado lista) o los que jugaron el partido. Se suma solo a tu carga física con un 📱; al pulsar «Revisar» ves lo que ha puesto cada uno («lo anotó él») y, si cambias un número, vale el tuyo. Si los minutos del entreno no están puestos, se usan los de la última vez (75 si no hay).",
        "<b>Preparador físico</b>: en «Enlace › Esfuerzo y carga física» pulsa «Crear enlace para el preparador físico» y mándaselo por WhatsApp. Lo abre sin cuenta y <b>solo puede mirar</b>: la carga de cada jugador y el esfuerzo de cada sesión. No ve la convocatoria, los motivos ni los vídeos. Con «Quitar el enlace del preparador» deja de funcionar.",
        "Plan gratuito: los jugadores anotan solo la <b>última sesión</b> y el preparador ve la <b>semana actual</b>. Con el plan Pro, todas las sesiones de los últimos 7 días y 6 semanas con gráfico y avisos. Si no quieres pedirles el esfuerzo, desmarca «Pedir a los jugadores su esfuerzo» en el enlace.",
        "Verás la carga de esta semana de cada jugador y del equipo. La semana empieza el lunes.",
        "<b>Contexto del equipo</b> (gratis): arriba de «Carga física», pulsa «Poner» o «Cambiar» y elige la categoría (la edad), los <b>días de entreno a la semana</b>, si entrenáis por la <b>mañana, tarde o noche</b> y el <b>periodo</b>: pretemporada, competición (microciclo competitivo) o parón. Al cambiar de periodo puedes decir desde qué día; queda un historial.",
        "Con el contexto la app afina el aviso: hasta infantil salta antes (1,3 veces la media en vez de 1,5), en el parón es normal que baje y a la vuelta del parón te avisa si subes de golpe. En «Consejos para esta semana» tienes recomendaciones según la edad, los días, el horario y el periodo. En el gráfico Pro sale el periodo debajo de cada semana.",
        "<b>Día del microciclo</b>: si hay un partido cerca, en cada entreno sale su día: <b>MD-1</b> el día antes (activación corta), MD-2 (velocidad, poco volumen), MD-3 o MD-4 (el día más intenso) y MD+1 o MD+2 después del partido (recuperación). El preparador físico ve también el contexto y los minutos por fase en su enlace.",
        "Con el <b>plan Pro</b>: gráfico de las últimas 6 semanas del equipo y de cada jugador, y <b>aviso de sobrecarga</b> cuando alguien lleva esta semana más de 1,5 veces su media de las 4 anteriores. Subir de golpe es cuando más lesiones hay.",
        "Es una ayuda para el entrenador, no un diagnóstico médico. El botón «?» lo explica.",
      ],
    },
    {
      t: "Pizarra táctica",
      p: [
        "El campo ocupa casi toda la pantalla y los botones están alrededor. Si dejas el dedo (o el ratón) sobre un botón, te dice para qué sirve.",
        "En tablet, ordenador o con el móvil girado, el campo se pone en <b>horizontal</b> y los botones se reparten a los lados. Si giras el móvil, la pizarra se abre a pantalla completa (con la X vuelves). Lo que hayas hecho se mantiene al girarlo. Toda la app se puede usar en horizontal (con el móvil girado, las secciones pasan a la izquierda): si no gira, mira que la rotación automática de la tablet o del móvil esté activada.",
        "Con los iconos de <b>debajo del campo</b> (a la derecha en horizontal) pones jugadores, porteros, rivales, balón, conos, vallas, picas y porterías. Arrástralos con el dedo para colocarlos. Toca una valla o una portería para girarla.",
        "<b>Portero</b>: el botón «Portero» (la ficha amarilla con la P) pone a <b>tu portero</b> (amarillo) o al <b>portero rival</b> (morado). Se mueven y se colorean como cualquier ficha, y «A todos los míos» no les cambia el color.",
        "<b>Tamaño de las fichas</b>: debajo del campo, con <b>−</b> y <b>+</b> haces todas las fichas más pequeñas o más grandes (del 50 % al 130 %). Muy útil en las ABP: con muchas fichas en el área, hazlas pequeñas y verás bien el área y la portería. El tamaño sale también en la imagen y en el vídeo, y se guarda con la jugada.",
        "Al tocar «Jugador» eliges a uno de tu plantilla (sale con su dorsal) o una ficha con número. Con «Poner titulares de…» llevas al campo la alineación de un partido.",
        "La <b>mano</b> («Mover») es el modo normal: con ella mueves las fichas y, aunque toques fuera de una ficha, no se pinta nada.",
        "<b>Color de los jugadores</b>: toca un jugador o un rival (sin arrastrarlo) y abajo sale su color. Elige una muestra o mueve la barra de color hasta el que quieras; la segunda barra lo hace más claro u oscuro. «A todos los míos» (o «A todos los rivales») los pinta a todos igual, y los que añadas después saldrán de ese color. «Color normal» lo deja como estaba. Toca el campo o la X para cerrarlo.",
        "Con los iconos de <b>encima del campo</b> (a la izquierda en horizontal) dibujas con el lápiz o las flechas y eliges el color: la <b>flecha continua</b> es para el golpeo (pase o tiro) y la <b>flecha discontinua</b> para el movimiento del jugador (desmarque, carrera sin balón). La goma borra la línea o la ficha que toques. También tienes deshacer y la papelera para borrarlo todo.",
        "<b>Jugada en movimiento</b>: coloca las fichas, toca el <b>+</b> de la fila «Paso» y arrástralas a donde se mueven (verás una flecha desde el sitio anterior). Repite para cada paso. El botón verde ▶ las mueve solas de un paso a otro, y con las flechas ‹ › cambias de paso para retocarlo. La X roja quita el paso en el que estás.",
        "<b>Enviar</b> (abajo, junto a «Mis jugadas»): manda la jugada <b>por WhatsApp</b> o <b>guárdala en el móvil</b>, en <b>imagen</b> (cómo está ahora la pizarra) o en <b>vídeo</b> (la jugada moviéndose sola, si tiene varios pasos: primero «Crear el vídeo de la jugada» y luego enviar o guardar). Al enviar se abre la ventana de compartir del móvil: toca WhatsApp y elige el chat o el grupo. En iPhone y iPad, «Guardar en Fotos» abre esa ventana: elige «Guardar imagen» o «Guardar vídeo». En el ordenador se descarga el archivo y se abre WhatsApp para adjuntarlo con el clip. Guardar en el móvil es gratis siempre; enviar por WhatsApp, 3 jugadas al mes en el plan gratuito (volver a mandar la misma no gasta) e ilimitado con Pro.",
        "Con el icono de la cámara sacas también un <b>vídeo</b> de la jugada; con el de descargar, una <b>imagen</b>. El botón de pantalla completa la pone en grande para explicarla. La pizarra se guarda en tu móvil.",
        "<b>Limpia</b> (plan Pro): deja el campo liso, sin rayas ni escudo, para que se vean mejor las fichas y los movimientos. Vuelve a tocarlo para dejarlo como antes. La imagen y el vídeo salen también limpios. Junto con la pantalla completa tienes la pizarra grande y despejada.",
        "<b>Vídeos</b> (2 gratis por modalidad, ilimitados con Pro): sube desde el móvil el vídeo de una jugada (de un partido, de otro equipo…), ponle nombre y enséñalo cuando quieras, también a pantalla completa. Se guardan solo en ese dispositivo, cada modalidad con los suyos. Con «Compartir o guardar» lo mandas por WhatsApp y con «Compartir con el equipo» lo ven tus jugadores en el enlace del equipo.",
        "<b>Fase de la jugada</b>: en «Mis jugadas» puedes marcar la fase de la jugada (ataque organizado, contraataque, defensa organizada, reorganización defensiva o ABP) antes de guardarla. En «Mis jugadas» sale su fase y puedes ver solo las de una fase.",
        "<b>Jugadas a balón parado (ABP)</b>: en fútbol 7 y fútbol 11, encima de la pizarra tienes el botón <b>«Jugadas a balón parado (ABP)»</b>: 14 jugadas que se mueven solas paso a paso: córners (primer palo, segundo palo, en corto, con bloqueos, raso al borde del área), faltas laterales y frontales, saques de banda y cómo <b>defender</b> el córner (en zona o mixto) y la falta lateral. Arriba te explica cada paso y tienes las claves. Las <b>5 más usadas</b> (TOP) son gratis; con el plan Pro, las 14. Los números de las fichas son dorsales y P es el portero.",
        "<b>Mis jugadas</b> (3 gratis, ilimitadas con Pro): toca el botón «Mis jugadas» (abajo, a la derecha). Arriba, «Guardar la jugada de la pizarra» le pone un nombre a la jugada que tienes en la pizarra (con sus pasos, colores y dibujos) y la guarda en tu cuenta. Debajo salen todas las que ya guardaste (solo las de la modalidad en la que estás): toca una para abrirla en la pizarra, o su botón de compartir para enviarla por WhatsApp o guardarla en el móvil. La vuelves a abrir cuando quieras, también desde el ordenador o la tablet entrando con tu cuenta. Si guardas con un nombre que ya tienes, te pregunta si quieres cambiarla.",
      ],
    },
    {
      t: "Estrategias de fútbol sala",
      p: [
        "En <b>Fútbol sala</b>, encima de la pizarra tienes el botón <b>«Estrategias de fútbol sala»</b>: una biblioteca de 34 jugadas a balón parado para ensayar en los entrenos.",
        "Están por tipos: <b>córners</b>, <b>saques de banda</b>, <b>faltas y doble penalti</b>, <b>saque de centro</b>, <b>saque del portero</b>, <b>5x4 con portero-jugador</b> y cómo <b>defender</b> el córner y el 5x4. Con «Las más usadas» ves solo las TOP.",
        "Toca una y se carga en la pizarra moviéndose sola, paso a paso. Encima del campo te dice qué pasa en cada paso, y en «Claves para que salga bien» tienes los detalles. Las letras de las fichas son los puestos: P portero, PJ portero-jugador, C cierre, AI y AD alas izquierdo y derecho, PV pívot.",
        "Cada jugada dura unos <b>8-10 segundos</b> y es completa: primero se ve la colocación, luego el <b>amago</b> de los que se desmarcan (dan un paso hacia el lado contrario y su marca se va con ellos), la jugada, y al final qué pasa después del remate: quién entra al <b>rechace</b> y quién se queda atrás <b>vigilando la contra</b>. En las defensivas, cómo se sale a la contra al recuperar. El balón sale cuando el compañero ya está llegando, como en un partido. Lo mismo en las jugadas a balón parado (ABP) de fútbol 7 y 11.",
        "Con ‹ › vas paso a paso para explicarla con calma, y con ▶ la vuelves a ver. Puedes mover las fichas, cambiar colores o poner a tus jugadores, y sacar la <b>imagen</b> o el <b>vídeo</b> para mandarlo al grupo. Si cargas una estrategia y tenías otra jugada, con «Deshacer» la recuperas. La X de la explicación la quita.",
        "Las <b>10 más usadas</b> (TOP) son gratis para todos. Con el <b>plan Pro</b> tienes las 34.",
      ],
    },
    {
      t: "Estadísticas y buscador",
      p: [
        "En <b>Estadísticas</b> ves el ranking de tus jugadores por goles, minutos, partidos y titularidades.",
        "En <b>Resultados</b> toca cualquier partido para ver su resumen (minutos, goles y estadísticas) y mandarlo por WhatsApp. Con «Resumen de la temporada» mandas todos los partidos de una vez.",
        "Debajo de cada jugador salen también sus <b>robos, pérdidas, tiros, paradas, asistencias y faltas</b> de toda la temporada (solo los que tenga apuntados).",
        "<b>¿En qué minutos marcamos?</b>: cada parte se divide en tres tramos (en fútbol 11, 0-15', 16-30', 31-45'…; en fútbol 7 y sala según los minutos de tu categoría) y ves cuántos goles marcáis y encajáis en cada tramo, con su <b>porcentaje</b>, y dónde más marcáis y más encajáis. Salen los goles con minuto: los del Directo se apuntan solos; si no llevaste el partido en el Directo, al editarlo escribe los minutos en «Minuto de los goles».",
        "<b>Porteros</b>: de cada portero, los partidos y minutos en la portería, sus <b>paradas</b>, los <b>goles encajados</b>, los encajados por partido, el <b>% de paradas</b> (paradas ÷ paradas + goles encajados) y las porterías a cero. Elige el portero en «Datos del partido» o en el Directo y apunta sus paradas con el botón «Parada». Si cambias de portero en el partido, pon el cambio: cada gol en contra cuenta para el que estaba en la portería en ese minuto.",
        "Las dos cosas salen también en el <b>Excel</b> (hojas «Porteros» y «Goles por minutos», con fórmulas). Plan gratuito: con tus <b>últimos 5 partidos</b>; con el plan Pro, toda la temporada.",
        "<b>Distancia recorrida</b>: no la medimos. Hace falta un GPS o un reloj deportivo puesto en cada jugador; con el móvil del entrenador no se puede saber.",
        "Con la lupa buscas cualquier jugador o partido de todas tus modalidades.",
      ],
    },
    {
      t: "Plan gratuito y plan Pro",
      p: [
        "El plan gratuito tiene un límite de jugadores, partidos y entrenamientos en cada modalidad y un equipo por modalidad. En «Mi cuenta» ves cuánto llevas. Jugadores: <b>10 en fútbol 7</b>, <b>10 en fútbol sala</b> y <b>16 en fútbol 11</b>. Si ya tenías más antes de este cambio, no se borra ninguno: los sigues viendo y usando, pero para añadir otro necesitas el plan Pro.",
        "<b>Plan gratuito</b>, en cada modalidad: 1 equipo, 5 partidos, 5 entrenamientos y hasta 10 jugadores (16 en fútbol 11), que puedes <b>importar desde Excel</b> (gratis). Además: tu cuenta en <b>3 dispositivos</b>, <b>3 convocatorias</b> y <b>3 envíos de entreno</b> al mes, <b>2 entrenos en directo</b> al mes, el vídeo de una <b>cámara externa</b> (YouTube, Veo…) en el enlace del directo en <b>2 partidos o entrenos al mes</b>, <b>«🎯 Seguir la jugada»</b> (la cámara que se acerca sola a la jugada) en <b>2 partidos o entrenos al mes</b>, la <b>lente 0,5x</b> de la cámara (todo el campo con el móvil fijo) en <b>3 partidos o entrenos al mes</b> (la 1x siempre gratis), enlaces del directo preparados antes del partido en <b>3 partidos al mes</b>, <b>2 vídeos de jugadas</b>, jugadas de la pizarra de <b>3 pasos</b>, <b>3 ejercicios</b> por entreno, <b>5</b> en «Mis ejercicios», <b>3</b> circuitos guardados, <b>3</b> jugadas guardadas en «Mis jugadas», enviar por WhatsApp <b>3 jugadas de la pizarra al mes</b> (guardarlas en el móvil es gratis siempre), en el enlace del equipo el próximo partido, <b>2</b> entrenos, <b>2</b> vídeos y el esfuerzo de la <b>última sesión</b>, el <b>anotador del directo en 3 partidos al mes</b> (con los tiros de cada jugador en <b>2</b>), el <b>control de ventanas de cambios en 3 partidos al mes</b> (los cambios de varios a la vez son gratis), <b>3 resúmenes de partido compartidos al mes</b> y <b>3 resúmenes de jugador</b> (verlos es gratis siempre), la ficha del jugador con sus <b>3 últimos partidos</b>, el <b>mapa de calor y el campograma de tiro en 2 partidos al mes</b>, <b>3 campos</b> en «Mis campos» (buscar el campo en el mapa y «Cómo llegar» es gratis siempre), pegar la <b>clasificación de la liga</b> o sus resultados <b>4 días al mes</b> (verla y apuntar a mano es gratis), <b>2 exportaciones a Excel al mes</b>, el enlace del preparador físico con la <b>semana actual</b>, las 10 estrategias TOP de fútbol sala, las 5 jugadas de ABP TOP en fútbol 7 y 11, las fases del juego de la semana actual, los <b>porteros y los goles por minutos</b> de tus <b>últimos 5 partidos</b>, y los ejercicios de <b>prevención y arrancada</b> TOP (9) con la plantilla de prevención de tu modalidad. El contexto de la carga (edad, días, horario y periodo) es gratis para todos.",
        "<b>Plan Pro</b>: todo <b>ilimitado</b> (dispositivos, equipos, jugadores (también al importar la plantilla desde Excel), partidos, entrenos, entrenos en directo con vídeo, cámara externa en el enlace del directo, seguir la jugada con la cámara, lente 0,5x de la cámara, convocatorias, envíos, resúmenes de partido y de cada jugador compartidos, exportaciones a Excel, ficha del jugador con todos sus partidos, mapa de calor y campograma de tiro, campos guardados en «Mis campos», vídeos, ejercicios por entreno, «Mis ejercicios», pasos de cada jugada, circuitos, jugadas guardadas, anotador del directo (también los tiros de cada jugador), enlaces del directo preparados antes del partido, y todo lo del enlace del equipo), <b>pizarra limpia</b>, gráfico de carga física (también en el enlace del preparador físico, 6 semanas), emitir vídeo en el Directo, las 34 estrategias de fútbol sala, las 14 jugadas de ABP de fútbol 7 y 11, las fases del juego de las 6 últimas semanas, porteros y goles por minutos de toda la temporada, y los 30 ejercicios de prevención y arrancada con todas las plantillas de cada modalidad.",
        "<b>Aviso antes de que termine el Pro</b>: si estás en la prueba gratis, has cancelado tu suscripción o el pack de tu club está cancelado, <b>2 días antes</b> te sale un aviso arriba en la app con el día en que termina. Pulsa «Entendido» para quitarlo (vuelve a salir al día siguiente). Al terminar pasas al plan gratuito sin perder nada de lo guardado. Si tu suscripción se renueva sola, no sale ningún aviso porque no termina. Si estás en la prueba gratis, en el aviso tienes el botón «Seguir con Pro», que te lleva directamente al pago, y también te llega un <b>email</b> con el enlace para pagar.",
        "<b>Código promocional</b>: si te han pasado un código, ve a «Mi cuenta › Tengo un código promocional», escríbelo y pulsa «Canjear el código». Tendrás el plan Pro gratis los días que dé el código (por ejemplo, <b>JV32PLAY</b> da 7 días), <b>sin tarjeta</b>. En «Mi cuenta» verás «Pro · modo prueba» y hasta qué día te dura; 2 días antes te sale el aviso y al acabar vuelves solo al plan gratuito sin perder nada. Cada código se puede usar una vez por cuenta y solo si estás en el plan gratuito.",
        { texto: "<b>Dónde se paga:</b> el Pro y los packs de club se contratan en la web, en «Mi cuenta». Una vez contratado, el Pro funciona en todos tus dispositivos, también en la app de Android.", soloWeb: true },
        "<b>Valorar la app</b>: en Android, cuando ya llevas unos días usándola, la app te pregunta una vez si quieres valorarla en Google Play. Puedes decir «Ahora no» (vuelve a preguntar en 2 semanas) o «No, gracias» (no vuelve a preguntar).",
        "<b>Dispositivos</b>: en «Mi cuenta › Mis dispositivos» ves dónde tienes abierta la app y puedes quitar alguno. Al cerrar sesión, ese dispositivo deja su sitio libre. Si entras en un 4º dispositivo con el plan gratuito, la app te pide cerrar la sesión en otro.",
        { texto: "El plan Pro cuesta <b>39,99 € al año</b> (IVA incluido), unos 3,33 € al mes. Si prefieres pagar <b>mes a mes</b>, también puedes: <b>4,99 € al mes</b>, sin permanencia. Al año el mensual sale a 59,88 €, así que con el anual ahorras un 33 %. Se contrata y se cancela desde «Mi cuenta».", soloWeb: true },
        { texto: "<b>Cómo se paga:</b> en «Mi cuenta › Pasar a Pro» elige <b>«Pro anual»</b> o <b>«Pro mensual»</b>. Pagas con tarjeta en <b>Stripe</b>, de forma segura (nosotros nunca vemos tu tarjeta). Al volver a la app, el plan Pro se activa solo. El anual se renueva cada año y el mensual cada mes; en «Gestionar o cancelar mi suscripción» ves tus facturas, cambias la tarjeta o cancelas, y sigues con el Pro hasta el final del año o del mes pagado. Si un cobro mensual falla, Stripe lo reintenta unos días y, si no se paga, vuelves al plan gratuito sin perder nada.", soloWeb: true },
        { texto: POR_QUE_PRECIO, soloWeb: true },
      ],
    },
    {
      t: "Plan para clubes",
      p: [
        "El club paga una sola suscripción y <b>todos sus entrenadores tienen el plan Pro</b>.",
        "Los entrenadores <b>no ven nada de los demás</b>. Solo el <b>supervisor del club</b> puede ver, sin cambiar nada, los equipos, jugadores, partidos, alineaciones, convocatorias y entrenamientos de cada entrenador que lo acepte. Nunca ve contraseñas ni datos de la cuenta.",
        "<b>Si eres entrenador:</b> entra en «Mi cuenta › Plan para clubes», escribe el código que te ha dado tu club, marca que aceptas que el supervisor vea tus datos y pulsa «Unirme al club». Puedes dejar de compartirlos o salir del club cuando quieras; tus datos se quedan contigo.",
        "<b>Si eres el encargado del club:</b> en «Mi cuenta › Plan para clubes» escribe el nombre del club, pulsa «Crear el club» y elige y paga el pack (desde el navegador, en app.monetizaplus.com). <b>Cuando esté pagado</b>, comparte el código con tus entrenadores (Copiar o WhatsApp); si alguien lo escribe antes, la app le avisa de que el club aún no ha pagado. Desde ahí ves quién se ha unido, puedes quitar entrenadores y cambiar el código.",
        "<b>Plazas del pack:</b> el encargado ocupa una de las plazas. Un pack de 5 son 5 cuentas con el plan Pro: la tuya y la de 4 entrenadores más. Si quitas a un entrenador, su plaza queda libre para otro. Si os quedáis sin plazas y necesitáis un pack más grande, escríbenos y te lo cambiamos.",
        "<b>Supervisor del club:</b> el encargado es siempre supervisor y puede pulsar «Hacer supervisor» junto a otra persona del club (por ejemplo, el gerente o el director deportivo). El supervisor ve el club como un árbol: arriba el escudo y el nombre del club, y debajo cada entrenador con su foto y su nombre. Con el club pagado, toca a un entrenador y la app le enseña su plantilla, partidos, alineaciones y entrenamientos en <b>solo lectura</b>: arriba sale «Viendo a…» y el botón «Volver a mis datos».",
        "<b>Árbol del club:</b> cada persona sale en su tarjeta con su nombre, su email y desde cuándo está en el club. Si es supervisor o entrenador, debajo, en una fila aparte, están los botones «Hacer supervisor» (o «Quitar supervisor») y «Quitar»; el botón «Ver» sale a la derecha si comparte sus datos. Los emails largos se parten en dos líneas para que nada se monte encima.",
        "<b>Escudo del club:</b> el encargado lo sube en «Mi cuenta › Plan para clubes › Escudo del club». Lo ven todos los entrenadores del club, arriba junto al logo de la app.",
        "<b>Foto de cada entrenador:</b> cada uno pone su foto de perfil y su nombre en «Mi cuenta». En el club solo los ve el supervisor, para saber de quién es cada cuenta. Los demás entrenadores no los ven.",
        { texto: "Packs anuales: 5 entrenadores por 149 €, 10 por 259 €, 15 por 385 €, 20 por 459 € y 30 por 599 € (IVA incluido). Cuantos más entrenadores, menos cuesta cada uno, y siempre menos que el Pro individual (39,99 €): de 29,80 € con el pack de 5 a 19,97 € con el de 30. Si tu club tiene entre 11 y 15 entrenadores, el pack de 15 es el que mejor encaja: no pagas plazas que no vas a usar.", soloWeb: true },
      ],
    },
    {
      t: "Actualizaciones",
      p: [
        "La app se actualiza sola. Al abrir una versión nueva verás un momento «Actualizando…» y después «¡App actualizada!».",
        "Si tienes la app abierta cuando sale una versión nueva, aparece un aviso con el botón «Actualizar».",
        "Lo que ha cambiado lo ves en «Mi cuenta › Novedades de esta versión».",
      ],
    },
    {
      t: "Si no puedes entrar",
      p: [
        "Si pones el email y la contraseña y la app te avisa de que el email o la contraseña no son correctos, pulsa «He olvidado mi contraseña» y te llega un enlace para poner una nueva.",
        "Si sale el aviso <b>«navegador antiguo»</b> (pasa en algunas tablets y móviles Android que no se actualizan), pulsa «Actualizar Chrome» y «Actualizar WebView», o abre <b>Play Store</b> y actualiza «Google Chrome» y «Android System WebView». Después reinicia el dispositivo y vuelve a abrir la app. La app necesita Chrome 85 o más nuevo.",
        "Si sale «La app no ha terminado de cargar», pulsa «Reparar»: vuelve a descargar la app sin borrar nada de tu cuenta. También tienes «¿Problemas? Reparar» abajo del todo en la pantalla de entrada.",
        "Si sigue sin ir, manda una captura de la pantalla a mifutboljv32@gmail.com.",
      ],
    },
    {
      t: "Tu cuenta y tus datos",
      p: [
        "<b>Tu foto de perfil:</b> arriba del todo en «Mi cuenta» pulsa «Poner mi foto» y elige la que quieras; también puedes escribir tu nombre. La foto sale en el botón de tu cuenta, arriba a la derecha. Puedes cambiarla o quitarla cuando quieras.",
        "<b>Entrar con Face ID o huella:</b> en «Mi cuenta» pulsa «Entrar con Face ID / Touch ID» (en Android, «Entrar con huella o cara») y confirma con tu cara o tu huella. Desde entonces, al abrir la app en ese dispositivo te pide la cara o la huella antes de enseñar tus datos. Es gratis y se activa en cada dispositivo por separado.",
        "La cara o la huella las comprueba tu propio móvil: nunca salen de él. Si no te reconoce, pulsa «Desbloquear» otra vez o «Entrar con mi email y contraseña». Durante un directo no se bloquea; si dejas la app más de 5 minutos en segundo plano, al volver te la pide otra vez. Para quitarlo, «Mi cuenta › Desactivar entrar con…». Si no te sale la opción, tu dispositivo no lo permite (por ejemplo, algunos iPad antiguos) y entras como siempre.",
        "En «Mi cuenta» puedes descargar todos tus datos, leer la política de privacidad, cerrar sesión o borrar tu cuenta y tus datos.",
      ],
    },
  ];
  function ayudaHtml() {
    return `${viendo ? "" : `<div class="ayuda-tut"><b>▶ Tutoriales paso a paso</b><span>La app te señala en la pantalla dónde tocar.</span><div class="btools">${Object.keys(FTUT)
      .sort((a, b) => vcmp(FTUT[b].v, FTUT[a].v))
      .map((id) => `<button type="button" class="secondary small" data-ftut="${id}">${esc(FTUT[id].t)}</button>`)
      .join("")}<button type="button" class="secondary small" data-info="tutoriales">Ver todos</button></div></div>`}<p>Toca un apartado para ver cómo funciona.</p><div class="ayuda">${AYUDA.map(
      (a) =>
        `<details><summary>${a.t}</summary><ul>${a.p
          .filter((x) => !(x && x.soloWeb && enAndroid))
          .map((x) => `<li>${typeof x === "string" ? x : x.texto}</li>`)
          .join("")}</ul></details>`,
    ).join("")}</div>`;
  }
  const tutKey = () => "mf_tut_v1:" + (curUser || "");
  function tutPending() {
    if (c.noTutorial) return false;
    try {
      return !localStorage.getItem(tutKey());
    } catch (e) {
      return false;
    }
  }
  /* El tutorial que está abierto: el de bienvenida (TUT) o el de una función (FTUT) */
  let tutSteps = TUT,
    tutId = "",
    tutFin = null;
  function tutOpen() {
    tutSteps = TUT;
    tutId = "";
    tutFin = null;
    state.tab = "plantilla";
    state.draft = null;
    state.live = null;
    render();
    tutI = 0;
    tutShow();
  }
  function tutClose() {
    let ab = tutI >= 0;
    tutI = -1;
    let b = $("tut");
    if (b) b.remove();
    if (tutId) {
      let id = tutId,
        f = tutFin;
      tutSteps = TUT;
      tutId = "";
      tutFin = null;
      try {
        localStorage.setItem("mf_ftut:" + id, "1");
      } catch (e) {}
      if (f) f();
      return;
    }
    /* Al terminar el tutorial, de vuelta al Inicio */
    if (ab && iniOn() && state.tab === "plantilla" && !state.draft && !state.live) {
      state.tab = "inicio";
      render();
    }
    try {
      localStorage.setItem(tutKey(), "1");
    } catch (e) {}
  }
  /* Cada paso puede tener go(): lo que hay que abrir antes de señalarlo (pestaña, formulario…) */
  function tutShow() {
    let s = tutSteps[tutI],
      p = null;
    if (s && s.go) {
      try {
        p = s.go();
      } catch (e) {}
    }
    if (p && p.then) p.then(tutPinta, tutPinta);
    else tutPinta();
  }
  function tutPinta() {
    if (tutI < 0) return;
    let s = tutSteps[tutI],
      box = $("tut");
    if (!box) {
      box = document.createElement("div");
      box.id = "tut";
      box.className = "tut";
      box.innerHTML =
        '<div class="tut-hole"></div><div class="tut-card" role="dialog" aria-modal="true" aria-labelledby="tutT"></div>';
      document.body.appendChild(box);
    }
    box.classList.toggle("ftut", !!tutId);
    let hole = box.querySelector(".tut-hole"),
      card = box.querySelector(".tut-card"),
      el = s.el && document.querySelector(s.el),
      last = tutI === tutSteps.length - 1;
    if (el && !el.getClientRects().length) el = null;
    if (el) {
      el.scrollIntoView({ block: "center", inline: "nearest" });
      let r = el.getBoundingClientRect(),
        pad = 6;
      Object.assign(hole.style, {
        display: "block",
        left: r.left - pad + "px",
        top: r.top - pad + "px",
        width: r.width + pad * 2 + "px",
        height: r.height + pad * 2 + "px",
      });
      box.classList.add("on-el");
      card.classList.toggle("top", r.top + r.height / 2 > innerHeight / 2);
    } else {
      hole.style.display = "none";
      box.classList.remove("on-el");
      card.classList.remove("top");
    }
    let tt = tutId && FTUT[tutId] ? FTUT[tutId].t : "";
    card.innerHTML = `<div class="kicker">${tt ? "Tutorial · " + esc(tt) + " · " : ""}Paso ${tutI + 1} de ${tutSteps.length}</div><h2 id="tutT">${esc(s.t)}</h2><p>${esc(s.p)}</p><div class="tut-dots" aria-hidden="true">${tutSteps.map((_, i) => `<i class="${i === tutI ? "on" : ""}"></i>`).join("")}</div><div class="tut-btns">${last ? "" : `<button type="button" class="lnk" data-tut="skip">${tutId ? "Salir" : "Saltar"}</button>`}<span></span>${tutI ? '<button type="button" class="secondary small" data-tut="prev">Atrás</button>' : ""}<button type="button" class="primary small" data-tut="next">${last ? (tutId ? "Entendido" : "Empezar") : "Siguiente"}</button></div>`;
    card.querySelector('[data-tut="next"]').focus();
  }
  /* v11.46: tutoriales paso a paso de las funciones nuevas.
     Para añadir uno: una entrada en FTUT { t, v, p (para qué sirve), pasos: [{ el, t, p, go }], fin }
     y "tut": "<id>" en su novedad de version.json. Sale en las novedades («▶ Ver cómo se usa»),
     en «Mi cuenta › Tutoriales paso a paso» y al principio de la Guía de uso.
     go() abre lo que haga falta sin borrar nada del usuario; fin() lo deja como estaba. */
  let ftBorrador = false;
  function ftPartidos() {
    $("info").classList.add("hidden");
    if (state.draft) return;
    state.live = null;
    state.tab = "partidos";
    render();
  }
  function ftSinBorrador() {
    if (!ftBorrador) return;
    ftBorrador = false;
    state.draft = null;
    state.editing = null;
    render();
  }
  /* Tutorial «Marcar en el campo después del partido» (v11.49): abre el último partido para
     editarlo sin guardar nada; al terminar se cierra sin cambios */
  function ftMdLoc() {
    $("info").classList.add("hidden");
    if (state.draft) return;
    let m = state.matches.filter((z) => z.modalidad === state.mode)[0];
    state.live = null;
    state.tab = "partidos";
    state.editing = m ? m.id : null;
    resetDraft(m);
    ftBorrador = true;
  }
  const FTUT = {
    importar: {
      t: "Importar la plantilla desde Excel",
      v: "11.79",
      p: "Mete a todos tus jugadores de una vez desde un Excel o CSV, con vista previa antes de guardar.",
      si: () => !viendo,
      pasos: [
        {
          t: "Importar desde Excel",
          p: "Te enseño a pasar toda tu plantilla de una vez desde una hoja de cálculo. No se cambia nada mientras miras.",
          go: () => {
            $("info").classList.add("hidden");
            if (state.draft) return;
            state.live = null;
            state.tab = "plantilla";
            render();
          },
        },
        {
          el: '#view [data-imp="abrir"]',
          t: "1. «Importar desde Excel»",
          p: "Está en «Plantilla», debajo de «+ Jugador». Se importa al equipo y la modalidad en los que estás.",
        },
        {
          t: "2. Descarga la plantilla",
          p: "«Descargar la plantilla de Excel» te da un archivo con las columnas Nombre, Dorsal, Posición, Fecha de nacimiento y Pie. Rellena una fila por jugador; solo el nombre es obligatorio. Vale cualquier otro Excel: se reconocen las columnas por su título.",
        },
        {
          t: "3. Elige el archivo o pégalo",
          p: "«Elegir archivo» abre tu .xlsx o .csv (también de Google Sheets o Numbers). Si lo tienes copiado, pégalo en «¿Lo tienes copiado? Pégalo aquí».",
        },
        {
          t: "4. Vista previa",
          p: "Antes de guardar ves cada jugador: ✅ listo, ⚠️ con aviso (dorsal repetido, posición o fecha que no se entiende), ↩︎ ya estaba en tu plantilla y 🔒 no cabe en el plan gratuito. Pulsa «Importar» y listo.",
        },
        {
          t: "¡Listo!",
          p: "Importar es gratis. Plan gratuito: hasta 10 jugadores en fútbol 7 y sala y 16 en fútbol 11. Con Pro, todos los que quieras. La fecha de nacimiento sale en la ficha de cada jugador con su edad.",
        },
      ],
    },
    porteros: {
      t: "Porteros y goles por minutos",
      v: "11.64",
      p: "Paradas y goles encajados de cada portero, y en qué minutos marcáis y encajáis más, con porcentajes.",
      pasos: [
        {
          t: "Porteros y goles por minutos",
          p: "Te enseño dónde ver las paradas y los goles encajados de cada portero, y en qué tramos del partido marcáis más. No se cambia nada mientras miras.",
          go: () => {
            $("info").classList.add("hidden");
            if (state.draft) return;
            state.live = null;
            state.tab = "resumen";
            render();
          },
        },
        {
          el: "#view .tr-p",
          t: "1. ¿En qué minutos marcamos?",
          p: "En «Estadísticas», cada parte va en tres tramos (en fútbol 11: 0-15', 16-30', 31-45'…). Ves los goles a favor y en contra de cada tramo con su %, y arriba dónde más marcáis y más encajáis.",
        },
        {
          t: "2. ¿De dónde sale el minuto?",
          p: "Los goles del Directo llevan su minuto solos. Si un partido no lo llevaste en el Directo, edítalo (lápiz ✏️) y en «Datos del partido › Minuto de los goles» escribe los minutos separados por comas.",
        },
        {
          el: "#view .gk-p",
          t: "3. Porteros",
          p: "De cada portero: partidos y minutos en la portería, paradas, goles encajados, encajados por partido, % de paradas y porterías a cero. El portero se elige en «Datos del partido» o en el Directo, y las paradas con el botón «Parada».",
        },
        {
          t: "4. Si cambias de portero",
          p: "Pon el cambio en el partido (minuto, sale y entra). Cada gol en contra cuenta para el portero que estaba en la portería en ese minuto.",
        },
        {
          el: '#view [data-xl="go"]',
          t: "5. También en Excel",
          p: "«Exportar a Excel» trae las hojas «Porteros» y «Goles por minutos», con fórmulas: si cambias un número, se recalculan los porcentajes.",
        },
        {
          t: "¡Listo!",
          p: "Plan gratuito: con tus últimos 5 partidos. Con el plan Pro, toda la temporada.",
        },
      ],
    },
    prevencion: {
      t: "Ejercicios de prevención y arrancada",
      v: "11.64",
      p: "Ejercicios para evitar lesiones (rodilla, cuádriceps, aductores…) y para arrancar más rápido, por modalidad.",
      si: () => entrenosOn() && state.ciOk,
      pasos: [
        {
          t: "Prevención y arrancada",
          p: "Te enseño dónde están los nuevos ejercicios para evitar lesiones y para la arrancada, elegidos para tu modalidad. No se cambia nada mientras miras.",
          go: () => {
            $("info").classList.add("hidden");
            if (state.draft) return;
            state.live = null;
            state.tab = "entrenos";
            render();
          },
        },
        {
          el: "#view .ci-panel",
          t: "1. En «Entrenos › Circuitos»",
          p: "Abre la biblioteca de ejercicios desde el apartado «Circuitos», o al crear un circuito en un entreno con «Ejercicio de la biblioteca».",
        },
        {
          t: "2. Dos tipos nuevos",
          p: "«Prevención de lesiones»: rodilla, cuádriceps, aductores, isquios y tobillo. «Arrancada»: salidas cortas, frenadas, cambios de dirección y sprints. Cada ejercicio dice qué zona trabaja y para qué modalidad es.",
        },
        {
          t: "3. Según tu modalidad",
          p: "Solo te salen los de la modalidad en la que estás: en fútbol sala, salidas de 3-5 m y aductores; en fútbol 11, aceleraciones de 10-30 m e isquios; en fútbol 7, una mezcla.",
        },
        {
          t: "4. Plantillas listas",
          p: "Al crear un circuito, arriba tienes «Prevención…» y «Arrancada…» de tu modalidad: 6 ejercicios con sus tiempos, que luego puedes cambiar. Haz 2 o 3 sesiones de prevención a la semana.",
        },
        {
          t: "¡Listo!",
          p: "Plan gratuito: los marcados TOP y la plantilla de prevención de tu modalidad. Con el plan Pro, los 30 ejercicios y todas las plantillas.",
        },
      ],
    },
    jugadas: {
      t: "Jugadas de balón parado más largas",
      v: "11.64",
      p: "Las estrategias de fútbol sala y las ABP duran ahora 8-10 s: colocación, amago, jugada, rechace y contra.",
      pasos: [
        {
          t: "Jugadas más completas",
          p: "Te enseño las jugadas a balón parado nuevas: más largas y más reales. No se cambia nada de tu pizarra mientras miras.",
          go: () => {
            $("info").classList.add("hidden");
            if (state.draft) return;
            state.live = null;
            state.tab = "pizarra";
            render();
          },
        },
        {
          el: '#view [data-b="est"]',
          t: "1. Abre la biblioteca",
          p: "Encima del campo: «Estrategias de fútbol sala» en sala o «Jugadas a balón parado (ABP)» en fútbol 7 y 11. Toca una y se mueve sola.",
        },
        {
          t: "2. Más despacio y completa",
          p: "Primero ves la colocación, luego el amago de los que se desmarcan (su marca se va con ellos), la jugada y, al final, quién entra al rechace y quién se queda vigilando la contra. Dura unos 8-10 segundos.",
        },
        {
          t: "3. Paso a paso",
          p: "Encima del campo se explica cada paso. Con ‹ › vas paso a paso para explicarla con calma en el entreno, y con ▶ la vuelves a ver.",
        },
        {
          t: "¡Listo!",
          p: "Gratis: las 10 estrategias TOP de sala y las 5 ABP TOP. Con el plan Pro, las 34 y las 14.",
        },
      ],
    },
    enviar: {
      t: "Enviar la jugada por WhatsApp",
      v: "11.61",
      p: "Manda la jugada de la pizarra por WhatsApp o guárdala en el móvil, en imagen o en vídeo.",
      pasos: [
        {
          t: "Enviar la jugada",
          p: "Te enseño a mandar una jugada de la pizarra por WhatsApp o a guardarla en el móvil. No se envía nada mientras miras.",
          go: () => {
            $("info").classList.add("hidden");
            if (state.draft) return;
            state.live = null;
            state.tab = "pizarra";
            render();
          },
        },
        {
          el: '#view [data-b="env"]',
          t: "1. Toca «Enviar»",
          p: "Está debajo del campo (a la derecha si la pizarra está en horizontal), junto a «Mis jugadas». Primero pon las fichas o dibuja la jugada.",
        },
        {
          t: "2. Imagen o vídeo",
          p: "«Enviar la imagen por WhatsApp» manda cómo está ahora la pizarra. Si la jugada tiene varios pasos, «Crear el vídeo de la jugada» la graba moviéndose sola; cuando esté listo, «Enviar el vídeo por WhatsApp».",
        },
        {
          t: "3. Elige WhatsApp",
          p: "Se abre la ventana de compartir del móvil: toca WhatsApp y elige el chat o el grupo. Para guardarla, «Guardar en el móvil» (en iPhone y iPad «Guardar en Fotos» y luego «Guardar imagen» o «Guardar vídeo»).",
        },
        {
          el: '#view [data-b="jg"]',
          t: "4. También desde «Mis jugadas»",
          p: "En «Mis jugadas» están todas las que guardaste. Cada una tiene su botón de compartir para enviarla o guardarla sin buscarla.",
        },
        {
          t: "¡Listo!",
          p: "Guardar en el móvil es gratis siempre. Plan gratuito: enviar por WhatsApp 3 jugadas al mes (volver a mandar la misma no gasta); con Pro, ilimitado.",
        },
      ],
    },
    sigue: {
      t: "Cámara que sigue la jugada",
      v: "11.59",
      p: "La imagen se acerca y se mueve sola hacia el balón y los jugadores, estilo Veo.",
      pasos: [
        {
          t: "Seguir la jugada",
          p: "Te enseño a grabar o emitir con la cámara que sigue la jugada: el móvil ve todo el campo y la app se acerca sola a donde están el balón y los jugadores. No se cambia nada mientras miras.",
          go: () => {
            $("info").classList.add("hidden");
            if (!state.draft) ftPartidos();
          },
        },
        {
          t: "1. Pon el móvil viendo todo el campo",
          p: "Móvil en horizontal, quieto en un trípode, lo más alto posible y en el centro de la banda. Que se vea el campo entero (si tu móvil tiene la cámara 0,5x, mejor). No hace falta soporte motorizado.",
        },
        {
          t: "2. Abre la cámara",
          p: "En «Partidos», abre el Directo del partido y pulsa «Cámara: grabar el partido». En «Entrenos» vale «Grabar el entreno» o «📡 Emitir en directo».",
        },
        {
          t: "3. Toca «🎯 Seguir la jugada»",
          p: "Está debajo de «🔄 Imagen». Al ponerlo en «Sí», la imagen se acerca y se mueve sola, suave, hacia la jugada. Lo que ves es lo que se graba y lo que ve la familia en el directo.",
        },
        {
          t: "4. Elige el «🔍 Encuadre»",
          p: "Con «Seguir la jugada» puesto sale «🔍 Encuadre». «Abierto» es el normal: se ve más campo y el balón. «Medio» y «Cerrado» acercan más a la jugada. La app lo recuerda para la próxima vez.",
        },
        {
          t: "¡Listo!",
          p: "Graba o emite como siempre, con el marcador dentro. Para ver todo el campo otra vez, toca el botón y queda en «No». Si hay anotador, también lo puede poner o quitar desde su enlace, en «Grabación». Plan gratuito: 2 partidos o entrenos al mes; con Pro, ilimitado y se queda puesto para la próxima vez.",
        },
      ],
    },
    lente: {
      t: "Lente 0,5x: todo el campo",
      v: "11.71",
      p: "Con el móvil fijo en la banda, la lente 0,5x mete las dos porterías.",
      pasos: [
        {
          t: "Lente 0,5x",
          p: "Te enseño a grabar o emitir con la lente 0,5x (gran angular) para que, con el móvil fijo en la banda, entren las dos porterías. No se cambia nada mientras miras.",
          go: () => {
            $("info").classList.add("hidden");
            if (!state.draft) ftPartidos();
          },
        },
        {
          t: "1. Abre la cámara",
          p: "En «Partidos», abre el Directo del partido y pulsa «Cámara: grabar el partido». En «Entrenos» vale «Grabar el entreno» o «📡 Emitir en directo».",
        },
        {
          t: "2. Toca «📐 Lente»",
          p: "Está al lado de «🔄 Imagen». Pasa de «1x» (la normal del móvil) a «0,5x (más campo)». Se puede cambiar también mientras grabas, sin cortar el vídeo. Si hay anotador, también la cambia desde su enlace, en «Grabación».",
        },
        {
          t: "¡Listo!",
          p: "Pon el móvil fijo, alto y en el centro de la banda. Si tu móvil no tiene la 0,5x o no deja usarla desde la app, te avisa. Con «🎯 Seguir la jugada» la 0,5x se pone sola. Plan gratuito: 0,5x en 3 partidos o entrenos al mes (la 1x siempre gratis); con Pro, ilimitado y se queda puesta para la próxima vez.",
        },
      ],
    },
    camext: {
      t: "Cámara externa (YouTube, XbotGo, Veo)",
      v: "11.55",
      p: "Pon el vídeo de otra cámara en el enlace del directo, debajo de tu marcador.",
      pasos: [
        {
          t: "Cámara externa en el directo",
          p: "Te enseño a poner en el enlace del directo el vídeo de otra cámara (un soporte XbotGo, una Veo…), para que la familia vea el vídeo con tu marcador encima. No se cambia nada mientras miras.",
          go: () => {
            $("info").classList.add("hidden");
            if (!state.draft) ftPartidos();
          },
        },
        {
          t: "1. Emite a YouTube con tu cámara",
          p: "En la app de tu cámara (por ejemplo XbotGo › «ON LIVE» › YouTube) empieza el directo en YouTube, mejor en «Oculto». Copia el enlace del directo («Compartir › Copiar enlace»).",
        },
        {
          t: "2. Pégalo en «📺 Cámara externa»",
          p: "En «Partidos», abre el Directo del partido. Debajo de «Cámara: grabar el partido» está «📺 Cámara externa»: pega el enlace y pulsa «Poner el vídeo». En «Entrenos» tienes el botón «📺 Cámara externa» para el entreno de hoy.",
        },
        {
          t: "3. Manda el enlace del directo",
          p: "Con «Compartir enlace» mandas el enlace de siempre. Quien lo abra ve arriba el marcador y, justo debajo, el vídeo de YouTube. Tú o el anotador seguís llevando goles, cambios y estadísticas en esta app.",
        },
        {
          t: "¡Listo!",
          p: "El vídeo de YouTube va unos segundos por detrás del marcador. Los enlaces de Veo salen como un botón «▶ Ver el vídeo». Plan gratuito: 2 partidos o entrenos al mes; con Pro, ilimitado.",
        },
      ],
    },
    anograb: {
      t: "Grabar desde el anotador",
      v: "11.53",
      p: "El anotador empieza, pausa y reanuda la grabación del móvil que graba.",
      pasos: [
        {
          t: "La grabación desde el anotador",
          p: "Te enseño cómo otra persona (el delegado, un padre…) puede empezar, pausar y reanudar la grabación desde su móvil con el enlace del anotador, mientras el otro móvil graba en el trípode.",
          go: () => {
            $("info").classList.add("hidden");
            if (!state.draft) ftPartidos();
          },
        },
        {
          t: "1. Crea el enlace del anotador",
          p: "En el Directo del partido (o en «Preparar enlaces del directo»), crea el enlace del anotador y mándaselo por WhatsApp a quien vaya a anotar.",
        },
        {
          t: "2. Deja el móvil en el trípode",
          p: "En ese móvil, en el Directo, pulsa «📱 Dejar en el trípode: el anotador abre la cámara» y déjalo en horizontal en el trípode: la pantalla se queda encendida esperando. Cuando empiece el partido, el anotador pulsa «🎥 Abrir la cámara» (o «Abrir y emitir para la familia») y se abre sola. También vale abrir tú la cámara con «Cámara: grabar el partido».",
        },
        {
          t: "3. El anotador lleva la grabación",
          p: "En el enlace del anotador sale «Grabación» con «🎥 Abrir la cámara», «● Empezar a grabar», «⏸ Pausar grabación», «▶ Reanudar grabación» y «📡 Emitir para la familia» (Pro). El móvil que graba lo hace solo en unos segundos. Al pausar y reanudar sigue siendo un solo vídeo.",
        },
        {
          t: "¡Listo!",
          p: "El anotador también puede «■ Parar grabación», pero guardar el vídeo se hace siempre en el móvil que graba: en iPhone, «Guardar en Fotos» › «Guardar vídeo» (consejo: para y guarda en el descanso). Va con el anotador: plan gratuito 3 partidos al mes; con Pro, ilimitado.",
        },
      ],
    },
    entdir: {
      t: "Emitir el entreno en directo",
      v: "11.52",
      p: "Emite el entreno en vivo para la familia, el cuerpo técnico o el coordinador, con su enlace.",
      si: () => entrenosOn(),
      pasos: [
        {
          t: "Entreno en directo",
          p: "Te enseño a emitir un entreno en directo: quien tenga el enlace lo ve en vivo desde el móvil, sin cuenta y sin instalar nada. No se emite nada mientras miras.",
          go: () => {
            $("info").classList.add("hidden");
            if (state.draft || !entrenosOn()) return;
            state.live = null;
            state.tab = "entrenos";
            render();
          },
        },
        {
          el: "#view [data-tr=emite]",
          t: "1. Toca «📡 Emitir en directo»",
          p: "En «Entrenos», elige el día en el calendario y pulsa «📡 Emitir en directo». Se abre la cámara. (Si no ves la pestaña Entrenos, actívala en «Mi cuenta › Activar el control de entrenamientos».)",
        },
        {
          t: "2. Manda el enlace",
          p: "En la cámara, «Enviar el enlace» abre WhatsApp con el enlace del entreno de hoy para el grupo de las familias, el cuerpo técnico o el coordinador. Es el mismo todo el día: puedes mandarlo antes de empezar.",
        },
        {
          t: "3. Empieza a emitir",
          p: "Pon el móvil en horizontal en el trípode y pulsa «📡 Emitir en directo». Arriba ves cuántas personas lo están viendo. Puedes grabar a la vez con «● Grabar». Con «Cortar» paras la emisión.",
        },
        {
          t: "¡Listo!",
          p: "Plan gratuito: 2 entrenos en directo al mes (emitir varias veces el mismo día cuenta como uno). Con Pro, ilimitados. Hasta 25 personas a la vez pueden ver el vídeo.",
        },
      ],
    },
    mapa: {
      t: "Marcar el mapa de calor después del partido",
      v: "11.49",
      p: "Marca dónde fue cada robo, tiro o gol después del partido o viendo el vídeo.",
      pasos: [
        {
          t: "Mapa de calor después del partido",
          p: "Te enseño a marcar en el campo dónde fue cada acción de un partido ya jugado: robos, pérdidas, tiros, goles, asistencias, paradas y faltas. Así salen el mapa de calor y el campograma de tiro aunque no usaras el Directo. No se guarda nada mientras miras.",
          go: ftPartidos,
        },
        {
          el: '#view [data-action="edit-match"]',
          t: "1. Abre el partido",
          p: "En «Partidos», toca el lápiz ✏️ del partido ya jugado para editarlo. (También vale al crear un partido nuevo que ya se ha jugado.)",
          go: () => {
            ftSinBorrador();
            ftPartidos();
          },
        },
        {
          el: "#view .md-loc",
          t: "2. Baja hasta «📍 Dónde fue cada acción»",
          p: "Está en «Datos del partido», debajo de la tabla de estadísticas de cada jugador. Si en la tabla ya hay robos, tiros… (del Directo o puestos a mano), aquí marcas dónde fue cada uno.",
          go: ftMdLoc,
        },
        {
          el: "#mdLocP",
          t: "3. Elige el jugador",
          p: "Los que ya tienen marcas llevan 📍 y el número de marcas al lado del nombre.",
        },
        {
          el: "#mdLocK",
          t: "4. Elige la acción",
          p: "Robos, pérdidas, tiros a puerta, tiros fuera, goles, asistencias, paradas o faltas. Entre paréntesis ves cuántas llevas marcadas de las que tiene (por ejemplo «Robos (1 de 3)»).",
        },
        {
          el: "#mdLocM",
          t: "5. El minuto (si quieres)",
          p: "Si lo sabes (por ejemplo viendo el vídeo), escribe el minuto y saldrá en el Excel. Si lo dejas vacío, se usa el minuto apuntado en el Directo, si lo hay.",
        },
        {
          el: "#view svg[data-mdloc]",
          t: "6. Toca en el campo dónde fue",
          p: "Siempre atacando hacia la derecha (la portería del rival). Sale un punto amarillo por cada marca; las demás acciones del jugador se ven en blanco. Si ya están marcadas todas, otro toque suma una más a ese dato (los goles no, para no cambiar el resultado).",
        },
        {
          el: "#view .md-loc .hbtns",
          t: "7. ¿Te has equivocado?",
          p: "«↶ Quitar la última» borra la última marca de esa acción y «Borrar las … » quita todas las de esa acción. El número de la tabla no cambia.",
        },
        {
          el: '#view [data-action="save"]',
          t: "8. Guarda el partido",
          p: "Al terminar, pulsa «Guardar partido». Las marcas se guardan con el partido.",
        },
        {
          t: "¡Listo!",
          p: "El mapa de calor y el campograma salen en la ficha del jugador, en el resumen del partido y en la imagen del jugador, y las coordenadas van a la hoja «Mapa» del Excel. En el plan gratuito, 2 partidos al mes con mapa (los mismos que en el Directo); con Pro, sin límite.",
        },
      ],
      fin: ftSinBorrador,
    },
    campo: {
      t: "Campo en el mapa",
      v: "11.44",
      p: "Pon el campo de cada partido y entreno en el mapa y llega con «Cómo llegar».",
      pasos: [
        {
          t: "Campo en el mapa",
          p: "Te enseño, paso a paso, a poner el campo de un partido en el mapa para que tú, tus jugadores y las familias lleguéis sin perderos. No se guarda nada mientras miras.",
          go: ftPartidos,
        },
        {
          el: '#view [data-action="add-match"]',
          t: "1. Abre un partido",
          p: "En «Partidos», pulsa «+ Partido» para crear uno nuevo, o toca uno que ya tengas para editarlo.",
          go: () => {
            ftSinBorrador();
            ftPartidos();
          },
        },
        {
          el: '.ub[data-ubk="pd"] [data-ubn]',
          t: "2. Escribe el campo",
          p: "En «📍 Campo del partido» escribe el nombre del campo y el pueblo (por ejemplo «Campo Municipal de Armilla») o la dirección.",
          go: () => {
            $("info").classList.add("hidden");
            if (!state.draft) {
              state.editing = null;
              state.live = null;
              state.tab = "partidos";
              resetDraft();
              ftBorrador = true;
            }
          },
        },
        {
          el: '.ub[data-ubk="pd"] [data-ub="buscar"]',
          t: "3. Búscalo en el mapa",
          p: "Pulsa «🔎 Buscar en el mapa». Te salen los sitios que coinciden: toca el bueno. Si no lo encuentra, prueba con la calle y el pueblo.",
        },
        {
          el: '.ub[data-ubk="pd"]',
          t: "4. Ajusta el punto",
          p: "Sale un mapa con un punto rojo. Si no está justo en el campo, toca en el mapa dónde está y el punto se mueve ahí. Con ＋ y － acercas o alejas.",
        },
        {
          el: '.ub[data-ubk="pd"]',
          t: "5. Cómo llegar",
          p: "«🧭 Cómo llegar» abre Google Maps con la ruta (en iPhone y iPad también Apple Maps). Los campos que buscas se quedan en «⭐ Mis campos» para elegirlos con un toque la próxima vez (3 en el plan gratuito, ilimitados con Pro).",
        },
        {
          el: '#view [data-cv="abrir"]',
          t: "6. Convocatoria y entrenos",
          p: "Lo mismo en la convocatoria («📍 Lugar») y en cada entreno («📍 Dónde entrenamos»). El mensaje de WhatsApp lleva el enlace «Cómo llegar».",
          go: () => {
            ftSinBorrador();
            ftPartidos();
          },
        },
        {
          t: "¡Listo!",
          p: "Tus jugadores y las familias lo ven en la convocatoria, en el enlace del equipo y en el del directo, con su botón «Cómo llegar». Buscar y ver el mapa es gratis siempre.",
        },
      ],
      fin: ftSinBorrador,
    },
    liga: {
      t: "Clasificación de la liga",
      v: "11.41",
      p: "Mira cómo va tu liga y en qué puesto vais, con la Federación Andaluza o pegando la tabla.",
      pasos: [
        {
          t: "Clasificación de la liga",
          p: "Te enseño dónde está la clasificación de tu liga y las formas de tenerla al día.",
          go: ftPartidos,
        },
        {
          el: '#view [data-lg="abrir"]',
          t: "1. Ábrela",
          p: "En «Partidos» (y también en el Inicio) toca «🏆 Clasificación de la liga».",
          go: () => {
            ftSinBorrador();
            ftPartidos();
          },
        },
        {
          el: '#infoBody .lg-fed',
          t: "2. Si juegas en Andalucía",
          p: "Pulsa «Conectar con la Federación Andaluza», elige tu delegación y pulsa «🔎 Buscar mi equipo» (o elige tú la competición y el grupo). La clasificación y los resultados se ponen solos y se actualizan al abrirla. En «Ver jornada» ves cualquier jornada.",
          go: () => {
            if (state.draft) return;
            lgAbre();
          },
        },
        {
          el: '#infoBody [data-lg="pegaT"]',
          t: "3. En el resto de España",
          p: "Guarda el enlace de tu liga en la web de tu federación, ábrela desde aquí, copia la clasificación o los resultados de la jornada y pégalos: la app los reconoce sola.",
        },
        {
          el: '#infoBody [data-lg="mano"]',
          t: "4. O a mano",
          p: "También puedes apuntar los resultados a mano y la app calcula la tabla. Tus partidos de liga con resultado se suman solos.",
        },
        {
          t: "¡Listo!",
          p: "Tu equipo sale en verde y puedes mandar la clasificación por WhatsApp. Verla y apuntar a mano es gratis; pegar o actualizar desde la federación, 4 días al mes en el plan gratuito e ilimitado con Pro.",
        },
      ],
      fin: () => $("info").classList.add("hidden"),
    },
  };
  function ftutVisto(id) {
    try {
      return !!localStorage.getItem("mf_ftut:" + id);
    } catch (e) {
      return false;
    }
  }
  function ftutAbre(id) {
    let T = FTUT[id];
    if (!T || viendo) return;
    let b = $("tut");
    if (b) b.remove();
    $("info").classList.add("hidden");
    tutSteps = T.pasos;
    tutId = id;
    tutFin = T.fin || null;
    tutI = 0;
    tutShow();
  }
  /* Lista de tutoriales, del más nuevo al más antiguo */
  function ftutListaHtml() {
    let ids = Object.keys(FTUT).sort((a, b) => vcmp(FTUT[b].v, FTUT[a].v));
    return `<p>Cada tutorial te va señalando en la pantalla dónde tocar y qué hace cada cosa. No se cambia nada mientras miras.</p><div class="ftut-l">${ids
      .map(
        (id) =>
          `<button type="button" class="secondary" data-ftut="${id}"><b>▶ ${esc(FTUT[id].t)}</b><small>${esc(FTUT[id].p)}${ftutVisto(id) ? " · ✓ Ya lo has visto" : ""}</small></button>`,
      )
      .join("")}<button type="button" class="secondary" data-acct="tutorial"><b>▶ Tutorial de bienvenida</b><small>Un repaso de toda la app, sección por sección.</small></button></div>`;
  }
  document.addEventListener("click", (e) => {
    let b = e.target.closest && e.target.closest("[data-ftut]");
    if (!b) return;
    e.preventDefault();
    e.stopPropagation();
    ftutAbre(b.dataset.ftut);
  }, true);
  document.addEventListener("click", (e) => {
    let b = e.target.closest && e.target.closest("[data-tut]");
    if (!b || tutI < 0) return;
    e.stopPropagation();
    let k = b.dataset.tut;
    if (k === "skip") return tutClose();
    if (k === "prev") tutI = Math.max(0, tutI - 1);
    else if (tutI === tutSteps.length - 1) return tutClose();
    else tutI++;
    tutShow();
  }, true);
  document.addEventListener("keydown", (e) => {
    if (tutI < 0) return;
    if (e.key === "Escape") tutClose();
    else if (e.key === "ArrowRight" && tutI < tutSteps.length - 1) {
      tutI++;
      tutShow();
    } else if (e.key === "ArrowLeft" && tutI > 0) {
      tutI--;
      tutShow();
    }
  });
  window.addEventListener("resize", () => {
    if (tutI >= 0) tutPinta();
  });
  /* v11.18: «Pasar a Pro» desde Mi cuenta o desde el aviso no es por haber llegado al límite */
  let proElegido = false;
  function showInfo(k) {
    let t, h;
    if (k === "proteam") {
      t = "Plan Pro";
      h = `<p>En el plan gratuito tienes <b>un equipo</b> en cada modalidad.</p><p>Con el <b>plan Pro</b> puedes llevar <b>varios equipos</b> en Fútbol 7, Fútbol 11 y Fútbol sala, cada uno con su plantilla y sus partidos, y además jugadores y partidos ilimitados.</p>${precioProHtml()}<div class="stack">${proBtn()}${codBtn()}${clubLinkBtn()}</div>`;
    } else if (k === "proentreno") {
      t = "Plan Pro";
      h = `<p>En el plan gratuito puedes guardar hasta <b>${MODES[state.mode].maxE} entrenamientos</b> en cada modalidad. Para hacer sitio, borra alguno antiguo.</p><p>Con el <b>plan Pro</b> tienes <b>entrenamientos ilimitados</b> para llevar la asistencia de toda la temporada, además de jugadores y partidos ilimitados y varios equipos.</p>${precioProHtml()}<div class="stack">${proBtn()}${codBtn()}${clubLinkBtn()}</div>`;
    } else if (k === "pro") {
      let M = MODES[state.mode];
      t = "Plan Pro";
      let porLimite = !proElegido;
      proElegido = false;
      h = `${porLimite ? `<p>Has llegado al límite del plan gratuito en <b>${esc(MN())}</b>: hasta ${M.maxP} jugadores y ${M.maxM} partidos.${plan !== "pro" && roster().length > M.maxP ? " Tus " + roster().length + " jugadores se quedan guardados, pero con el plan gratuito no puedes añadir más." : ""}</p>` : `<p>Puedes pagarlo <b>al año</b> (lo que más ahorra) o <b>al mes</b>, sin permanencia.</p>`}<p>Con el <b>plan Pro</b> tienes <b>jugadores y partidos ilimitados</b> y <b>varios equipos</b> en Fútbol 7, Fútbol 11 y Fútbol sala, y todas las novedades.</p>${precioProHtml()}<div class="stack">${proBtn()}${codBtn()}${clubLinkBtn()}</div>`;
    } else if (k === "account") {
      delStep = false;
      t = "Mi cuenta";
      h = `${miPerfilHtml()}<p>Sesión iniciada como <b>${esc(curEmail)}</b></p><p>Plan: <b>${plan === "pro" ? (club && club.activo ? "Pro · gracias a tu club" : enPrueba() ? "Pro · modo prueba" : "Pro · sin límites") : "Gratuito"}</b></p>${enPrueba() ? `<p class="pro-fin">Estás en <b>modo prueba</b>: tienes el plan Pro gratis hasta el <b>${esc(fechaLarga(pruebaHasta))}</b> (${diasQuedan(pruebaHasta) === 1 ? "queda 1 día" : "quedan " + diasQuedan(pruebaHasta) + " días"}). Después pasarás al plan gratuito.</p>` : ""}${plan === "pro" && proHasta ? `<p class="pro-fin">Has cancelado tu suscripción. Tu plan Pro estará activo hasta el <b>${esc(fechaLarga(proHasta))}</b>; después pasarás al plan gratuito. Si cambias de idea, puedes reactivarla en «Gestionar o cancelar mi suscripción».</p>` : ""}${plan === "pro" ? "" : usageHtml()}<div class="stack">${enAndroid ? "" : plan === "pro" ? (enPrueba() && !(club && club.activo) ? '<button type="button" class="primary" data-info="pro">Seguir con Pro después de la prueba</button>' : c.portalUrl && (pagoActivo || stripeCliente) ? `<a class="secondary" href="${esc(c.portalUrl + (c.portalUrl.includes("?") ? "&" : "?") + "prefilled_email=" + encodeURIComponent(curEmail) + "&locale=es")}" target="_blank" rel="noopener" data-pro-portal>Gestionar o cancelar mi suscripción</a>` : "") : '<button type="button" class="primary" data-info="pro">Pasar a Pro · desde 3,33 €/mes</button>'}${codBtn()}<button type="button" class="secondary" data-info="club">${club ? "Mi club: " + esc(club.nombre) : "Plan para clubes"}</button><button type="button" class="secondary" data-acct="entrenos" aria-pressed="${entrenosOn()}">${entrenosOn() ? "Desactivar el control de entrenamientos" : "Activar el control de entrenamientos"}</button>${bioPuede || (bioCfg() && bioCfg().uid === curUser) ? `<button type="button" class="secondary" data-acct="bio" aria-pressed="${!!(bioCfg() && bioCfg().uid === curUser)}">${bioCfg() && bioCfg().uid === curUser ? "Desactivar entrar con " + esc(bioNombre()) : "Entrar con " + esc(bioNombre())}</button>` : ""}${dispOk ? `<button type="button" class="secondary" data-dsp-ver>Mis dispositivos</button>` : ""}<button type="button" class="secondary" data-info="ayuda">Guía de uso</button><button type="button" class="secondary" data-acct="tutorial">Ver el tutorial</button>${viendo ? "" : '<button type="button" class="secondary" data-info="tutoriales">Tutoriales paso a paso</button>'}<button type="button" class="secondary" data-acct="novedades">Novedades de esta versión</button><button type="button" class="secondary" data-acct="export">Descargar mis datos</button><button type="button" class="secondary" data-info="privacy">Política de privacidad</button><button type="button" class="secondary" data-info="terms">Términos de uso</button><button type="button" class="secondary" data-acct="logout">Cerrar sesión</button><button type="button" class="danger" data-acct="delete">Borrar mi cuenta y mis datos</button></div>`;
    } else if (k === "club") {
      t = club ? club.nombre : "Plan para clubes";
      h = clubHtml();
    } else if (k === "valora") {
      t = "¿Nos ayudas?";
      h = `<p>Mi Fútbol JV32 lo hace una sola persona y acaba de salir en <b>Google Play</b>. Si la app te está siendo útil, una <b>valoración</b> con un par de palabras ayuda muchísimo a que otros entrenadores la encuentren.</p><p class="muted">Tarda 10 segundos. Gracias.</p><div class="stack"><a class="primary" href="${esc(valoraUrl())}" target="_blank" rel="noopener" data-valora="si">Valorar en Google Play</a><button type="button" class="secondary" data-valora="luego">Ahora no</button><button type="button" class="secondary" data-valora="no">No, gracias</button></div>`;
    } else if (k === "codigo") {
      t = "Código promocional";
      h = codigoHtml();
    } else if (k === "ayuda") {
      t = "Guía de uso";
      h = ayudaHtml();
    } else if (k === "novedades") {
      let n = novedades || { version: appVer(), todas: [] },
        V = novVer || { lista: novDesde(n, null) },
        vs = new Set(V.lista.map((x) => x.v)).size;
      if (V.todas) {
        t = "Todas las novedades";
        h = `<p>Lo que ha ido llegando a Mi Fútbol JV32, de lo más nuevo a lo más antiguo:</p>`;
      } else if (vs > 1) {
        t = "Novedades desde tu última versión";
        h = `<p>Tenías la versión <b>${esc(V.desde)}</b>. Esto es todo lo nuevo desde entonces:</p>`;
      } else {
        t = "Novedades · versión " + n.version;
        h = `<p>Esto es lo nuevo en Mi Fútbol JV32:</p>`;
      }
      if (V.aviso && V.aviso.length) ftAvCuenta(V.aviso);
      h = (V.aviso && V.aviso.length ? ftAvisoHtml(V.aviso) : "") + h;
      h += `${novHtml(V.lista)}<div class="stack"><button type="button" class="primary" data-acct="novedades-ok">Entendido</button>${V.todas || n.todas.length <= V.lista.length ? "" : '<button type="button" class="secondary" data-acct="novedades-todas">Ver novedades anteriores</button>'}</div>`;
      novVer = null;
    } else if (k === "ftaviso") {
      t = ftAvAhora.length > 1 ? "Tutoriales nuevos" : "Tutorial nuevo";
      h = `${ftAvisoHtml(ftAvAhora)}<div class="stack"><button type="button" class="secondary" data-acct="novedades-ok">Ahora no</button></div><p class="muted">Los tienes siempre en «Mi cuenta › Tutoriales paso a paso».</p>`;
      ftAvCuenta(ftAvAhora);
      ftAvAhora = [];
    } else if (k === "tutoriales") {
      t = "Tutoriales paso a paso";
      h = ftutListaHtml();
    } else [t, h] = legalHtml(k);
    $("infoTitle").textContent = t;
    $("infoBody").innerHTML = h;
    $("info").classList.remove("hidden");
    $("infoBody").scrollTop = 0;
    if ((k === "pro" || k === "proteam") && !pagoActivo && !enAndroid)
      checkWaitlist();
  }
  /* v11.28: códigos promocionales (supabase-codigos.sql): Pro gratis unos días, sin tarjeta */
  function codBtn() {
    return plan === "pro" || (club && club.activo) ? "" : '<button type="button" class="secondary" data-info="codigo">Tengo un código promocional</button>';
  }
  function codigoHtml() {
    if (plan === "pro")
      return `<p>Ya tienes el plan Pro${enPrueba() ? " (modo prueba hasta el <b>" + esc(fechaLarga(pruebaHasta)) + "</b>)" : ""}. Los códigos promocionales son para quien está en el plan gratuito.</p>`;
    return `<p>¿Te han pasado un <b>código promocional</b>? Escríbelo aquí y tendrás el <b>plan Pro gratis</b> unos días, <b>sin tarjeta</b> y sin compromiso. Al acabar vuelves solo al plan gratuito y no pierdes nada de lo que hayas guardado.</p><label>Código<input id="codPro" maxlength="30" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="Ej.: JV32PLAY"></label><p class="muted" id="codMsg" role="status"></p><div class="stack"><button type="button" class="primary" data-acct="codigo-canjear">Canjear el código</button></div>`;
  }
  const COD_MSG = {
    no_existe: "Ese código no existe o ya no está activo. Revisa que esté bien escrito.",
    caducado: "Ese código ya ha caducado.",
    agotado: "Ese código ya se ha usado todas las veces posibles.",
    ya_usado: "Ya usaste este código con tu cuenta. Cada código solo se puede usar una vez.",
    ya_pro: "Ya tienes el plan Pro, no hace falta el código.",
  };
  async function canjearCodigo(btn) {
    let inp = $("codPro"), msg = $("codMsg");
    let cod = ((inp && inp.value) || "").replace(/\s+/g, "").toUpperCase();
    if (!cod) {
      if (msg) msg.textContent = "Escribe el código.";
      if (inp) inp.focus();
      return;
    }
    btn.disabled = true;
    let r;
    try {
      r = await db.rpc("canjear_codigo", { p_codigo: cod });
    } catch (e) {
      r = { error: e };
    }
    btn.disabled = false;
    let d = r && !r.error && r.data;
    if (!d || !d.r) {
      if (msg) msg.textContent = "No se ha podido comprobar el código. Revisa tu conexión y vuelve a probar.";
      return;
    }
    if (d.r !== "ok") {
      if (msg) msg.textContent = COD_MSG[d.r] || COD_MSG.no_existe;
      return;
    }
    await loadPlan();
    showInfo("account");
    render();
    let hasta = pruebaHasta || d.hasta;
    note(`¡Código canjeado! Tienes el plan Pro gratis${hasta ? " hasta el " + fechaLarga(hasta) : ""}: jugadores, partidos y equipos ilimitados y todo sin límites. Después vuelves al plan gratuito sin perder nada.`, true);
  }
  document.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && e.target && e.target.id === "codPro") {
      e.preventDefault();
      let b = document.querySelector('#info [data-acct="codigo-canjear"]');
      if (b && !b.disabled) b.click();
    }
  });
  function clubLinkBtn() {
    return club ? "" : '<button type="button" class="secondary" data-info="club">¿Tu club paga la app? Plan para clubes</button>';
  }
  const pagoClubActivo = (c.clubPacks || []).some((p) => p.url && (!/\/test_/.test(p.url) || probarPago));
  function clubPackLink(p) {
    return (
      p.url +
      (p.url.includes("?") ? "&" : "?") +
      "client_reference_id=club_" + encodeURIComponent(club.id) +
      "&prefilled_email=" + encodeURIComponent(curEmail) +
      "&locale=es"
    );
  }
  function clubPacksHtml(conPago) {
    /* v11.37: en la app de Android no se paga, pero se explica dónde contratar el pack */
    if (enAndroid) return '<p class="hint">El pack del club se contrata desde el navegador, en app.monetizaplus.com › Mi cuenta › Plan para clubes. Después funciona también en esta app.</p>';
    let packs = c.clubPacks || [];
    if (!packs.length) return "";
    return `<div class="packs">${packs
      .map((p) => {
        let precio = `<span class="pk-n">${p.plazas} entrenadores</span><span class="pk-p">${esc(p.precio)} €<small>/año</small></span><span class="pk-u">${(parseFloat(String(p.precio).replace(",", ".")) / p.plazas).toFixed(2).replace(".", ",")} € por entrenador</span>`;
        return conPago && pagoClubActivo
          ? `<a class="pack" href="${esc(clubPackLink(p))}" target="_blank" rel="noopener" data-club-pay>${precio}</a>`
          : `<div class="pack">${precio}</div>`;
      })
      .join("")}</div><p class="muted">IVA incluido · renovación anual · cancela cuando quieras. El encargado ocupa una de las plazas del pack.${conPago && !pagoClubActivo ? ` Muy pronto podrás contratarlo desde aquí; mientras, escríbenos a ${esc(c.contactEmail || "")}.` : ""}</p>`;
  }
  function clubHtml() {
    const privado =
      '<p class="pro-fin">Los entrenadores <b>no ven nada de los demás</b>. Solo el <b>supervisor del club</b> (el encargado y quien él nombre) puede <b>ver, sin cambiar nada</b>, los equipos, jugadores, partidos, alineaciones, convocatorias y entrenamientos de cada entrenador que lo acepte. Nunca ve tu contraseña ni los datos de tu cuenta.</p>';
    if (!club)
      return `<p>Con el <b>plan para clubes</b>, el club paga una sola suscripción y <b>todos sus entrenadores tienen el plan Pro</b>.</p>${privado}<h3>Me ha dado un código mi club</h3><label>Código del club<input id="clubCod" autocomplete="off" autocapitalize="characters" maxlength="14" placeholder="Ej.: K7M2Q9XA4P"></label><label class="chk"><input type="checkbox" id="clubAcepto"><span>Acepto que el supervisor del club vea mis equipos, jugadores, partidos y entrenamientos (solo mirar, sin poder cambiarlos). Puedo dejar de compartirlos cuando quiera.</span></label><div class="stack"><button type="button" class="primary" data-acct="club-unirse">Unirme al club</button></div><h3>Soy el encargado del club</h3><p>Crea el club, paga el pack y después comparte el código con tus entrenadores.</p>${clubPacksHtml(false)}<label>Nombre del club<input id="clubNom" maxlength="60" autocomplete="organization"></label><div class="stack"><button type="button" class="secondary" data-acct="club-crear">Crear el club</button></div>`;
    let estado = club.activo
      ? `<p>Estado: <b>activo</b>${club.soy_admin ? ` · ${club.usadas} de ${club.plazas} plazas ocupadas (tú ocupas una)` : ""}. ${club.soy_admin ? "Todos los entrenadores del club tienen el plan Pro." : "Tienes el plan Pro gracias a tu club."}</p>${club.pro_hasta ? `<p class="pro-fin">La suscripción del club está cancelada. El plan Pro del club estará activo hasta el <b>${esc(fechaLarga(club.pro_hasta))}</b>.</p>` : ""}`
      : `<p>Estado: <b>pendiente de pago</b>. ${club.soy_admin ? (club.plazas > 0 ? "La suscripción del club ha terminado. Elige otra vez un pack para que todos los entrenadores vuelvan a tener el plan Pro." : "Primero elige y paga el pack. En cuanto esté pagado, tus entrenadores podrán unirse con el código y todos tendréis el plan Pro.") : "Cuando el club pague, tendrás el plan Pro."}</p>`;
    if (!club.soy_admin)
      return `${escudoVer()}${estado}${compartirHtml()}${club.soy_supervisor ? supervisarHtml() : privado}${perfilEnClub()}<div class="stack"><button type="button" class="danger" data-acct="club-salir">Salir del club</button></div>`;
    let enlace = location.origin + location.pathname + "?club=" + encodeURIComponent(club.codigo);
    let wa = "https://wa.me/?text=" + encodeURIComponent(`Únete al club ${club.nombre} en Mi Fútbol JV32 y tendrás el plan Pro. Entra en Mi cuenta › Plan para clubes y escribe este código: ${club.codigo}\n${enlace}`);
    let lista = arbolHtml(club.miembros || [], true);
    let pago = enAndroid
      ? ""
      : club.activo
        ? c.portalUrl && club.pagado
          ? `<a class="secondary" href="${esc(c.portalUrl + (c.portalUrl.includes("?") ? "&" : "?") + "prefilled_email=" + encodeURIComponent(curEmail) + "&locale=es")}" target="_blank" rel="noopener" data-pro-portal>Gestionar la suscripción del club</a>`
          : ""
        : "";
    return `${escudoVer()}${estado}<h3>Código para tus entrenadores</h3><p class="club-cod">${esc(club.codigo)}</p><p class="muted">Cada entrenador entra con su propia cuenta en «Mi cuenta › Plan para clubes» y escribe este código.</p><div class="hbtns"><button type="button" class="secondary" data-acct="club-copiar">Copiar</button><a class="secondary" href="${esc(wa)}" target="_blank" rel="noopener">WhatsApp</a><button type="button" class="secondary" data-acct="club-codigo">Cambiar</button></div>${club.activo ? (club.usadas >= club.plazas ? `<p class="pro-fin">Ya no quedan plazas libres en el pack del club. Si necesitáis un pack más grande, escríbenos${c.contactEmail ? " a " + esc(c.contactEmail) : ""} y te lo cambiamos.</p>` : "") : `<h3>Elige el pack del club</h3>${clubPacksHtml(true)}`}<h3>Entrenadores del club</h3>${privado}${club.soy_supervisor && club.activo ? '<p class="muted">Toca a un entrenador para ver sus datos. Pulsa «Hacer supervisor» para que otra persona del club (por ejemplo, el director deportivo) también pueda verlos.</p>' : ""}${lista}${compartirHtml()}${escudoEditar()}${perfilEnClub()}<div class="stack">${pago}${club.activo ? "" : '<button type="button" class="danger" data-acct="club-borrar">Borrar el club</button>'}</div>`;
  }
  /* Supervisor del club (supabase-supervisor.sql). Si el servidor aún no lo tiene,
     mi_club no trae «comparto» y no se muestra nada de esto. */
  function compartirHtml() {
    if (!club || club.comparto === undefined) return "";
    if (club.soy_admin && club.comparto === false && !(club.miembros || []).some((m) => m.supervisor && !m.admin)) return "";
    return club.comparto
      ? `<h3>Supervisor del club</h3><p>Compartes tus datos con el supervisor del club: puede ver tus equipos, jugadores, partidos y entrenamientos, pero no cambiarlos. Los demás entrenadores no ven nada.</p><div class="stack"><button type="button" class="secondary" data-acct="club-nocompartir">Dejar de compartir mis datos</button></div>`
      : `<h3>Supervisor del club</h3><p class="pro-fin">El supervisor de tu club (el encargado y quien él nombre) puede ver, sin cambiar nada, los equipos, jugadores, partidos, alineaciones, convocatorias y entrenamientos de los entrenadores que lo aceptan. Nunca ve tu contraseña ni los datos de tu cuenta, y los demás entrenadores no ven nada. <b>Ahora mismo no compartes tus datos.</b></p><div class="stack"><button type="button" class="primary" data-acct="club-compartir">Aceptar y compartir mis datos</button></div>`;
  }
  const verEstado = (m) =>
    m.comparte === undefined || m.id === curUser ? "" : m.comparte ? "" : " · Aún no comparte sus datos";
  const puedeVer = (m) => club.soy_supervisor && club.activo && m.comparte && m.id !== curUser;
  const fotoDe = (m) =>
    m && m.foto && String(m.foto).startsWith("data:")
      ? `<img class="avatar" src="${esc(m.foto)}" alt="">`
      : `<div class="avatar">${esc(((m && (m.nombre || m.email)) || "?")[0].toUpperCase())}</div>`;
  /* Árbol del club: arriba el escudo y el nombre, debajo cada entrenador con su foto.
     El supervisor toca a un entrenador para ver sus datos (solo lectura). */
  function arbolHtml(miembros, gestion) {
    let hojas = miembros
      .map((m) => {
        let rol = m.admin ? "Encargado" : m.supervisor ? "Supervisor" : "Entrenador";
        if (gestion && !m.admin && m.desde) rol += " · Desde el " + esc(fechaLarga(m.desde));
        /* v11.63: el email va en su propia línea y se parte si es largo, para que no se monte encima de «Ver» */
        let dentro = `${fotoDe(m)}<span><b>${esc(m.nombre || m.email || "")}</b>${m.nombre && m.email ? `<small class="an-mail">${esc(m.email)}</small>` : ""}<small>${rol}${verEstado(m)}</small></span>`;
        let per = puedeVer(m)
          ? `<button type="button" class="an-p" data-acct="club-ver" data-id="${esc(m.id)}" aria-label="Ver los datos de ${esc(m.nombre || m.email || "")}">${dentro}<em class="an-ver">Ver</em></button>`
          : `<div class="an-p">${dentro}</div>`;
        let bot = !gestion
          ? ""
          : (m.admin || m.supervisor === undefined ? "" : `<button type="button" class="lnk" data-acct="club-sup" data-id="${esc(m.id)}" data-si="${m.supervisor ? "" : "1"}" data-mail="${esc(m.email || "")}">${m.supervisor ? "Quitar supervisor" : "Hacer supervisor"}</button>`) +
            (m.admin ? "" : `<button type="button" class="lnk" data-acct="club-quitar" data-id="${esc(m.id)}" data-mail="${esc(m.email || "")}">Quitar</button>`);
        return `<li class="an">${per}${bot ? `<span class="an-b">${bot}</span>` : ""}</li>`;
      })
      .join("");
    let raiz = club.escudo ? `<img class="club-esc-p" src="${esc(club.escudo)}" alt="">` : `<span class="club-esc-p sin">${ic("shield", 22)}</span>`;
    return `<div class="arbol"><div class="arbol-r">${raiz}<b>${esc(club.nombre)}</b></div>${hojas ? `<ul>${hojas}</ul>` : '<p class="muted">Aún no hay más entrenadores en el club.</p>'}</div>`;
  }
  function supervisarHtml() {
    return `<h3>Eres supervisor del club</h3><p class="muted">${club.activo ? "Toca a un entrenador para ver sus equipos, jugadores, partidos y entrenamientos. Solo puedes mirar: no puedes cambiar nada." : "Podrás ver los datos de los entrenadores cuando el club esté pagado."}</p>${arbolHtml((club.miembros || []).filter((m) => m.id !== curUser), false)}`;
  }
  /* Escudo del club (supabase-escudo.sql). Sin ese SQL, mi_club no trae «escudo» y no se ofrece. */
  const escudoVer = () =>
    club && club.escudo ? `<div class="club-escudo"><img src="${esc(club.escudo)}" alt="Escudo de ${esc(club.nombre)}"></div>` : "";
  function escudoEditar() {
    if (!club || !club.soy_admin || !("escudo" in club)) return "";
    return `<h3>Escudo del club</h3><p class="muted">Lo verán todos los entrenadores del club, arriba junto al logo de la app.</p><div class="hbtns"><label class="secondary file-btn">${club.escudo ? "Cambiar el escudo" : "Subir el escudo"}<input type="file" id="escFile" accept="image/*"></label>${club.escudo ? '<button type="button" class="secondary" data-acct="club-escudo-quitar">Quitar</button>' : ""}</div>`;
  }
  /* Foto de perfil y nombre (supabase-escudo.sql), en «Mi cuenta» para todos.
     Si estás en un club, también los ve su supervisor, para saber de quién es cada cuenta. */
  function miPerfilHtml() {
    if (!perfil) return "";
    let quien = club
      ? "Tu foto de perfil la ves tú y el supervisor de tu club, para saber de quién es cada cuenta. Los demás entrenadores no la ven."
      : "Tu foto de perfil sale arriba en el botón de tu cuenta. Si te unes a un club, también la verá su supervisor.";
    return `<div class="perfil-c">${fotoDe({ foto: perfil.foto, nombre: perfil.nombre, email: curEmail })}<label>Tu nombre<input id="perfNom" maxlength="40" autocomplete="name" value="${esc(perfil.nombre)}" placeholder="Ej.: Luis García"></label></div><p class="muted">${quien}</p><div class="hbtns"><label class="secondary file-btn">${perfil.foto ? "Cambiar mi foto" : "Poner mi foto"}<input type="file" id="perfFoto" accept="image/*"></label>${perfil.foto ? '<button type="button" class="secondary" data-acct="perfil-foto-quitar">Quitar la foto</button>' : '<button type="button" class="secondary" data-acct="perfil-guardar">Guardar el nombre</button>'}</div>${perfil.foto ? '<div class="stack"><button type="button" class="secondary" data-acct="perfil-guardar">Guardar el nombre</button></div>' : ""}`;
  }
  const perfilEnClub = () =>
    perfil && club && club.comparto !== undefined && !perfil.foto
      ? '<p class="muted">Pon tu foto de perfil en «Mi cuenta» para que el supervisor del club sepa de quién es tu cuenta.</p><div class="stack"><button type="button" class="secondary" data-info="account">Poner mi foto</button></div>'
      : "";
  async function guardarPerfil(nombre, foto, ok) {
    let r = await db.rpc("guardar_mi_perfil", { nombre: nombre || null, foto: foto || null });
    if (r && r.error) return note(clubMsg(r.error));
    await loadPlan();
    if (club) await loadClub();
    pintarCuenta();
    showInfo("account");
    note(ok, true);
  }
  /* El botón de la cuenta, arriba, enseña tu foto si la has puesto */
  let acctIcono = null;
  /* v11.14 · Aviso 2 días antes de que termine el plan Pro: prueba gratis de tester,
     suscripción cancelada (pro_hasta) o pack del club cancelado. Las suscripciones que
     se renuevan solas no terminan, así que no salen. Se puede cerrar y vuelve al día siguiente. */
  function finProDatos() {
    if (enPrueba()) return { fin: pruebaHasta, tipo: "prueba" };
    if (club && club.activo && club.pro_hasta) return { fin: club.pro_hasta, tipo: "club" };
    if (plan === "pro" && proHasta && !(club && club.activo)) return { fin: proHasta, tipo: "cancelado" };
    return null;
  }
  const diasCal = (iso) => {
    let a = new Date(),
      b = new Date(iso);
    a.setHours(0, 0, 0, 0);
    b.setHours(0, 0, 0, 0);
    return Math.round((b - a) / 864e5);
  };
  const finProKey = (d) => `mf_finpro:${curUser}:${String(d.fin).slice(0, 10)}:${new Date().toDateString()}`;
  function finProAviso() {
    let el = $("finPro");
    if (!el) return;
    let d = finProDatos(),
      n = d && Date.parse(d.fin) > Date.now() ? diasCal(d.fin) : -1,
      cerrado = false;
    if (d && n >= 0 && n <= 2)
      try {
        cerrado = localStorage.getItem(finProKey(d)) === "1";
      } catch (e) {}
    if (!d || n < 0 || n > 2 || cerrado || viendo) {
      el.classList.add("hidden");
      el.innerHTML = "";
      return;
    }
    let cuando = n === 0 ? "<b>hoy</b>" : n === 1 ? "<b>mañana</b>" : `en <b>2 días</b> (el ${esc(fechaLarga(d.fin))})`,
      txt =
        d.tipo === "prueba"
          ? `Tu prueba gratis del plan Pro termina ${cuando}.`
          : d.tipo === "club"
            ? `El plan Pro de tu club termina ${cuando}${club.soy_admin ? ": la suscripción del club está cancelada" : ""}.`
            : `Tu plan Pro termina ${cuando}: cancelaste la suscripción.`,
      btn = enAndroid
        ? ""
        : d.tipo === "prueba"
          ? '<button type="button" class="primary" data-finpro="pro">Seguir con Pro · desde 3,33 €/mes</button>'
          : d.tipo === "cancelado" && c.portalUrl && stripeCliente
            ? `<a class="primary" href="${esc(c.portalUrl + (c.portalUrl.includes("?") ? "&" : "?") + "prefilled_email=" + encodeURIComponent(curEmail) + "&locale=es")}" target="_blank" rel="noopener" data-pro-portal>Reactivar mi suscripción</a>`
            : "";
    el.innerHTML = `<p><b>⏳ Aviso del plan Pro.</b> ${txt} Después pasarás al plan gratuito: no pierdes nada de lo guardado, solo vuelven los límites del plan gratuito.${d.tipo === "club" && !club.soy_admin ? " Habla con el encargado de tu club si queréis seguir." : ""}</p><div class="fin-acc">${btn}<button type="button" class="secondary" data-finpro="cerrar">Entendido</button></div>`;
    el.classList.remove("hidden");
  }
  document.addEventListener("click", (e) => {
    let b = e.target.closest("[data-finpro]");
    if (!b) return;
    if (b.dataset.finpro === "pro") {
      proElegido = true;
      return showInfo("pro");
    }
    let d = finProDatos();
    if (d)
      try {
        localStorage.setItem(finProKey(d), "1");
      } catch (e) {}
    finProAviso();
  });
  function pintarCuenta() {
    finProAviso();
    let b = $("acct");
    if (!b) return;
    if (acctIcono === null) acctIcono = b.innerHTML;
    let f = perfil && perfil.foto;
    b.classList.toggle("con-foto", !!f);
    b.innerHTML = f ? `<img src="${esc(f)}" alt="">` : acctIcono;
  }
  async function verEntrenador(id) {
    let r = await db.rpc("club_datos_entrenador", { entrenador: id });
    if (!r || r.error || !r.data) return note(clubMsg(r && r.error));
    let d = r.data;
    if (!viendo)
      viendo = {
        guardado: {
          players: state.players, matches: state.matches, teams: state.teams, teamsOk: state.teamsOk,
          trainings: state.trainings, trOk: state.trOk, team: state.team, tab: state.tab,
        },
      };
    viendo.id = id;
    viendo.email = d.email || "";
    viendo.m = ((club && club.miembros) || []).find((x) => x.id === id) || { email: viendo.email };
    state.players = d.jugadores || [];
    state.matches = (d.partidos || []).map((m) => ({
      ...m,
      participaciones: parseJson(m.participaciones, []),
      alineacion: parseJson(m.alineacion, {}),
    }));
    state.teams = d.equipos || [];
    state.teamsOk = true;
    state.trainings = (d.entrenamientos || []).map((x) => ({ ...x, asistencia: parseJson(x.asistencia, {}) }));
    state.trOk = true;
    state.team = {};
    state.tab = iniOn() ? "inicio" : "plantilla";
    state.draft = state.live = null;
    state.editing = null;
    document.body.classList.add("solo-ver");
    let bar = $("verBar");
    if (!bar) {
      bar = document.createElement("div");
      bar.id = "verBar";
      bar.className = "ver-bar";
      document.querySelector("main.wrap").prepend(bar);
    }
    bar.innerHTML = `<span>${viendo.m.foto ? fotoDe(viendo.m) : ic("eye", 18)}Viendo a <b>${esc(viendo.m.nombre ? viendo.m.nombre + " (" + viendo.email + ")" : viendo.email)}</b> · solo lectura</span><button type="button" class="secondary small" data-ver-salir>Volver a mis datos</button>`;
    $("info").classList.add("hidden");
    render();
    window.scrollTo(0, 0);
  }
  function salirVer() {
    if (!viendo) return;
    Object.assign(state, viendo.guardado);
    state.draft = state.live = null;
    state.editing = null;
    viendo = null;
    document.body.classList.remove("solo-ver");
    let bar = $("verBar");
    if (bar) bar.remove();
    render();
  }
  /* Mientras se mira a otro entrenador, los botones que cambian datos no hacen nada */
  const VER_BLOQUEA =
    '[data-action="add-player"],[data-action="edit-player"],[data-action="delete-player"],[data-action="add-match"],[data-action="delete-match"],[data-action="live"],[data-action="save"],[data-teamact],[data-tr="new"],[data-tr="del"],[data-tr="mark"],[data-tr="all"],[data-acct="export"],[data-imp]';
  document.addEventListener(
    "click",
    (e) => {
      if (!viendo || !e.target.closest) return;
      if (e.target.closest("[data-ver-salir]")) return salirVer();
      if (e.target.closest("#acct")) return salirVer();
      if (e.target.closest(VER_BLOQUEA)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        note(SOLO_VER);
      }
    },
    true,
  );
  async function clubAccion(w, ac) {
    if (w === "club-unirse") {
      let v = ($("clubCod").value || "").trim();
      if (!v) return note("Escribe el código que te ha dado tu club.");
      if ($("clubAcepto") && !$("clubAcepto").checked)
        return note("Para unirte al club tienes que aceptar que el supervisor del club pueda ver tus datos.");
      ac.disabled = true;
      let r = await clubRpc("unirse_club", { codigo: v, acepto: true }, true);
      if (r) note(club && club.activo ? "¡Ya estás en el club! Tienes el plan Pro." : "¡Ya estás en el club! Tendrás el plan Pro cuando el club pague.", true);
      else ac.disabled = false;
    } else if (w === "club-crear") {
      let v = ($("clubNom").value || "").trim();
      if (v.length < 2) return note(CLUB_ERR.CLUB_NOMBRE);
      ac.disabled = true;
      if (!(await clubRpc("crear_club", { nombre: v }))) ac.disabled = false;
      else note("Club creado. Ahora elige y paga el pack; después comparte el código con tus entrenadores.", true);
    } else if (w === "club-compartir") {
      if (await clubRpc("club_compartir", { si: true })) note("Gracias. El supervisor del club ya puede ver tus datos (sin cambiarlos).", true);
    } else if (w === "club-nocompartir") {
      if (!confirm("¿Dejar de compartir tus datos con el supervisor del club? El club puede decidir quitarte del club si no los compartes.")) return;
      if (await clubRpc("club_compartir", { si: false })) note("Has dejado de compartir tus datos con el supervisor.", true);
    } else if (w === "club-sup") {
      let si = !!ac.dataset.si;
      if (si && !confirm(`¿Hacer supervisor a ${ac.dataset.mail}? Podrá ver (sin cambiar) los datos de los entrenadores del club que los compartan.`)) return;
      if (await clubRpc("club_hacer_supervisor", { entrenador: ac.dataset.id, si }))
        note(si ? "Ahora es supervisor del club." : "Ya no es supervisor del club.", true);
    } else if (w === "club-ver") {
      ac.disabled = true;
      await verEntrenador(ac.dataset.id);
      ac.disabled = false;
    } else if (w === "club-salir") {
      if (!confirm("¿Salir del club? Perderás el plan Pro del club. Tus equipos, jugadores y partidos se quedan en tu cuenta.")) return;
      if (await clubRpc("salir_club")) note("Has salido del club.", true);
    } else if (w === "club-quitar") {
      if (!confirm(`¿Quitar a ${ac.dataset.mail} del club? Perderá el plan Pro del club, pero conservará su cuenta y sus datos.`)) return;
      if (await clubRpc("quitar_del_club", { entrenador: ac.dataset.id })) note("Entrenador quitado del club.", true);
    } else if (w === "club-codigo") {
      if (!confirm("¿Cambiar el código? El código antiguo dejará de valer. Los entrenadores que ya están en el club siguen en él.")) return;
      if (await clubRpc("club_cambiar_codigo")) note("Código cambiado.", true);
    } else if (w === "club-borrar") {
      if (!confirm("¿Borrar el club? Todos los entrenadores saldrán del club. Sus cuentas y sus datos no se tocan.")) return;
      if (await clubRpc("borrar_club")) note("Club borrado.", true);
    } else if (w === "club-escudo-quitar") {
      if (!confirm("¿Quitar el escudo del club?")) return;
      if (await clubRpc("club_escudo", { escudo: null })) note("Escudo quitado.", true);
    } else if (w === "club-copiar") {
      try {
        await navigator.clipboard.writeText(club.codigo);
        note("Código copiado.", true);
      } catch (e) {
        note("Código: " + club.codigo);
      }
    }
  }
  /* Subir el escudo del club o la foto del entrenador: se reduce y se guarda al momento */
  document.addEventListener("change", async (e) => {
    let t = e.target,
      f = t && t.files && t.files[0];
    if (!f || (t.id !== "escFile" && t.id !== "perfFoto")) return;
    t.disabled = true;
    try {
      if (t.id === "escFile") {
        let img = await imagenPeque(f, 256, 140000, true);
        if (await clubRpc("club_escudo", { escudo: img })) note("Escudo guardado. Ya lo ven todos los entrenadores del club.", true);
      } else {
        let img = await imagenPeque(f, 200, 50000, false);
        await guardarPerfil((($("perfNom") || {}).value || "").trim(), img, "Foto guardada.");
      }
    } catch (er) {
      note(er.message || "No se ha podido usar esa imagen. Prueba con otra.");
    }
    t.disabled = false;
    t.value = "";
  });
  $("acct").onclick = () => showInfo("account");
  $("closeInfo").onclick = () => $("info").classList.add("hidden");
  document.addEventListener("click", async (e) => {
    if (e.target.closest("[data-pro-pay]")) payPending = true;
    if (e.target.closest("[data-club-pay]")) clubPending = true;
    if (e.target.closest("[data-pro-portal]")) portalPending = true;
    let lg = e.target.closest("[data-legal]");
    if (lg) {
      e.preventDefault();
      showInfo(lg.dataset.legal);
      return;
    }
    if (e.target.id === "info") {
      $("info").classList.add("hidden");
      return;
    }
    let va = e.target.closest("#info [data-valora]");
    if (va) {
      let v = valoraLee(), w = va.dataset.valora;
      if (w === "luego") v.otra = Date.now() + 14 * 864e5;
      else v.hecho = w;
      valoraGuarda(v);
      $("info").classList.add("hidden");
      if (w === "si") note("¡Muchas gracias por tu valoración!", true);
      return;
    }
    let inf = e.target.closest("#info [data-info]");
    if (inf) {
      proElegido = inf.dataset.info === "pro";
      showInfo(inf.dataset.info);
      return;
    }
    let ac = e.target.closest("#info [data-acct]");
    if (!ac) return;
    let w = ac.dataset.acct;
    if (w.startsWith("club-")) return clubAccion(w, ac);
    if (w === "perfil-guardar" || w === "perfil-foto-quitar") {
      let quitar = w === "perfil-foto-quitar";
      if (quitar && !confirm("¿Quitar tu foto de perfil?")) return;
      return guardarPerfil(($("perfNom").value || "").trim(), quitar ? null : perfil.foto, quitar ? "Foto quitada." : "Guardado.");
    }
    if (w === "tutorial") {
      $("info").classList.add("hidden");
      tutOpen();
      return;
    }
    if (w === "entrenos") {
      let on = !entrenosOn();
      if (!on && state.trainings.length &&
        !confirm("¿Quitar la pestaña «Entrenos»? Tus entrenamientos no se borran: si la vuelves a activar, seguirán ahí."))
        return;
      setEntrenos(on);
      $("info").classList.add("hidden");
      if (on && leaveDraft()) {
        state.tab = "entrenos";
        state.draft = null;
        state.live = null;
      }
      render();
      note(on ? "Control de entrenamientos activado: lo tienes en la pestaña «Entrenos»." : "Control de entrenamientos desactivado.", true);
      return;
    }
    if (w === "bio") {
      let cfg = bioCfg();
      if (cfg && cfg.uid === curUser) {
        if (!confirm(`¿Dejar de pedir tu ${bioNombre()} al abrir la app en este dispositivo?`)) return;
        try {
          localStorage.removeItem(BIO_KEY);
        } catch (e) {}
        note(`Listo: ya no se pedirá tu ${bioNombre()} al abrir la app.`, true);
        return showInfo("account");
      }
      if (!curUser) return;
      try {
        await bioActivar();
        note(`Activado: a partir de ahora, al abrir la app en este dispositivo te pedirá tu ${bioNombre()}.`, true);
      } catch (e) {
        note(
          e && e.name === "NotAllowedError"
            ? "No se ha activado (se ha cancelado o no se ha podido comprobar). Puedes volver a probar cuando quieras."
            : `Este dispositivo no permite usar ${bioNombre()} en la app. Seguirás entrando como hasta ahora.`,
        );
      }
      return showInfo("account");
    }
    if (w === "codigo-canjear") return canjearCodigo(ac);
    if (w === "novedades-ok") {
      $("info").classList.add("hidden");
      return;
    }
    if (w === "novedades" || w === "novedades-todas") {
      let n = await novedadesCarga();
      if (n && n.todas.length) {
        if (w === "novedades-todas") novVer = { lista: n.todas, todas: true };
        showInfo("novedades");
      } else note("No hay novedades que mostrar ahora mismo.");
      return;
    }
    if (w === "waitlist") {
      let b = $("wl");
      if (b.disabled) return;
      b.disabled = true;
      let r = await db.from("interesados_pro").insert({ email: curEmail });
      if (
        r.error &&
        !/duplicate|23505|unique/i.test(
          (r.error.code || "") + (r.error.message || ""),
        )
      ) {
        b.disabled = false;
        note(r.error.message);
        return;
      }
      markWaitlisted();
      return;
    }
    if (w === "logout") {
      $("info").classList.add("hidden");
      doLogout();
    }
    if (w === "export") {
      let data = {
          exportado: new Date().toISOString(),
          email: curEmail,
          equipos: state.teams,
          jugadores: state.players,
          partidos: state.matches,
          entrenamientos: state.trainings,
          circuitos: state.circs,
          mis_ejercicios: state.ejGuard,
          directos: Object.values(liveRows),
          ...(perfil ? { perfil } : {}),
        },
        url = URL.createObjectURL(
          new Blob([JSON.stringify(data, null, 1)], {
            type: "application/json",
          }),
        ),
        a = document.createElement("a");
      a.href = url;
      a.download = "mi-futbol-jv32-datos.json";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      note("Datos descargados.", true);
    }
    if (w === "delete") {
      $("infoTitle").textContent = "Borrar mi cuenta";
      $("infoBody").innerHTML =
        `<p>Se borrarán <b>para siempre</b> tu cuenta, tus jugadores, partidos y estadísticas. No se puede deshacer. Si quieres conservar algo, descarga antes tus datos.</p>${plan === "pro" && c.portalUrl && (pagoActivo || stripeCliente) ? "<p><b>Si pagas el plan Pro</b>, cancela antes la suscripción en «Gestionar o cancelar mi suscripción»; borrar la cuenta no la cancela.</p>" : ""}<label>Escribe BORRAR para confirmar<input id="delConf" autocomplete="off"></label><div class="stack"><button type="button" class="danger" data-acct="delete2">Borrar definitivamente</button></div>`;
    }
    if (w === "delete2") {
      if ($("delConf").value.trim().toUpperCase() !== "BORRAR")
        return note("Escribe BORRAR para confirmar.");
      ac.disabled = true;
      let r = await db.rpc("borrar_mi_cuenta");
      if (r.error) {
        ac.disabled = false;
        return note(clubMsg(r.error));
      }
      $("info").classList.add("hidden");
      saliendo = true;
      try {
        localStorage.removeItem("mf_sesion_copia");
        localStorage.removeItem("mf_directo_abierto");
        localStorage.removeItem(BIO_KEY);
      } catch (e) {}
      await db.auth.signOut();
      loginNote("Tu cuenta y tus datos se han borrado.", true);
    }
  });
  $("playerForm").onsubmit = async (e) => {
    try {
      await savePlayer(e);
    } catch (x) {
      note(x.message);
    }
  };
  $("closeModal").onclick = () => $("modal").classList.add("hidden");
  function leaveDraft() {
    let d = state.draft;
    if (viendo || !d || !(d.players.length || d.rival || d.gf || d.gc)) return true;
    return confirm("Tienes un partido sin guardar. ¿Salir sin guardar?");
  }
  function playerEdit(id) {
    let p = state.players.find((x) => x.id === id);
    if (!p) return;
    state.playerId = id;
    $("playerForm").nombre.value = p.nombre;
    $("playerForm").dorsal.value = dorsal(p);
    fichaForm(p);
    $("modalTitle").textContent = "Editar jugador";
    openModal();
  }
  function openModal() {
    $("modal").classList.remove("hidden");
    setTimeout(() => {
      try {
        $("playerForm").nombre.focus();
      } catch (e) {}
    }, 30);
  }
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      $("modal").classList.add("hidden");
      $("info").classList.add("hidden");
    }
  });
  document.addEventListener("click", (e) => {
    if (state.justDragged) return;
    if (e.target.closest("[data-dismiss]")) {
      $("message").innerHTML = "";
      return;
    }
    if (e.target.id === "modal") {
      $("modal").classList.add("hidden");
      return;
    }
    let im = e.target.closest("[data-img]");
    if (im) {
      imgExport(im.dataset.img).catch((x) =>
        note("No se pudo crear la imagen: " + x.message),
      );
      return;
    }
    let tm = e.target.closest("[data-team]");
    if (tm) {
      if (tm.dataset.team === curTeam() || !leaveDraft()) return;
      pickTeam(tm.dataset.team);
      state.draft = null;
      state.live = null;
      render();
      return;
    }
    let ta = e.target.closest("[data-teamact]");
    if (ta) {
      teamAct(ta.dataset.teamact);
      return;
    }
    let mode = e.target.closest("[data-mode]"),
      tab = e.target.closest("[data-tab]"),
      a = e.target.closest("[data-action]");
    if (mode) {
      if (!leaveDraft()) return;
      state.mode = mode.dataset.mode;
      state.tab = state.tab === "inicio" ? "inicio" : "plantilla";
      state.draft = null;
      state.live = null;
      render();
    } else if (tab) {
      if (!leaveDraft()) return;
      state.tab = tab.dataset.tab;
      state.draft = null;
      state.live = null;
      render();
    } else if (a) {
      let id = a.dataset.id;
      if (a.dataset.action === "add-player") {
        if (full("p")) {
          showInfo("pro");
          return;
        }
        state.playerId = null;
        $("playerForm").reset();
        fichaForm(null);
        $("modalTitle").textContent = "Nuevo jugador";
        openModal();
      }
      if (a.dataset.action === "edit-player") playerEdit(id);
      if (a.dataset.action === "delete-player")
        remove("futbol_personal_jugadores", id);
      if (a.dataset.action === "add-match") {
        if (full("m")) {
          showInfo("pro");
          return;
        }
        state.editing = null;
        resetDraft();
      }
      if (a.dataset.action === "edit-match") {
        state.editing = id;
        resetDraft(state.matches.find((x) => x.id === id));
      }
      if (a.dataset.action === "delete-match")
        remove("futbol_personal_partidos", id);
      if (a.dataset.action === "live") openLive(id);
      if (a.dataset.action === "cancel") {
        state.draft = null;
        state.editing = null;
        render();
      }
      if (a.dataset.action === "save") saveMatch();
    }
    if (!state.draft) return;
    let slot = e.target.closest("button[data-slot]"),
      chip = e.target.closest("[data-chip]"),
      pick = e.target.closest("[data-pick]"),
      clear = e.target.closest("[data-clear]"),
      wipe = e.target.closest("[data-wipe]");
    if (slot) {
      let i = Number(slot.dataset.slot);
      if (state.selectedChip) {
        if (place(i, state.selectedChip)) {
          state.selectedChip = null;
          state.selectedSlot = null;
        }
      } else state.selectedSlot = state.selectedSlot === i ? null : i;
      render();
    } else if (chip) {
      let id = chip.dataset.chip;
      if (state.selectedSlot !== null) {
        if (place(state.selectedSlot, id)) state.selectedSlot = null;
      } else state.selectedChip = state.selectedChip === id ? null : id;
      render();
    } else if (pick && state.selectedSlot !== null) {
      if (place(state.selectedSlot, pick.dataset.pick))
        state.selectedSlot = null;
      render();
    } else if (clear && state.selectedSlot !== null) {
      unplace(state.selectedSlot);
      state.selectedSlot = null;
      render();
    } else if (wipe) {
      clearField();
      render();
    }
  });
  $("view").addEventListener("change", (e) => {
    if (e.target.id === "formation") {
      state.draft.alineacion.formation = e.target.value;
      render();
    }
    if (e.target.dataset.field)
      change(e.target.dataset.field, e.target.dataset.id, e.target);
    let d = state.draft;
    if (!d) return;
    if (e.target.id === "mdParte") {
      let v = parseInt(e.target.value);
      if (v >= 5 && v <= 60) d.alineacion.parte = v;
      else e.target.value = mdParte(d, state.editing);
    }
    if (e.target.id === "mdCap" || e.target.id === "mdGk") {
      let k = e.target.id === "mdCap" ? "capitan" : "portero";
      if (e.target.value) d.alineacion[k] = e.target.value;
      else delete d.alineacion[k];
      render();
    }
    let ds = e.target.dataset;
    if (ds.mdst) {
      let p = d.players.find((z) => z.id === ds.mdst),
        v = Math.min(999, Math.max(0, parseInt(e.target.value) || 0));
      if (p) stSet(p, ds.k, v, true);
    }
    if (ds.mdfal) {
      let v = Math.min(99, Math.max(0, parseInt(e.target.value) || 0)),
        F = { ...(d.alineacion.faltas || {}) };
      delete F.lv;
      F[ds.mdfal] = v;
      d.alineacion.faltas = F;
    }
    if (ds.mdg) {
      let L = (String(e.target.value).match(/\d+/g) || []).map(Number).filter((n) => n <= 130).sort((a, b) => a - b).slice(0, 40),
        G = { ...(d.alineacion.gmin || {}) };
      if (L.length) G[ds.mdg] = L;
      else delete G[ds.mdg];
      if (G.f || G.c) d.alineacion.gmin = G;
      else delete d.alineacion.gmin;
      e.target.value = L.join(", ");
    }
    if (ds.mdr) {
      let v = Math.min(999, Math.max(0, parseInt(e.target.value) || 0));
      if (v) d.alineacion.estR = { ...(d.alineacion.estR || {}), tir: v };
      else delete d.alineacion.estR;
    }
    let md = e.target.dataset.md;
    if (md) {
      let z = mdList(d.alineacion, md)[Number(e.target.dataset.i)],
        k = e.target.dataset.k;
      if (!z) return;
      if (k === "m") {
        let v = parseInt(e.target.value);
        z.m = v >= 0 ? Math.min(130, v) : "";
      } else if (md.endsWith("R") && k !== "n" && k !== "c") {
        let v = parseInt(e.target.value);
        z[k] = v >= 0 && v <= 99 ? String(v) : "";
      } else z[k] = k === "n" ? e.target.value.trim().slice(0, 30) : e.target.value;
      delete z.lv;
    }
  });
  $("view").addEventListener("input", (e) => {
    if (
      e.target.dataset.field &&
      ["minutes", "goals"].includes(e.target.dataset.field)
    )
      change(e.target.dataset.field, e.target.dataset.id, e.target);
    if (e.target.id === "date" && state.draft)
      state.draft.fecha = e.target.value;
    if (e.target.id === "rival" && state.draft)
      state.draft.rival = e.target.value;
    if ((e.target.id === "jorT" || e.target.id === "jorN") && state.draft) jorLee(state.draft.alineacion);
    if (e.target.id === "gf" && state.draft) state.draft.gf = e.target.value;
    if (e.target.id === "gc" && state.draft) state.draft.gc = e.target.value;
  });

  /* ===== Directo: marcador en vivo con enlace para compartir ===== */
  let liveRows = {},
    liveSkew = 0,
    liveQ = Promise.resolve(),
    pubRow = null;
  const LIVE_PARTE = { 11: 45, 7: 30, fs: 20 },
    LIVE_EST = {
      pre: "Sin empezar",
      "1T": "1ª parte",
      DES: "Descanso",
      "2T": "2ª parte",
      FIN: "Final",
    },
    liveOn = (x) => !!x && ["1T", "DES", "2T"].includes(x.estado),
    serverNow = () => Date.now() + liveSkew,
    liveUrl = (x) => location.origin + location.pathname + "?directo=" + x.id,
    anotUrl = (x) => location.origin + location.pathname + "?anotar=" + x.anotador,
    liveErr = (t) =>
      /directos|does not exist|schema cache|ver_directo/i.test(t || "")
        ? "El directo aún no está activado en la base de datos (falta ejecutar supabase-directo.sql en Supabase)."
        : t;
  async function loadLive() {
    try {
      let r = await db.from("directos").select("*");
      /* Si falla (sin cobertura) se queda lo que ya había, para no perder el directo abierto */
      if (r.error || !Array.isArray(r.data)) return;
      let viejo = liveRows;
      liveRows = {};
      r.data.forEach((x) => {
        /* El Directo que está abierto se queda como está en este móvil (puede tener un toque del
           reloj o un gol aún guardándose): si se cambiara por lo del servidor, se perdería */
        if (state.live === x.partido_id && viejo[x.partido_id]) return (liveRows[x.partido_id] = viejo[x.partido_id]);
        x._seen = new Set((Array.isArray(x.eventos) ? x.eventos : []).map((e) => e.id));
        x._clk = liveClk(x);
        liveRows[x.partido_id] = x;
      });
    } catch (e) {
      return;
    }
    /* Lo que haya apuntado el anotador con esta app cerrada pasa ahora al partido */
    liveAlTodos();
  }
  function liveChip(id) {
    let x = liveRows[id];
    return liveOn(x)
      ? `<span class="res lv">● En directo ${x.gf}-${x.gc}</span> `
      : "";
  }
  /* Huella del reloj (parte, tiempo y hora de arranque): sirve para saber si el anotador
     ha tocado el reloj desde la última vez que este móvil lo vio en el servidor */
  const liveClk = (o) => [o.estado, Math.round(Number(o.acum_ms) || 0), o.desde ? Date.parse(o.desde) : ""].join("|");
  function liveSync(row) {
    if (row && row.actualizado)
      liveSkew = Date.parse(row.actualizado) - Date.now();
  }
  function liveElapsed(x, now) {
    let t = Number(x.acum_ms) || 0;
    if (x.desde) t += Math.max(0, now - Date.parse(x.desde));
    return t;
  }
  function liveClock(x, now) {
    if (x.estado === "pre") return ["0'", "00:00"];
    if (x.estado === "DES") return ["Descanso", ""];
    if (x.estado === "FIN") return ["Final", ""];
    let ms = liveElapsed(x, now),
      min = Math.floor(ms / 60000) + (x.estado === "2T" ? x.parte_min : 0),
      ss = Math.floor(ms / 1000) % 60;
    return [
      min + 1 + "'",
      String(min).padStart(2, "0") + ":" + String(ss).padStart(2, "0"),
    ];
  }
  function liveMin(x) {
    if (x.estado === "pre") return 0;
    if (x.estado === "DES") return x.parte_min;
    if (x.estado === "FIN") return x.parte_min * 2;
    return (
      Math.floor(liveElapsed(x, serverNow()) / 60000) +
      1 +
      (x.estado === "2T" ? x.parte_min : 0)
    );
  }
  /* ===== Espectadores del directo (v11.51) =====
     Cuántas personas tienen abierto ahora el enlace del directo (marcador o vídeo). La página del enlace
     avisa cada 10 s (rpc directo_visto, que devuelve cuántos son) y el entrenador lo pregunta cada 15 s
     (rpc directo_viendo). Lo ven el entrenador y quien sigue el partido. Gratis para todos. */
  const espV = { n: {}, t: {}, err: false };
  const viendoHtml = (did) => (espV.err ? "" : `<p class="lv-viendo" data-viendo="${esc(did)}" role="status" aria-live="polite"></p>`);
  const viendoFrase = (n) => (n ? `👁 <b>${n}</b> ${n === 1 ? "persona está" : "personas están"} viendo el directo ahora` : "👁 Ahora mismo nadie tiene abierto el enlace del directo");
  function viendoTxt(did) {
    let n = espV.n[did];
    return n == null ? "👁 Contando quién te sigue…" : viendoFrase(n);
  }
  async function viendoPide(did) {
    espV.t[did] = Date.now();
    try {
      let r = await db.rpc("directo_viendo", { codigo: did });
      if (r.error) throw r.error;
      espV.n[did] = +r.data || 0;
    } catch (e) {
      /* Sin el SQL de espectadores (o sin conexión): no se enseña nada */
      if (e && /directo_viendo|function|schema/i.test(e.message || "")) espV.err = true;
    }
  }
  function viendoPinta() {
    let els = document.querySelectorAll("[data-viendo]");
    if (espV.err) return els.forEach((el) => el.remove());
    els.forEach((el) => {
      let did = el.dataset.viendo;
      if (!did) return;
      /* Cada 15 s, y enseguida al abrir el Directo o la cámara */
      if (!espV.t[did] || Date.now() - espV.t[did] > (el.dataset.h ? 15000 : 2000)) viendoPide(did).then(viendoPinta);
      let h = viendoTxt(did);
      if (el.dataset.h !== h) {
        el.dataset.h = h;
        el.innerHTML = h;
      }
    });
  }
  setInterval(() => {
    if (!document.hidden && !PUB) viendoPinta();
  }, 1000);
  function liveBoard(x, now, own) {
    let c = liveClock(x, now);
    return `<div class="lv-board"><div class="lv-team">${own ? `<input id="lvTeam" value="${esc(x.equipo)}" maxlength="60" aria-label="Nombre de tu equipo" title="Toca para cambiar el nombre de tu equipo">` : `<span>${esc(x.equipo)}</span>`}</div><div class="lv-score" role="img" aria-label="Marcador ${x.gf} a ${x.gc}"><b>${x.gf}</b><i>-</i><b>${x.gc}</b></div><div class="lv-team"><span>${esc(x.rival)}</span></div></div><div class="lv-clock${x.desde ? " run" : ""}"><span class="lv-st">${x.estado === "1T" || x.estado === "2T" ? "● " + LIVE_EST[x.estado] : x.estado === "pre" ? LIVE_EST.pre : ""}</span><b data-lvmin>${c[0]}</b><small data-lvss>${c[1]}</small></div>${liveFalBoard(x)}`;
  }
  /* Faltas acumuladas por parte (t "fa" en los eventos; r:1 = del rival; p = parte) */
  function liveFal(x) {
    let f = { n1: 0, r1: 0, n2: 0, r2: 0 };
    (Array.isArray(x.eventos) ? x.eventos : []).forEach((e) => {
      if (e.t === "fa") f[(e.r ? "r" : "n") + (e.p === 2 ? 2 : 1)]++;
    });
    return f;
  }
  const lvParte = (x) => (x.estado === "2T" || x.estado === "FIN" ? 2 : 1);
  function liveFalBoard(x) {
    let f = liveFal(x),
      h = lvParte(x),
      fn = f["n" + h],
      fr = f["r" + h],
      fs = x.modalidad === "fs";
    if (x.estado === "pre" || !(fs || f.n1 || f.r1 || f.n2 || f.r2)) return "";
    /* Fútbol sala: desde la 6ª falta acumulada de cada parte, doble penalti */
    let dp = fs ? [fn >= 5 ? x.equipo : "", fr >= 5 ? x.rival || "Rival" : ""].filter(Boolean) : [];
    return `<div class="lv-fal" aria-label="Faltas acumuladas en la ${h}ª parte: ${esc(x.equipo)} ${fn}, ${esc(x.rival || "rival")} ${fr}"><b class="${fs && fn >= 5 ? "w" : ""}">${fn}</b><span>Faltas ${h}ª parte</span><b class="${fs && fr >= 5 ? "w" : ""}">${fr}</b></div>${dp.length ? `<p class="lv-dp">⚠️ ${esc(dp.join(" y "))}: ${dp.length > 1 ? "las próximas faltas son" : "la próxima falta es"} doble penalti</p>` : ""}`;
  }
  const lvN = (n, d) => (n ? (d ? d + " " : "") + n : d ? "Dorsal " + d : "—");
  /* ===== Tiros desde el anotador (v11.39) =====
     El anotador apunta tiros (t "tp" a puerta y "tf" fuera, de un jugador; "tr" del rival) como
     eventos del directo. Este móvil los pasa a las estadísticas del jugador (st) y a los tiros del
     rival (estR.tir). alineacion.anTir [[id, t, pid]] recuerda los ya sumados: así no se suman dos
     veces y, si el anotador quita uno, se resta. No salen en la lista de jugadas ni en el enlace público. */
  const TIR_T = ["tp", "tf", "tr"];
  function anTirSync(x, m) {
    if (!x || !m || !Array.isArray(x.eventos)) return false;
    if (!m.alineacion || typeof m.alineacion !== "object") m.alineacion = {};
    let al = m.alineacion,
      hecho = Array.isArray(al.anTir) ? al.anTir : [],
      ev = x.eventos.filter((e) => e && e.an && e.id && TIR_T.includes(e.t)),
      ids = new Set(ev.map((e) => e.id)),
      ya = new Set(hecho.map((z) => z[0])),
      E = entries(m),
      ch = false,
      suma = (k, pid, d, mi) => {
        if (k === "tr") {
          let R = { ...(al.estR || {}) };
          R.tir = Math.min(999, Math.max(0, (Number(R.tir) || 0) + d));
          if (R.tir) al.estR = R;
          else delete al.estR;
          return;
        }
        let e = E.find((z) => z.id === pid);
        if (!e) return;
        stSet(e, k, d);
        if (d > 0) {
          let tm = { ...(e.stm && typeof e.stm === "object" ? e.stm : {}) },
            ml = Array.isArray(tm[k]) ? tm[k].slice() : [];
          if (ml.length < stv(e, k)) ml.push(mi);
          tm[k] = ml;
          e.stm = tm;
        }
      };
    hecho = hecho.filter((z) => {
      if (ids.has(z[0])) return true;
      suma(z[1], z[2], -1);
      ch = true;
      return false;
    });
    ev.forEach((e) => {
      if (ya.has(e.id)) return;
      suma(e.t, e.pid, 1, Number(e.m) || 0);
      hecho.push([e.id, e.t, e.pid || ""]);
      ch = true;
    });
    if (ch) {
      if (hecho.length) al.anTir = hecho.slice(-200);
      else delete al.anTir;
    }
    return ch;
  }
  /* ¿Puede el anotador de este partido apuntar tiros? Pro: siempre. Gratis: LIM.at partidos al mes
     (sin avisos: si no quedan, el anotador sigue igual, sin los botones de tiros).
     Se guarda en directos.an_tiros (supabase-anotador-tiros.sql); sin esa columna no se insiste. */
  let anTirNo = false;
  function anTirPuede(mid, gasta) {
    if (esPro()) return true;
    let q = envLee(),
      L = q.at || [];
    if (L.includes(mid)) return true;
    if (L.length >= LIM.at) return false;
    if (gasta) {
      L.push(mid);
      q.at = L;
      try {
        localStorage.setItem(envKey(), JSON.stringify(q));
      } catch (e) {}
    }
    return true;
  }
  async function anotTiros(x) {
    if (anTirNo || !x || !x.anotador || x.an_tiros || !anTirPuede(x.partido_id, false)) return;
    let r;
    try {
      r = await db.from("directos").update({ an_tiros: true }).eq("id", x.id).select("id");
    } catch (e) {
      r = { error: e };
    }
    if (r.error) {
      if (/an_tiros|schema cache|column/i.test(String(r.error.message || r.error))) anTirNo = true;
      return;
    }
    anTirPuede(x.partido_id, true);
    x.an_tiros = true;
    if (state.live === x.partido_id) render();
  }
  function liveEvents(x, own) {
    let am = {},
      all = (Array.isArray(x.eventos) ? x.eventos : []).filter((e) => e.t !== "fa" && !TIR_T.includes(e.t)).map((e) => {
        let q = e.r ? "r:" + (e.d || e.n) : e.pid || e.n;
        if (e.t === "a") am[q] = (am[q] || 0) + 1;
        return { e, a2: e.t === "a" && am[q] === 2 };
      }),
      ev = all.reverse(),
      Q = { s: "el cambio", a: "la tarjeta", r: "la tarjeta" };
    return `<div class="lv-ev">${
      ev.length
        ? ev
            .map(({ e, a2 }) => {
              let m = Number(e.m) || 0,
                rv = e.r ? ` <small class="lv-rv">${esc(x.rival)}</small>` : "",
                body =
                  e.t === "s"
                    ? `<span class="lv-sub"><span class="in">▲ ${esc(lvN(e.ni, e.di))}</span><span class="out">▼ ${esc(lvN(e.n, e.d))}</span>${rv}</span>`
                    : e.t === "a" || e.t === "r"
                      ? `<span><i class="tj ${e.t}" aria-label="Tarjeta ${e.t === "r" ? "roja" : "amarilla"}"></i>${a2 ? '<i class="tj r" aria-label="y expulsión"></i>' : ""} ${esc(lvN(e.n, e.d))}${a2 ? " <small>2ª amarilla · expulsado</small>" : e.t === "r" ? " <small>expulsado</small>" : ""}${rv}</span>`
                      : `<span>⚽ ${esc(e.t === "c" ? x.rival : e.n ? lvN(e.n, e.d) : x.equipo)}${e.t !== "c" && e.n ? ` <small>${esc(x.equipo)}</small>` : ""}</span>`;
              return `<div class="lv-e ${e.t === "c" ? "c" : e.t === "s" ? "s" : e.t === "a" || e.t === "r" ? "t " + e.t : "f"}${e.r ? " rv" : ""}"><b>${e.ds ? '<abbr title="Descanso">Desc.</abbr>' : m + "'"}</b>${body}${own ? `<button class="ib d" data-lvdel="${esc(e.id)}" aria-label="Quitar ${Q[e.t] || "el gol"} del minuto ${m}" title="Quitar">${ic("x", 18)}</button>` : ""}</div>`;
            })
            .join("")
        : '<p class="muted">Aún no hay goles, cambios ni tarjetas.</p>'
    }</div>`;
  }
  /* Quién está en el campo según los titulares y lo apuntado en el Directo */
  /* Orden del partido: 1ª parte, descanso y 2ª parte, y dentro por minuto (lo apuntado en diferido va en su sitio) */
  function lvOrden(evs, pm) {
    let fase = (e) => (e.ds ? 1 : e.p === 1 ? 0 : e.p === 2 ? 2 : Number(e.m) > pm ? 2 : Number(e.m) === pm && e.t === "s" ? 1 : 0);
    return evs
      .map((e, i) => [e, i])
      .sort((a, b) => fase(a[0]) - fase(b[0]) || (Number(a[0].m) || 0) - (Number(b[0].m) || 0) || a[1] - b[1])
      .map((z) => z[0]);
  }
  function liveCampo(m, x) {
    let on = new Set(entries(m).filter((e) => e.starter).map((e) => e.id)),
      fuera = new Set(),
      am = {};
    lvOrden(Array.isArray(x.eventos) ? x.eventos : [], Number(x.parte_min) || 45).forEach((e) => {
      if (e.r) return;
      if (e.t === "s") {
        on.delete(e.pid);
        if (e.pin && !fuera.has(e.pin)) on.add(e.pin);
      }
      if (e.t === "a") am[e.pid] = (am[e.pid] || 0) + 1;
      if (e.t === "r" || (e.t === "a" && am[e.pid] === 2)) {
        on.delete(e.pid);
        fuera.add(e.pid);
      }
    });
    return { on, fuera };
  }
  function liveView() {
    let m = state.matches.find((z) => z.id === state.live),
      x = liveRows[state.live];
    if (!m || !x) return "";
    let st = x.estado,
      run = !!x.desde,
      B = (k, t, cl = "secondary") =>
        `<button class="${cl}" data-live="${k}">${t}</button>`,
      ctl =
        st === "pre"
          ? `<label class="lv-dur">Minutos por parte${(() => { let c = catOf(m.modalidad, teamOf(m)); return c ? ` <small>(${esc(c[1])})</small>` : ""; })()}<input id="lvDur" type="number" min="5" max="60" inputmode="numeric" value="${x.parte_min}"></label>` +
            B("start", "Empezar partido", "primary")
          : st === "1T" || st === "2T"
            ? B(run ? "pause" : "resume", run ? "Pausar" : "Reanudar") +
              B(
                st === "1T" ? "half" : "end",
                st === "1T" ? "Descanso" : "Terminar partido",
                "primary",
              )
            : st === "DES"
              ? B("start2", "Empezar 2ª parte", "primary")
              : B("reopen", "Reabrir partido"),
      adj =
        st === "1T" || st === "2T"
          ? `<div class="lv-adj"><span class="muted">Ajustar minuto</span>${B("m-", "−1'")}${B("m+", "+1'")}${B("reset", "↺ Reiniciar reloj")}</div>`
          : st === "DES" || st === "FIN"
            ? `<div class="lv-adj">${B("reset", "↺ Reiniciar reloj")}</div>`
            : "",
      pick = state.livePick
        ? `<div class="lv-pick"><h3>¿Quién ha marcado?</h3><div class="slotmenu">${entries(
            m,
          )
            .map((e) => [e.id, name(e.id)])
            .sort((a, b) => a[1].localeCompare(b[1], "es"))
            .map(
              (e) =>
                `<button data-scorer="${esc(e[0])}">${esc(e[1])}</button>`,
            )
            .join(
              "",
            )}<button data-scorer="">Sin asignar</button><button class="danger" data-live="nopick">Cancelar</button></div></div>`
        : livePick2(m, x),
      al = m.alineacion || {},
      ids = entries(m).map((e) => e.id),
      gk = gkOf(al, ids),
      so = (v, ph) =>
        `<option value="">${ph}</option>` +
        ids
          .slice()
          .sort((a, b) => name(a).localeCompare(name(b), "es"))
          .map((id) => `<option value="${esc(id)}" ${id === v ? "selected" : ""}>${esc(dname(id))}</option>`)
          .join(""),
      capgk = ids.length
        ? `<div class="formgrid lv-cg"><label>Capitán<select id="lvCap">${so(al.capitan || "", "Sin capitán")}</select></label><label>Portero<select id="lvGk">${so(gk, "—")}</select></label></div>`
        : "";
    return `<section class="panel live"><div class="bar"><div><div class="kicker">Directo</div><h2>${MN()}</h2><p class="muted">${jorTxt(m.alineacion) ? esc(jorTxt(m.alineacion)) + " · " : ""}${esc(fmtDate(m.fecha))}</p></div><button class="secondary small" data-live="close">${ic("back", 18)}Volver</button></div>${liveBoard(x, serverNow(), true)}${viendoHtml(x.id)}<div class="lv-ctl">${ctl}</div>${adj}<div class="lv-ctl">${B("cam", ic("live", 18) + "Cámara: grabar el partido", "secondary lv-cam")}</div>${x.anotador ? `<div class="lv-ctl">${B("tri", "📱 Dejar en el trípode: el anotador abre la cámara", "secondary lv-cam")}</div>` : ""}${vextHtml(x)}<div class="lv-goals">${B("gf", ic("plus", 18) + "Gol nuestro", "primary")}${B("gc", ic("plus", 18) + "Gol rival")}</div>${ids.length ? ventPanel(m, x) : ""}${ids.length ? `<div class="lv-ctl lv-more">${B("sub", "🔄 Cambio")}${B("ta", '<i class="tj a"></i>Amarilla')}${B("tr", '<i class="tj r"></i>Roja')}</div>` : ""}${pick}${capgk}${liveStats(m, x)}<h3 class="lv-h">Goles, cambios y tarjetas</h3>${liveEvents(x, true)}${anotHtml(x)}<div class="lv-share"><h3>Enlace para compartir</h3><p class="muted">Quien tenga el enlace verá los equipos, el marcador, el minuto, los goleadores, los cambios, las tarjetas y las faltas acumuladas, sin necesidad de cuenta. Las estadísticas de cada jugador solo las ves tú. Se actualiza solo.</p><input id="lvUrl" readonly value="${esc(liveUrl(x))}" aria-label="Enlace del directo"><div class="lv-ctl">${B("share", ic("share", 18) + "Compartir enlace", "primary")}${B("off", "Desactivar enlace", "danger")}</div></div></section>`;
  }
  /* Estadísticas en directo: eliges qué apuntar (robo, pérdida, tiro…) y tocas al jugador */
  function liveStats(m, x) {
    let es = entries(m);
    if (!es.length) return "";
    let k = state.lvSt || "rob",
      c = liveCampo(m, x),
      al = m.alineacion || {},
      ids = es.map((e) => e.id),
      gk = gkOf(al, ids),
      srt = (a) => a.slice().sort((p, q) => name(p).localeCompare(name(q), "es")),
      on = srt(ids.filter((id) => c.on.has(id))),
      rest = srt(ids.filter((id) => !c.on.has(id))),
      btn = (id) =>
        `<button data-lvsp="${esc(id)}" class="${c.fuera.has(id) ? "off" : ""}" aria-label="${esc(ESTP.find((s) => s[0] === k)[1])}: ${esc(name(id))}"><span>${esc(dname(id))}${id === gk ? " <small>POR</small>" : ""}</span><b>${stv(es.find((e) => e.id === id), k)}</b></button>`,
      tot = (kk) => es.reduce((a, e) => a + stv(e, kk), 0),
      rt = Number((al.estR || {}).tir) || 0,
      f = liveFal(x),
      u = state.lvUndo && state.lvUndo.length;
    return `<div class="lv-stats"><h3 class="lv-h">Estadísticas</h3><p class="hint">Elige qué apuntar y toca al jugador. Primero salen los que están en el campo.</p><div class="lv-acc" role="group" aria-label="Qué apuntar">${ESTP.map((s) => `<button data-lvst="${s[0]}" class="${s[0] === k ? "on" : ""}" aria-pressed="${s[0] === k}">${s[1]}</button>`).join("")}</div><div class="lv-pl">${on.map(btn).join("")}${rest.length ? `<p class="lv-bn">${on.length ? "Banquillo" : "Convocados"}</p>` + rest.map(btn).join("") : ""}</div><div class="lv-ctl lv-rvst"><button class="secondary" data-live="rfal">Falta del rival <b>${f.r1 + f.r2}</b></button><button class="secondary" data-live="rtir">Tiro del rival <b>${rt}</b></button><button class="secondary" data-live="undo" ${u ? "" : "disabled"}>↶ Deshacer</button></div>${lvLocCtl(m)}<div class="lv-sum"><span>Robos <b>${tot("rob")}</b></span><span>Pérdidas <b>${tot("per")}</b></span><span>Tiros <b>${tot("tp") + tot("tf")}</b> <small>(${tot("tp")} a puerta)</small></span><span>Tiros rival <b>${rt}</b></span><span>Faltas <b>${f.n1 + f.n2}</b> - <b>${f.r1 + f.r2}</b></span></div></div>`;
  }
  /* Apunta un dato a un jugador; la falta además suma a las faltas acumuladas del equipo */
  function liveStat(x, m, pid, k) {
    let e = entries(m).find((z) => z.id === pid);
    if (!e) return;
    stSet(e, k, 1);
    /* Guarda también el minuto (para la hoja «Acciones» del Excel) */
    let tm = { ...(e.stm && typeof e.stm === "object" ? e.stm : {}) },
      ml = Array.isArray(tm[k]) ? tm[k].slice() : [];
    if (ml.length < stv(e, k)) ml.push(liveMin(x));
    tm[k] = ml;
    e.stm = tm;
    let u = { pid, k };
    if (k === "fal") {
      let f = liveFoulEv(x);
      if (f) u.ev = f.id;
    }
    lvUndoPush(u);
    lvLocPide(m, pid, k);
    if (u.ev) liveSave(x, () => liveMatch(x, null, 0));
    else liveStatSave(m);
  }
  function liveFoulEv(x, r) {
    if (!Array.isArray(x.eventos)) x.eventos = [];
    if (x.eventos.filter((z) => z.t === "fa").length >= 40) return null;
    let e = { id: rid(), m: liveMin(x), t: "fa", p: lvParte(x) };
    if (r) e.r = 1;
    x.eventos.push(e);
    return e;
  }
  function lvUndoPush(u) {
    state.lvUndo = (state.lvUndo || []).concat(u).slice(-30);
  }
  function liveUndo(x, m) {
    let u = (state.lvUndo || []).pop();
    if (!u) return;
    if (u.pid) {
      let e = entries(m).find((z) => z.id === u.pid);
      if (e && u.loc && Array.isArray(e.loc)) {
        let i = e.loc.map((z) => z[0]).lastIndexOf(u.k);
        if (i >= 0) e.loc = e.loc.filter((z, j) => j !== i);
        if (!e.loc.length) delete e.loc;
      }
      if (e) stSet(e, u.k, -1);
    }
    if (u.rt) {
      let R = m.alineacion.estR || {};
      R.tir = Math.max(0, (Number(R.tir) || 0) - 1);
      if (!R.tir) delete m.alineacion.estR;
    }
    if (u.ev) {
      x.eventos = (x.eventos || []).filter((z) => z.id !== u.ev);
      liveSave(x, () => liveMatch(x, null, 0));
    } else liveStatSave(m);
  }
  /* Guarda los datos del partido poco después del último toque (sin una petición por toque) */
  let lvStT = null;
  function liveStatSave(m) {
    clearTimeout(lvStT);
    lvStT = setTimeout(() => {
      liveQ = liveQ
        .then(async () => {
          let r = await db
            .from("futbol_personal_partidos")
            .update({
              participaciones: JSON.stringify(entries(m)),
              alineacion: JSON.stringify(m.alineacion),
            })
            .eq("id", m.id);
          if (r.error) note(r.error.message);
        })
        .catch((e) => note(e.message));
    }, 400);
  }
  /* ===== Ventanas de cambios (v11.11) =====
     Desde juvenil (fútbol 11) hay 3 ventanas de cambios por parte y en cada una
     entran y salen los jugadores que quieras. Se activa o quita en el Directo
     (alineacion.vent = nº de ventanas, 0 = sin ventanas). Los cambios del Directo
     llevan v (id de la ventana) y p (parte); ds:1 = hecho en el descanso (no gasta). */
  const VENT_N = 3;
  const ventDef = (m) => {
      let c = catOf(m.modalidad, teamOf(m));
      return String(m.modalidad) === "11" && c && (c[0] === "juvenil" || c[0] === "senior") ? VENT_N : 0;
    },
    ventDe = (m) => {
      let v = m && m.alineacion && m.alineacion.vent;
      return v === 0 || v === VENT_N ? v : m ? ventDef(m) : 0;
    };
  /* Ventanas usadas en cada parte. L: cambios {m, p?, v?, ds?}; pm: minutos por parte.
     Los que no traen ventana (a mano o del anotador) se juntan por minuto. */
  function ventUsadas(L, pm) {
    let g = { 1: new Map(), 2: new Map() };
    (L || []).forEach((z) => {
      if (!z || z.ds) return;
      let m = Number(z.m) || 0,
        p = z.p === 1 || z.p === 2 ? z.p : m <= pm ? 1 : 2;
      if (!z.p && m === pm) return; /* justo en el descanso: no gasta */
      let k = z.v || "m" + m;
      g[p].set(k, (g[p].get(k) || 0) + 1);
    });
    return { 1: [...g[1].values()], 2: [...g[2].values()] };
  }
  const lvSubs = (x) => (Array.isArray(x.eventos) ? x.eventos : []).filter((e) => e.t === "s" && !e.r),
    lvParteV = (x) => (x.estado === "DES" ? 0 : x.estado === "2T" || x.estado === "FIN" ? 2 : 1);
  /* Plan gratuito: control de ventanas en LIM.vt partidos al mes (Pro, ilimitado) */
  const ventPuedeVer = (id) => esPro() || (envLee().vt || []).includes(id) || envUsados("vt") < LIM.vt;
  function ventPanel(m, x) {
    let n = ventDe(m),
      ok = n && ventPuedeVer(x.partido_id),
      sw = String(m.modalidad) === "fs" ? "" : `<label class="lv-vsw"><input type="checkbox" id="lvVent" ${n ? "checked" : ""}> Ventanas de cambios (${VENT_N} por parte)</label>`;
    if (!n) return sw ? `<div class="lv-vent off">${sw}</div>` : "";
    if (!ok)
      return `<div class="lv-vent">${sw}<p class="muted lim-q">Plan gratuito: control de ventanas en ${LIM.vt} partidos al mes y este mes ya lo has usado. Los cambios se apuntan igual (varios a la vez). Con Pro, ilimitado.</p></div>`;
    let u = ventUsadas(lvSubs(x), x.parte_min),
      h = lvParteV(x),
      fila = (p) => {
        let us = u[p],
          act = h === p && x.estado !== "FIN",
          /* Diferido: con el partido terminado se apunta cualquier ventana de las dos partes */
          dif = x.estado === "FIN",
          ch = [];
        for (let i = 0; i < Math.max(n, us.length); i++) {
          let c = us[i],
            ex = i >= n ? " ex" : "";
          if (c) ch.push(`<span class="vch used${ex}" aria-label="Ventana ${i + 1} hecha, ${c} ${c > 1 ? "cambios" : "cambio"}">✓ ${i + 1}<small>${c} ${c > 1 ? "cambios" : "cambio"}</small></span>`);
          else if (dif && i === us.length) ch.push(`<button class="vch dsb" data-live="subw" data-p="${p}" aria-label="Apuntar la ventana ${i + 1} de la ${p}ª parte">${i + 1}<small>apuntar</small></button>`);
          else if (act && i === us.length) ch.push(`<button class="vch next" data-live="sub" aria-label="Ventana ${i + 1}: hacer los cambios">${i + 1}<small>${i === n - 1 ? "la última" : i === n - 2 ? "penúltima" : "toca aquí"}</small></button>`);
          else ch.push(`<span class="vch">${i + 1}</span>`);
        }
        let q = Math.max(0, n - us.length);
        return `<div class="vfila${act ? " act" : dif ? " on" : ""}"><span class="vp">${p}ª parte</span><div class="vchs">${ch.join("")}</div><span class="vq">${q ? `Quedan ${q}` : "Sin ventanas"}</span></div>`;
      };
    /* Cambios del descanso: no gastan ventana. Se pueden apuntar en el descanso o después */
    let nds = lvSubs(x).filter((e) => e.ds || (!e.p && Number(e.m) === Number(x.parte_min))).length,
      dsOk = x.estado === "DES" || x.estado === "2T" || x.estado === "FIN",
      dsF = `<div class="vfila ds${h === 0 || dsOk ? " on" : ""}"><span class="vp">Descanso</span><div class="vchs vds">${nds ? `<span class="vch used">✓ ${nds}<small>${nds > 1 ? "cambios" : "cambio"}</small></span>` : ""}${dsOk ? `<button class="vch ${h === 0 ? "next" : "dsb"}" data-live="subds" aria-label="Apuntar cambios del descanso">+ Cambio<small>del descanso</small></button>` : '<span class="vch">—</span>'}</div><span class="vq">No gasta</span></div>`;
    let pie = "";
    if (h === 0) pie = '<p class="hint">Descanso: los cambios que hagas ahora no gastan ventana.</p>';
    else if (x.estado === "FIN") pie = '<p class="hint"><b>En diferido</b>: con el partido terminado puedes apuntar cada ventana de las dos partes y los cambios del descanso, con su minuto. Pulsa la ventana que quieras.</p>';
    else if (x.estado !== "FIN") {
      let q = n - u[h].length;
      if (q === 1) pie = `<p class="lv-vw">⚠️ Te queda la <b>última ventana</b> de la ${h}ª parte: mete en ella todos los cambios que quieras hacer.</p>`;
      else if (q === 2) pie = `<p class="lv-vw s">Después de la próxima ventana solo te quedará una en la ${h}ª parte.</p>`;
      else if (q <= 0) pie = `<p class="lv-vw">Ya has usado las ${n} ventanas de la ${h}ª parte.</p>`;
    }
    return `<div class="lv-vent">${sw}${fila(1)}${dsF}${fila(2)}${pie}</div>`;
  }
  /* Cambio de varios a la vez: state.lvSub = {o: [salen], i: [entran]} en el orden tocado */
  function liveSubMulti(m, x, c, side) {
    let S = state.lvSub || (state.lvSub = { o: [], i: [] }),
      al = m.alineacion || {},
      ids = entries(m).map((e) => e.id),
      gk = gkOf(al, ids),
      srt = (a) => a.slice().sort((p, q) => name(p).localeCompare(name(q), "es")),
      B = (id, k) => {
        let L = S[k],
          j = L.indexOf(id);
        return `<button data-lvs${k}="${esc(id)}" class="${j >= 0 ? "selected" : ""}" aria-pressed="${j >= 0}">${j >= 0 ? `<b class="lvn">${j + 1}</b>` : ""}${esc(dname(id))}${id === al.capitan ? " (C)" : ""}${id === gk ? " (POR)" : ""}</button>`;
      },
      onL = srt([...c.on]),
      banL = srt(ids.filter((id) => !c.on.has(id) && !c.fuera.has(id))),
      n = ventDe(m),
      vt = n && ventPuedeVer(x.partido_id),
      ds = state.lvDs || lvParteV(x) === 0,
      fin = x.estado === "FIN",
      h = ds ? 0 : state.lvW || lvParteV(x),
      t = "🔄 Cambio",
      aviso = "";
    if (ds) {
      t = "🔄 Cambios del descanso";
      if (vt) aviso = `<p class="lv-vw s">Los cambios del descanso <b>no gastan ventana</b>.${lvParteV(x) ? " Se apuntan con el minuto del descanso." : ""}</p>`;
    } else if (vt && h && fin) {
      let k = ventUsadas(lvSubs(x), x.parte_min)[h].length + 1;
      t = `🔄 Ventana ${k} de ${n} · ${h}ª parte`;
      if (k > n) aviso = `<p class="lv-vw">Ya están apuntadas las ${n} ventanas de la ${h}ª parte. Si lo apuntas, contará como una ventana de más.</p>`;
    } else if (vt && h) {
      let k = ventUsadas(lvSubs(x), x.parte_min)[h].length + 1;
      t = `🔄 Ventana ${k} de ${n} · ${h}ª parte`;
      if (k === n) aviso = `<p class="lv-vw">⚠️ <b>Es la última ventana de la ${h}ª parte.</b> Marca ahora todos los que vayan a cambiar: después ya no podrás hacer más cambios en esta parte.</p>`;
      else if (k === n - 1) aviso = `<p class="lv-vw s">⚠️ <b>Penúltima ventana.</b> Después solo te quedará una en la ${h}ª parte.</p>`;
      else if (k > n) aviso = `<p class="lv-vw">Ya has usado las ${n} ventanas de la ${h}ª parte. Si lo apuntas, contará como una ventana de más.</p>`;
    }
    let par = S.o
        .map((o, j) => `<li><span class="out">▼ ${esc(dname(o))}</span>${S.i[j] ? `<span class="in">▲ ${esc(dname(S.i[j]))}</span>` : '<span class="muted">sin nadie que entre</span>'}</li>`)
        .join(""),
      nn = S.o.length;
    let pm = Number(x.parte_min) || 45,
      minIn =
        fin && !ds
          ? `<label class="lv-smin">Minuto del cambio <small>(diferido)</small><input id="lvSubMin" type="number" min="${state.lvW === 2 ? pm + 1 : 1}" max="${state.lvW === 1 ? pm + 15 : pm * 2 + 15}" inputmode="numeric" value="${state.lvSubMin || (state.lvW === 1 ? pm : pm * 2)}"></label>`
          : "";
    return `<div class="lv-pick lv-multi"><h3>${t}</h3>${side}${aviso}${minIn}<p class="hint">Toca a todos los que salen y a todos los que entran. Van por parejas en el orden en que los toques (1 por 1, 2 por 2…).</p><h4>▼ Salen <small>${nn ? nn + " marcados" : ""}</small></h4><div class="slotmenu">${onL.map((id) => B(id, "o")).join("") || '<span class="muted">No hay nadie en el campo.</span>'}</div><h4>▲ Entran <small>${S.i.length ? S.i.length + " marcados" : ""}</small></h4><div class="slotmenu">${banL.map((id) => B(id, "i")).join("") || '<span class="muted">No quedan suplentes convocados.</span>'}</div>${par ? `<ul class="lv-par">${par}</ul>` : ""}<div class="lv-ctl"><button class="primary" data-live="subok" ${nn ? "" : "disabled"}>${nn ? `Hacer ${nn > 1 ? nn + " cambios" : "el cambio"}` : "Marca quién sale"}</button><button class="danger" data-live="nopick">Cancelar</button></div></div>`;
  }
  function liveSubOk(m, x) {
    let S = state.lvSub || { o: [], i: [] },
      c = liveCampo(m, x);
    S.o = S.o.filter((id) => c.on.has(id));
    S.i = S.i.filter((id) => !c.on.has(id) && !c.fuera.has(id));
    if (!S.o.length) return note("Marca al menos un jugador que sale.");
    if (x.estado === "FIN" && !state.lvDs) {
      let d0 = parseInt(($("lvSubMin") || {}).value),
        pm0 = Number(x.parte_min) || 45;
      if (!(d0 >= 0 && d0 <= 130)) return note("Pon el minuto del cambio.");
      if (state.lvW === 1 && d0 > pm0 + 15) return note(`En la 1ª parte el minuto tiene que ser como mucho ${pm0} (o el de la prolongación).`);
      if (state.lvW === 2 && d0 <= pm0) return note(`En la 2ª parte el minuto tiene que ser más de ${pm0}.`);
    }
    if (S.i.length > S.o.length) return note("Entran más jugadores de los que salen. Marca también a los que salen.");
    if (!Array.isArray(x.eventos)) x.eventos = [];
    if (lvCount(x) + S.o.length > 80) return note("Demasiadas jugadas apuntadas en este partido.");
    let n = ventDe(m),
      vt = n && ventPuedeVer(x.partido_id),
      pm = Number(x.parte_min) || 45,
      fin = x.estado === "FIN" && !state.lvDs,
      dm = fin ? parseInt(($("lvSubMin") || {}).value) : NaN,
      h = state.lvDs ? 0 : fin ? state.lvW || (dm > pm ? 2 : 1) : lvParteV(x),
      v = rid(),
      mi = !h ? pm : fin ? (dm >= 0 && dm <= 130 ? dm : h === 1 ? pm : pm * 2) : liveMin(x),
      k = vt && h ? ventUsadas(lvSubs(x), x.parte_min)[h].length + 1 : 0;
    if (vt) envPuede("vt", x.partido_id);
    S.o.forEach((o, j) => {
      let e = { id: rid(), m: mi, t: "s", v, p: h || 2 };
      if (!h) e.ds = 1;
      liveWho(e, o);
      if (S.i[j]) liveWho(e, S.i[j], "i");
      x.eventos.push(e);
    });
    state.lvPick = state.lvSub = state.lvW = state.lvSubMin = null;
    state.lvDs = false;
    liveSave(x, () => liveMatch(x, null, 0));
    let q = S.o.length > 1 ? S.o.length + " cambios apuntados" : "Cambio apuntado";
    if (k && k === n) note(`${q}. Era la última ventana de la ${h}ª parte.`, true);
    else if (k && k === n - 1) note(`${q}. Te queda una sola ventana en la ${h}ª parte.`, true);
    else note(q + (h ? "." : ". No gastan ventana."), true);
  }
  /* Elegir jugadores para un cambio (varios a la vez) o una tarjeta */
  function livePick2(m, x) {
    let k = state.lvPick;
    if (!k) return "";
    let c = liveCampo(m, x),
      al = m.alineacion || {},
      ids = entries(m).map((e) => e.id),
      gk = gkOf(al, ids),
      L = (arr) =>
        arr
          .slice()
          .sort((a, b) => name(a).localeCompare(name(b), "es"))
          .map(
            (id) =>
              `<button data-lvp="${esc(id)}">${esc(dname(id))}${id === al.capitan ? " (C)" : ""}${id === gk ? " (POR)" : ""}</button>`,
          )
          .join(""),
      t,
      list,
      side = k === "sub" || k === "a" || k === "r"
        ? `<div class="lv-side" role="group" aria-label="¿De qué equipo?"><button class="${state.lvSide === "r" ? "" : "on"}" data-lvside="n">${esc(x.equipo)}</button><button class="${state.lvSide === "r" ? "on" : ""}" data-lvside="r">${esc(x.rival || "Rival")}</button></div>`
        : "",
      num = (id, l) => `<label>${l}<input id="${id}" type="number" min="0" max="99" inputmode="numeric" placeholder="Nº"></label>`;
    if (side && state.lvSide === "r") {
      t = k === "sub" ? "Cambio del rival" : `<i class="tj ${k}"></i>Tarjeta ${k === "r" ? "roja" : "amarilla"} al rival`;
      return `<div class="lv-pick"><h3>${t}</h3>${side}<div class="formgrid lv-rf">${
        k === "sub"
          ? num("lvRs", "Dorsal que sale") + num("lvRe", "Dorsal que entra")
          : num("lvRd", "Dorsal") + '<label>Nombre (opcional)<input id="lvRn" maxlength="30" autocomplete="off"></label>'
      }</div><div class="lv-ctl"><button class="primary" data-live="rok">Apuntar</button><button class="danger" data-live="nopick">Cancelar</button></div></div>`;
    }
    if (k === "sub") return liveSubMulti(m, x, c, side);
    if (k.out) {
      t = `Cambio · ¿Quién entra por ${esc(name(k.out))}?`;
      list = L(ids.filter((id) => !c.on.has(id) && !c.fuera.has(id))) || '<span class="muted">No quedan suplentes convocados.</span>';
    } else {
      t = `<i class="tj ${k}"></i>Tarjeta ${k === "r" ? "roja" : "amarilla"} · ¿A quién?`;
      list = L(ids.filter((id) => !c.fuera.has(id)));
    }
    return `<div class="lv-pick"><h3>${t}</h3>${side}<div class="slotmenu">${list}<button class="danger" data-live="nopick">Cancelar</button></div></div>`;
  }
  /* Cambio o tarjeta del rival: solo dorsales (y nombre opcional) */
  function liveRival(x) {
    let k = state.lvPick,
      v = (id) => {
        let n = parseInt(($(id) || {}).value);
        return n >= 0 && n <= 99 ? String(n) : "";
      },
      e = { id: rid(), m: liveMin(x), t: k === "sub" ? "s" : k, r: 1 };
    if (k === "sub") {
      e.d = v("lvRs");
      e.di = v("lvRe");
      if (!e.d && !e.di) return note("Pon el dorsal del que sale o del que entra.");
    } else {
      e.d = v("lvRd");
      let n = (($("lvRn") || {}).value || "").trim().slice(0, 30);
      if (n) e.n = n;
      if (!e.d && !n) return note("Pon el dorsal o el nombre del jugador.");
    }
    if (!e.d) delete e.d;
    if (!e.di) delete e.di;
    if (!Array.isArray(x.eventos)) x.eventos = [];
    if (lvCount(x) >= 80) return note("Demasiadas jugadas apuntadas en este partido.");
    x.eventos.push(e);
    state.lvPick = null;
    liveSave(x, () => liveMatch(x, null, 0));
    render();
  }
  /* Crea el directo del partido sin empezar (estado «pre»). El enlace (su id) ya vale para
     siempre: sirve para mandarlo antes del partido y es el mismo cuando empiece. */
  async function liveCrea(m) {
    let id = m.id,
      x,
      r0 = m.alineacion && m.alineacion.resultado,
      eq = teamOf(m) ? teamName(m.modalidad, teamOf(m)) : "";
    try {
      if (!eq) eq = localStorage.getItem("mf_equipo") || "";
    } catch (e) {}
    let row = {
        id: crypto.randomUUID(),
        owner_id: curUser,
        partido_id: id,
        modalidad: m.modalidad,
        equipo: eq || "Mi equipo",
        rival: String(m.rival || "").slice(0, 100),
        gf: r0 ? r0.gf : 0,
        gc: r0 ? r0.gc : 0,
        estado: "pre",
        parte_min: parteDe(m.modalidad, teamOf(m)),
        acum_ms: 0,
        desde: null,
        eventos: [],
      },
      r = await db.from("directos").insert(row).select();
    if (r.error) {
      note(liveErr(r.error.message));
      return null;
    }
    x = liveRows[id] = (r.data && r.data[0]) || row;
    x._seen = new Set((Array.isArray(x.eventos) ? x.eventos : []).map((e) => e.id));
    x._clk = liveClk(x);
    liveSync(x);
    liveJor(x, m);
    liveLug(x, m);
    return x;
  }
  /* La jornada del partido también sale en el enlace de la familia (columna directos.jornada,
     supabase-jornada.sql). Si aún no existe la columna, no pasa nada: se deja de intentar. */
  let liveJorNo = false;
  async function liveJor(x, m) {
    let jt = jorTxt(m && m.alineacion).slice(0, 40);
    if (liveJorNo || !x || !x.id || (x.jornada || "") === jt) return;
    let r;
    try {
      r = await db.from("directos").update({ jornada: jt || null }).eq("id", x.id).select("id");
    } catch (e) {
      r = { error: e };
    }
    if (r.error) {
      if (/jornada|schema cache|column/i.test(String(r.error.message || r.error))) liveJorNo = true;
      return;
    }
    x.jornada = jt;
  }
  /* El campo del partido también sale en el enlace de la familia (columna directos.lugar,
     supabase-ubicacion.sql, v11.44). Si aún no existe la columna, no pasa nada. */
  let liveLugNo = false;
  async function liveLug(x, m) {
    let c = (m && m.alineacion && m.alineacion.conv) || {},
      n = String(c.lugar || "").trim().slice(0, 120),
      g = ubGeo(c.geo),
      l = n || g ? { n, ...(g || {}) } : null;
    if (liveLugNo || !x || !x.id || JSON.stringify(x.lugar || null) === JSON.stringify(l)) return;
    let r;
    try {
      r = await db.from("directos").update({ lugar: l }).eq("id", x.id).select("id");
    } catch (e) {
      r = { error: e };
    }
    if (r.error) {
      if (/lugar|schema cache|column/i.test(String(r.error.message || r.error))) liveLugNo = true;
      return;
    }
    x.lugar = l;
  }
  /* Pone al día el directo con lo que hay ahora en el partido (rival, duración, convocados del anotador) */
  function liveAlDia(x, m) {
    let pm = parteDe(m.modalidad, teamOf(m)),
      ch = false;
    if (x.rival !== m.rival) {
      x.rival = String(m.rival || "").slice(0, 100);
      ch = true;
    }
    /* Antes de empezar, la duración sigue a la categoría del equipo */
    if (x.estado === "pre" && catOf(m.modalidad, teamOf(m)) && x.parte_min !== pm) {
      x.parte_min = pm;
      ch = true;
    }
    if (ch) liveSave(x);
    liveJor(x, m);
    liveLug(x, m);
    /* El anotador ve siempre los convocados de ahora */
    if (x.anotador && JSON.stringify(anotJug(m)) !== JSON.stringify(x.anot_jug || [])) anotGuarda(x, { anot_jug: anotJug(m) });
    /* Tiros del anotador: activarlos si se puede y sumar los que haya apuntado con la app cerrada */
    anotTiros(x);
    if (anTirSync(x, m)) liveStatSave(m);
  }
  async function openLive(id) {
    let m = state.matches.find((z) => z.id === id);
    if (!m) return;
    let x = liveRows[id];
    if (!x) {
      x = await liveCrea(m);
      if (!x) return;
    } else {
      liveAlDia(x, m);
      /* Al abrir el Directo, primero se pasa al partido lo que el anotador apuntó mientras tanto */
      liveQ = liveQ.then(() => liveAlPartido(x, true)).catch(() => {});
    }
    state.live = id;
    state.livePick = false;
    state.lvPick = null;
    state.lvUndo = [];
    render();
    window.scrollTo(0, 0);
  }
  /* Guarda en orden (una petición detrás de otra) para que no se pisen */
  function liveSave(x, after) {
    liveQ = liveQ
      .then(async () => {
        let datos = () => ({
            equipo: x.equipo,
            rival: x.rival,
            gf: x.gf,
            gc: x.gc,
            estado: x.estado,
            parte_min: x.parte_min,
            acum_ms: Math.round(Number(x.acum_ms) || 0),
            desde: x.desde,
            eventos: x.eventos,
          }),
          r,
          ch = [],
          env = null;
        if (x.anotador) {
          /* Con anotador, otra persona también apunta goles: antes de guardar se juntan
             sus goles con los de aquí, y solo se guarda si nadie ha tocado nada entretanto */
          for (let i = 0; i < 3 && !r; i++) {
            let q = await db.from("directos").select("*").eq("id", x.id),
              s = q.data && q.data[0];
            if (!s) break;
            ch = ch.concat(liveMerge(x, s));
            env = liveClk(x);
            let u = db.from("directos").update(datos()).eq("id", x.id);
            if (i < 2) u = u.eq("actualizado", s.actualizado);
            let w = await u.select();
            if (w.error || (w.data && w.data.length)) r = w;
          }
        }
        if (!r) {
          env = liveClk(x);
          r = await db.from("directos").update(datos()).eq("id", x.id).select();
        }
        if (r.error) return note(liveErr(r.error.message));
        let s = r.data && r.data[0];
        if (s) {
          liveSync(s);
          /* La hora de arranque buena es la del servidor, pero solo si el reloj no se ha tocado
             mientras se guardaba (si no, se perdía ese toque: «Reanudar» que no arrancaba) */
          if (liveClk(x) === env) x.desde = s.desde;
          x.actualizado = s.actualizado;
          x._seen = new Set((Array.isArray(s.eventos) ? s.eventos : []).map((e) => e.id));
          x._clk = liveClk(s);
          x._del = null;
        }
        for (let [pid, d] of ch) await liveMatch(x, pid, d);
        if (x._fin) {
          x._fin = false;
          await liveMatch(x, null, 0, true);
        }
        {
          let mt = state.matches.find((z) => z.id === x.partido_id);
          if (mt && anTirSync(x, mt)) {
            liveStatSave(mt);
            if (state.live === x.partido_id) x._clkSrv = true;
          }
        }
        if (x._clkSrv) {
          x._clkSrv = false;
          if (state.live === x.partido_id) render();
        }
        if (after) await after();
      })
      .catch((e) => note(e.message));
    return liveQ;
  }
  /* Junta los goles que ha apuntado el anotador (en el servidor) con lo de este móvil.
     Devuelve los goles de jugadores que hay que sumar o restar en el partido. */
  function liveMerge(x, s) {
    let loc = Array.isArray(x.eventos) ? x.eventos : [],
      srv = Array.isArray(s.eventos) ? s.eventos : [],
      seen = x._seen || new Set(),
      del = x._del || new Set(),
      ids = new Set(srv.map((e) => e.id)),
      lids = new Set(loc.map((e) => e.id)),
      ch = [],
      gol = (e, d) => {
        if (e.t === "f" || !e.t) {
          x.gf = Math.max(0, Math.min(99, x.gf + d));
          if (e.pid) ch.push([e.pid, d]);
        } else if (e.t === "c") x.gc = Math.max(0, Math.min(99, x.gc + d));
      };
    /* Lo que estaba en el servidor y ya no está lo ha quitado el anotador */
    let out = loc.filter((e) => {
      if (seen.has(e.id) && !ids.has(e.id)) {
        gol(e, -1);
        return false;
      }
      return true;
    });
    srv.forEach((e) => {
      if (!lids.has(e.id) && !del.has(e.id)) {
        out.push(e);
        gol(e, 1);
      }
    });
    if (out.length !== loc.length || out.some((e, i) => e !== loc[i])) {
      out.sort((a, b) => (Number(a.m) || 0) - (Number(b.m) || 0));
      x.eventos = out;
      x._cambio = true;
    }
    x._seen = ids;
    /* Reloj: si el anotador lo ha movido (empezar, pausar, descanso, 2ª parte, terminar) y aquí
       no se ha tocado, manda el del servidor. Si los dos lo han tocado, gana este móvil. */
    let sc = liveClk(s);
    /* Sin huella guardada no se sabe quién lo ha tocado: manda este móvil */
    if (x._clk === undefined) x._clk = sc;
    if (sc !== x._clk && liveClk(x) === x._clk) {
      if (s.estado === "FIN" && x.estado !== "FIN") x._fin = true;
      x.estado = s.estado;
      x.acum_ms = Number(s.acum_ms) || 0;
      x.desde = s.desde || null;
      if (Number(s.parte_min)) x.parte_min = Number(s.parte_min);
      x._clk = sc;
      x._cambio = x._clkSrv = true;
    }
    return ch;
  }
  /* Goles de cada jugador que vienen del directo. En el partido se apunta cuáles ya están sumados
     (alineacion.lvGol = [[id del gol, jugador]]): así no se pierden ni se cuentan dos veces,
     aunque los apunte el anotador con la app del entrenador cerrada. */
  const liveGoles = (x) => (Array.isArray(x.eventos) ? x.eventos : []).filter((e) => e && e.id && (e.t === "f" || !e.t) && e.pid);
  function liveGolSync(x, m, pid, d, r0) {
    let al = m.alineacion,
      E = entries(m),
      suma = (p, n) => {
        let e = E.find((z) => z.id === p);
        if (e) e.goals = Math.max(0, (Number(e.goals) || 0) + n);
      };
    if (!Array.isArray(al.lvGol)) {
      /* Partidos de antes de v11.40: si ya tenían resultado, los goles del directo ya estaban sumados */
      al.lvGol = r0 ? liveGoles(x).map((e) => [e.id, e.pid]) : [];
      if (r0 && pid && d) suma(pid, d);
    }
    let ahora = new Map(liveGoles(x).map((e) => [e.id, e.pid])),
      ya = new Set();
    al.lvGol = al.lvGol.filter((z) => {
      if (Array.isArray(z) && ahora.get(z[0]) === z[1] && !ya.has(z[0])) {
        ya.add(z[0]);
        return true;
      }
      if (Array.isArray(z)) suma(z[1], -1);
      return false;
    });
    ahora.forEach((p, id) => {
      if (ya.has(id)) return;
      suma(p, 1);
      al.lvGol.push([id, p]);
    });
  }
  /* Huella corta del directo (parte, marcador y lo apuntado) para saber si el partido está al día */
  const liveHuella = (x) => {
    let t = [x.estado, x.gf, x.gc, (Array.isArray(x.eventos) ? x.eventos : []).map((e) => (e && e.id) + "" + ((e && e.pid) || "")).join(",")].join("|"),
      h = 5381;
    for (let i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36) + "." + t.length;
  };
  /* Pone el partido al día con su directo cuando este móvil no lo tenía abierto (el anotador
     ha empezado, apuntado y terminado el partido con la app del entrenador cerrada o en otra pantalla).
     Devuelve true si ha cambiado algo. */
  async function liveAlPartido(x, abrir) {
    let m = x && state.matches.find((z) => z.id === x.partido_id);
    if (!m || (!abrir && state.live === x.partido_id)) return false;
    if (!m.alineacion || typeof m.alineacion !== "object") m.alineacion = {};
    let al = m.alineacion;
    if (!Array.isArray(al.lvGol) && al.resultado) {
      /* Partido de antes de v11.40 que ya tenía resultado: se da por pasado tal cual (una sola vez) */
      al.lvGol = liveGoles(x).map((e) => [e.id, e.pid]);
      if (x.estado === "FIN") al.lvFin = 1;
      al.lvH = liveHuella(x);
      await db.from("futbol_personal_partidos").update({ alineacion: JSON.stringify(al) }).eq("id", m.id);
      return false;
    }
    if (al.lvH === liveHuella(x)) return false;
    /* Sin empezar y sin nada apuntado: no hay nada que pasar */
    if (x.estado === "pre" && !x.gf && !x.gc && !(x.eventos || []).length && !al.lvH) return false;
    await liveMatch(x, null, 0);
    return true;
  }
  /* Repasa todos los directos (al abrir la app y cada poco mientras hay alguno con anotador sin terminar) */
  function liveAlTodos() {
    liveQ = liveQ
      .then(async () => {
        let ch = false;
        for (let x of Object.values(liveRows)) if (await liveAlPartido(x)) ch = true;
        let a = document.activeElement;
        if (ch && !state.live && !(a && /INPUT|SELECT|TEXTAREA/.test(a.tagName) && !a.readOnly)) render();
      })
      .catch(() => {});
    return liveQ;
  }
  /* Pasa el resultado y los goles al partido (estadísticas) */
  async function liveMatch(x, pid, d, fin) {
    let m = state.matches.find((z) => z.id === x.partido_id);
    if (!m) return;
    if (!m.alineacion || typeof m.alineacion !== "object") m.alineacion = {};
    let r0 = m.alineacion.resultado;
    /* Sin empezar (estado «pre») no hay resultado todavía: no se marca el partido como jugado */
    if (x.estado !== "pre" || x.gf || x.gc) m.alineacion.resultado = { gf: x.gf, gc: x.gc };
    liveGolSync(x, m, pid, d, r0);
    anTirSync(x, m);
    if (Number(x.parte_min)) m.alineacion.parte = Number(x.parte_min);
    /* Cambios y tarjetas del Directo al partido (lo apuntado a mano después se respeta) */
    let al = m.alineacion,
      ev = Array.isArray(x.eventos) ? x.eventos : [],
      mano = (k) => mdList(al, k).filter((z) => !z.lv),
      hay = new Set(["cambios", "tarjetas", "cambiosR", "tarjetasR"].flatMap(mano).map((z) => z.id)),
      byMin = (a, b) => (Number(a.m) || 0) - (Number(b.m) || 0),
      dv = (v) => (v == null ? "" : String(v));
    al.cambios = mano("cambios")
      .concat(ev.filter((z) => z.t === "s" && !z.r && !hay.has(z.id)).map((z) => ({ id: z.id, m: Number(z.m) || 0, sale: z.pid || "", entra: z.pin || "", lv: 1, ...(z.v ? { v: z.v } : {}), ...(z.p ? { p: z.p } : {}), ...(z.ds ? { ds: 1 } : {}) })))
      .sort(byMin);
    al.tarjetas = mano("tarjetas")
      .concat(ev.filter((z) => (z.t === "a" || z.t === "r") && !z.r && !hay.has(z.id)).map((z) => ({ id: z.id, m: Number(z.m) || 0, pid: z.pid || "", c: z.t, lv: 1 })))
      .sort(byMin);
    /* Del rival no hay plantilla: se guarda el dorsal (y el nombre si lo pones) */
    al.cambiosR = mano("cambiosR")
      .concat(ev.filter((z) => z.t === "s" && z.r && !hay.has(z.id)).map((z) => ({ id: z.id, m: Number(z.m) || 0, sale: dv(z.d), entra: dv(z.di), lv: 1 })))
      .sort(byMin);
    al.tarjetasR = mano("tarjetasR")
      .concat(ev.filter((z) => (z.t === "a" || z.t === "r") && z.r && !hay.has(z.id)).map((z) => ({ id: z.id, m: Number(z.m) || 0, d: dv(z.d), n: z.n || "", c: z.t, lv: 1 })))
      .sort(byMin);
    ["cambios", "tarjetas", "cambiosR", "tarjetasR"].forEach((k) => {
      if (!al[k].length) delete al[k];
    });
    /* Faltas acumuladas del equipo y del rival por parte (lv:1 = vienen del Directo) */
    if (ev.some((z) => z.t === "fa")) al.faltas = { ...liveFal(x), lv: 1 };
    else if (al.faltas && al.faltas.lv) delete al.faltas;
    /* Terminado (lo termine el entrenador o el anotador, aunque la app estuviera cerrada):
       los minutos se calculan una vez; si luego los cambias a mano, no se vuelven a pisar */
    if (x.estado === "FIN") {
      if (!al.lvFin) fin = true;
      al.lvFin = 1;
    } else delete al.lvFin;
    /* Huella de lo que ya se ha pasado del directo al partido */
    al.lvH = liveHuella(x);
    /* Al terminar, los minutos de cada jugador salen solos de los cambios */
    if (fin && (ev.some((z) => ["s", "a", "r"].includes(z.t) && !z.r) || entries(m).every((z) => !Number(z.minutes)))) {
      let mins = calcMin(entries(m), mdList(al, "cambios"), mdList(al, "tarjetas"), (Number(x.parte_min) || 30) * 2);
      entries(m).forEach((z) => (z.minutes = Math.round(mins[z.id] || 0)));
    }
    let r = await db
      .from("futbol_personal_partidos")
      .update({
        participaciones: JSON.stringify(entries(m)),
        alineacion: JSON.stringify(m.alineacion),
      })
      .eq("id", m.id);
    if (r.error) note(r.error.message);
  }
  const livePause = (x) => {
      x.acum_ms = liveElapsed(x, serverNow());
      x.desde = null;
    },
    liveStart = (x) => {
      x.desde = new Date(serverNow()).toISOString();
    };
  const lvCount = (x) => x.eventos.filter((z) => z.t !== "fa" && !TIR_T.includes(z.t)).length;
  function liveGoal(x, t, pid) {
    if (!Array.isArray(x.eventos)) x.eventos = [];
    if (lvCount(x) >= 80) return note("Demasiadas jugadas apuntadas en este partido.");
    let e = { id: rid(), m: liveMin(x), t };
    if (t === "f") {
      x.gf = Math.min(99, x.gf + 1);
      if (pid) liveWho(e, pid);
    } else x.gc = Math.min(99, x.gc + 1);
    x.eventos.push(e);
    liveSave(x, () => liveMatch(x, e.pid, 1));
    return e;
  }
  /* Nombre y dorsal del jugador dentro del evento (se ve en el enlace público) */
  function liveWho(e, pid, k = "") {
    let p = state.players.find((z) => z.id === pid);
    e[k ? "pin" : "pid"] = pid;
    e["n" + k] = name(pid).slice(0, 30);
    if (dorsal(p)) e["d" + k] = dorsal(p);
  }
  /* Cambio (t "s": pid sale, pin entra) o tarjeta (t "a" amarilla / "r" roja) */
  function liveIncid(x, t, pid, pin) {
    if (!Array.isArray(x.eventos)) x.eventos = [];
    if (lvCount(x) >= 80) return note("Demasiadas jugadas apuntadas en este partido.");
    let e = { id: rid(), m: liveMin(x), t };
    liveWho(e, pid);
    if (pin) liveWho(e, pin, "i");
    x.eventos.push(e);
    liveSave(x, () => liveMatch(x, null, 0));
  }
  function liveDel(x, id) {
    let e = (x.eventos || []).find((z) => z.id === id),
      q = { s: "el cambio", a: "la tarjeta", r: "la tarjeta" }[e && e.t] || "el gol";
    if (!e || !confirm(`¿Quitar ${q} del minuto ${e.m}?`)) return;
    x.eventos = x.eventos.filter((z) => z !== e);
    (x._del = x._del || new Set()).add(e.id);
    if (e.t === "c") x.gc = Math.max(0, x.gc - 1);
    else if (e.t === "f" || !e.t) x.gf = Math.max(0, x.gf - 1);
    let gol = e.t === "f" || !e.t,
      m = gol && state.matches.find((z) => z.id === x.partido_id);
    if (m) locQuitaEv(m, e.id);
    liveSave(x, () => liveMatch(x, gol ? e.pid : null, gol ? -1 : 0));
  }
  async function liveShare(x) {
    let url = liveUrl(x),
      t = `${x.equipo} - ${x.rival} · en directo`;
    if (navigator.share)
      try {
        await navigator.share({ title: t, text: t, url });
        return;
      } catch (e) {
        if (e && e.name === "AbortError") return;
      }
    try {
      await navigator.clipboard.writeText(url);
      note("Enlace copiado. Pégalo en WhatsApp o donde quieras.", true);
    } catch (e) {
      $("lvUrl").select();
      note("Copia el enlace de la casilla.", true);
    }
  }
  /* ===== Enlace del anotador (v11.8): otra persona apunta los goles desde su móvil ===== */
  function anotHtml(x) {
    let q = esPro() ? "" : `<p class="muted lim-q">Plan gratuito: anotador en ${LIM.an} partidos al mes (te quedan ${Math.max(0, LIM.an - envUsados("an"))}). Con Pro, ilimitado.</p>`;
    return `<div class="lv-share lv-anot"><h3>Anotador</h3><p class="muted">Mientras tú grabas, otra persona (el delegado, un padre…) apunta desde su móvil los goles (con quién ha marcado), los tiros a puerta y fuera de cada jugador, las faltas, los cambios y las tarjetas de los dos equipos, y puede empezar, pausar y reanudar la grabación de la cámara. El minuto se pone solo, el marcador del vídeo cambia en unos segundos y todo se guarda en el partido. No necesita cuenta.</p>${
      x.anotador
        ? `<input id="anUrl" readonly value="${esc(anotUrl(x))}" aria-label="Enlace del anotador"><div class="lv-ctl"><button class="primary" data-live="anshare">${ic("share", 18)}Enviar al anotador</button><button class="danger" data-live="anoff">Quitar el anotador</button></div><p class="hint">Con este enlace se apunta el partido: mándalo solo a quien vaya a anotar. También puede empezar, pausar, pasar al descanso y terminar el partido: el reloj es el mismo para los dos. Para la familia, usa el enlace de abajo.</p>${anTirQ(x)}`
        : `<div class="lv-ctl"><button class="secondary" data-live="anon">${ic("plus", 18)}Crear enlace de anotador</button></div>${q}`
    }</div>`;
  }
  /* Aviso del plan gratuito para los tiros desde el anotador (v11.39) */
  function anTirQ(x) {
    if (!x.anotador || anTirNo) return "";
    if (x.an_tiros) return esPro() ? "" : `<p class="muted lim-q">Plan gratuito: tiros desde el anotador en ${LIM.at} partidos al mes (este partido ya cuenta). Con Pro, ilimitado.</p>`;
    return `<p class="muted lim-q">Plan gratuito: este mes ya has usado los tiros desde el anotador en ${LIM.at} partidos. El anotador puede apuntar todo lo demás; los tiros los apuntas tú aquí. Con Pro, ilimitado. <button type="button" class="linkb" data-antir-pro>Ver el plan Pro</button></p>`;
  }
  /* Lista de convocados que verá el anotador (solo nombre y dorsal) */
  function anotJug(m) {
    return entries(m)
      .map((e) => {
        let p = state.players.find((z) => z.id === e.id),
          j = { id: e.id, n: name(e.id).slice(0, 30) };
        if (dorsal(p)) j.d = dorsal(p);
        if (e.starter) j.s = 1;
        return j;
      })
      .sort((a, b) => a.n.localeCompare(b.n, "es"))
      .slice(0, 40);
  }
  async function anotGuarda(x, datos) {
    await liveQ;
    let r = await db.from("directos").update(datos).eq("id", x.id).select();
    if (r.error)
      return note(
        /anotador|anot_jug|column|schema cache/i.test(r.error.message || "")
          ? "El anotador aún no está activado en la base de datos (falta ejecutar supabase-anotador.sql en Supabase)."
          : liveErr(r.error.message),
      );
    Object.assign(x, datos);
    let s = r.data && r.data[0];
    if (s) x.actualizado = s.actualizado;
    return true;
  }
  async function anotOn(x, m) {
    if (!envPuede("an", x.partido_id)) return;
    if (await anotGuarda(x, { anotador: crypto.randomUUID(), anot_jug: anotJug(m) })) {
      await anotTiros(x);
      render();
      anotShare(x);
    }
  }
  async function anotOff(x) {
    if (!confirm("El enlace del anotador dejará de funcionar. Los goles que haya apuntado se quedan. ¿Seguir?")) return;
    if (await anotGuarda(x, { anotador: null, anot_jug: null })) {
      render();
      note("Anotador quitado.", true);
    }
  }
  async function anotShare(x) {
    let url = anotUrl(x),
      t = `Apunta los goles de ${x.equipo} - ${x.rival}`;
    if (navigator.share)
      try {
        await navigator.share({ title: t, text: t, url });
        return;
      } catch (e) {
        if (e && e.name === "AbortError") return;
      }
    try {
      await navigator.clipboard.writeText(url);
      note("Enlace del anotador copiado. Pégalo en WhatsApp.", true);
    } catch (e) {
      let n = $("anUrl");
      if (n) n.select();
      note("Copia el enlace de la casilla.", true);
    }
  }
  /* ===== Enlaces del directo antes del partido (v11.19) =====
     Desde la lista de partidos (o al editar uno) el entrenador prepara el enlace del directo para
     la familia y el del anotador y los manda con tiempo. Son los mismos enlaces que en el Directo:
     cuando empiece el partido se ponen en marcha solos. Gratis: 3 partidos al mes; Pro: ilimitado. */
  let peId = "";
  const peFind = (id) => state.matches.find((z) => z.id === id);
  /* Partidos a los que aún se les pueden preparar enlaces: sin directo terminado y, o bien sin resultado,
     o con su directo ya creado y sin terminar (antes el Directo apuntaba 0-0 nada más tocarlo) */
  const pePuede = (m) =>
    !!m &&
    !viendo &&
    !(liveRows[m.id] && liveRows[m.id].estado === "FIN") &&
    (!(m.alineacion && m.alineacion.resultado) || !!liveRows[m.id]);
  function peCuando(m) {
    let c = (m.alineacion && m.alineacion.conv) || {},
      d = m.fecha ? trDayLabel(m.fecha).replace(/^./, (z) => z.toUpperCase()) : "";
    return [d, c.hora ? "a las " + c.hora : ""].filter(Boolean).join(" ");
  }
  function peTxtFam(m, x) {
    let w = peCuando(m),
      c = (m.alineacion && m.alineacion.conv) || {};
    return [
      `📺 *${x.equipo} - ${x.rival}* · en directo`,
      w ? `📅 ${w}` : "",
      ubLineas(c.lugar, c.geo).join("\n"),
      "",
      "Desde este enlace verás el marcador, el minuto, los goles, los cambios y las tarjetas mientras se juega. No hace falta descargar nada ni tener cuenta. Guárdalo: se pone en marcha solo cuando empiece el partido.",
      liveUrl(x),
    ]
      .filter((z, i) => z || i === 3)
      .join("\n");
  }
  function peTxtAn(m, x) {
    let w = peCuando(m);
    return [
      `✍️ *Anotador · ${x.equipo} - ${x.rival}*`,
      w ? `📅 ${w}` : "",
      "",
      "Con este enlace apuntas desde tu móvil los goles (y quién marca), las faltas, los cambios y las tarjetas. No necesitas cuenta. Guárdalo para el día del partido y ábrelo cuando empiece:",
      anotUrl(x),
    ]
      .filter((z, i) => z || i === 2)
      .join("\n");
  }
  const peWa = (t) => "https://wa.me/?text=" + encodeURIComponent(t);
  function peHtml(m, x) {
    let an = x.anotador,
      e = espDe(),
      qAn = esPro() ? "" : `<p class="muted lim-q">Plan gratuito: anotador en ${LIM.an} partidos al mes (te quedan ${Math.max(0, LIM.an - envUsados("an"))}). Con Pro, ilimitado.</p>`,
      sh = (k) => (navigator.share ? `<button type="button" class="secondary" data-pe="share-${k}">Compartir…</button>` : "");
    return `<p class="muted"><b>${esc(x.equipo)} - ${esc(x.rival)}</b>${peCuando(m) ? " · " + esc(peCuando(m)) : ""}</p><p class="muted">Manda los enlaces ahora y despreocúpate el día del partido. Son los mismos que verás en el Directo: cuando pulses «Empezar», se ponen en marcha solos.</p>${
      liveOn(x) ? '<p class="hint">El partido ya está en directo: los enlaces funcionan ya.</p>' : ""
    }<h3 class="ci-h3">📺 Para la familia y la afición</h3><p class="muted">Ven el marcador, el minuto, los goleadores, los cambios y las tarjetas (y el vídeo, si lo emites con Pro). Sin cuenta.</p><input readonly value="${esc(liveUrl(x))}" aria-label="Enlace del directo" data-peurl="f"><div class="stack"><a class="primary" data-pe="wa-f" href="${peWa(peTxtFam(m, x))}" target="_blank" rel="noopener">${ic("share", 20)}Enviar por WhatsApp</a>${sh("f")}<button type="button" class="secondary" data-pe="copy-f">Copiar el mensaje</button></div><h3 class="ci-h3">✍️ Para el anotador</h3><p class="muted">Otra persona (el delegado, un padre…) apunta desde su móvil los goles, las faltas, los cambios y las tarjetas. Mándaselo solo a quien vaya a anotar.</p>${
      an
        ? `<input readonly value="${esc(anotUrl(x))}" aria-label="Enlace del anotador" data-peurl="a"><div class="stack"><a class="primary" data-pe="wa-a" href="${peWa(peTxtAn(m, x))}" target="_blank" rel="noopener">${ic("share", 20)}Enviar al anotador por WhatsApp</a>${sh("a")}<button type="button" class="secondary" data-pe="copy-a">Copiar el mensaje</button><button type="button" class="danger" data-pe="an-off">Quitar el anotador</button></div>`
        : `<div class="stack"><button type="button" class="secondary" data-pe="an-on">${ic("plus", 20)}Crear enlace de anotador</button></div>${qAn}`
    }${
      e
        ? `<h3 class="ci-h3">👥 Para los jugadores</h3><p class="muted">En el enlace del equipo ven la convocatoria y dicen si van. Ya lo tienen; si alguien lo ha perdido, cópialo aquí.</p><div class="stack"><button type="button" class="secondary" data-pe="copy-e">Copiar el enlace del equipo</button></div>`
        : ""
    }<p class="hint">¿Quieres mandarlo todo en un solo mensaje? En la Convocatoria («Ver y enviar» o «Editar partido › Convocatoria») marca «Añadir el enlace del directo».</p>`;
  }
  /* Abre la ventana de enlaces del partido; crea el directo (sin empezar) si aún no existe */
  async function peAbre(id) {
    let m = peFind(id);
    if (!m) return;
    if (viendo) return note(SOLO_VER);
    let x = liveRows[id];
    if (!liveOn(x) && !envPuede("pe", id)) return;
    if (!x) {
      x = await liveCrea(m);
      if (!x) return;
    } else liveAlDia(x, m);
    peId = id;
    ciOpen("Enlaces del directo", peHtml(m, x));
    $("infoBody").scrollTop = 0;
    render();
  }
  function pePinta() {
    let m = peFind(peId),
      x = m && liveRows[peId];
    if (m && x && !$("info").classList.contains("hidden")) $("infoBody").innerHTML = peHtml(m, x);
  }
  async function peAct(b, ev) {
    let m = peFind(peId),
      x = m && liveRows[peId];
    if (!m || !x) return;
    let k = b.dataset.pe,
      t = k.slice(-1) === "a" ? (x.anotador ? peTxtAn(m, x) : "") : k.slice(-1) === "f" ? peTxtFam(m, x) : "";
    if (k.indexOf("wa-") === 0) return;
    if (k === "an-on") {
      if (!envPuede("an", x.partido_id)) return;
      if (await anotGuarda(x, { anotador: crypto.randomUUID(), anot_jug: anotJug(m) })) {
        await anotTiros(x);
        pePinta();
        render();
        note("Enlace del anotador creado. Mándaselo con el botón verde.", true);
      }
      return;
    }
    if (k === "an-off") {
      if (!confirm("El enlace del anotador dejará de funcionar. Lo que haya apuntado se queda. ¿Seguir?")) return;
      if (await anotGuarda(x, { anotador: null, anot_jug: null })) pePinta();
      return;
    }
    if (k === "copy-e") {
      let e = espDe();
      return e && copiaTexto(espUrl(e), "Enlace del equipo copiado.");
    }
    if (!t) return;
    if (k.indexOf("share-") === 0) {
      try {
        await navigator.share({ text: t });
      } catch (e) {}
      return;
    }
    if (k.indexOf("copy-") === 0) copiaTexto(t, "Mensaje copiado. Pégalo en WhatsApp.");
  }
  $("info").addEventListener("click", (e) => {
    let b = e.target.closest("[data-pe]");
    if (b && peId) peAct(b, e).catch((x) => note(x.message || String(x)));
  });
  $("view").addEventListener("click", (e) => {
    let b = e.target.closest("[data-peo]");
    if (!b) return;
    e.preventDefault();
    peAbre(b.dataset.peo).catch((x) => note(x.message || String(x)));
  });
  /* Al guardar un partido con los enlaces ya preparados, el directo se pone al día (rival, convocados) */
  function peTrasGuardar(id) {
    let m = peFind(id),
      x = liveRows[id];
    if (m && x && x.estado === "pre") liveAlDia(x, m);
  }
  /* Con anotador, este móvil mira cada 4 s si hay goles nuevos (para el marcador y el vídeo) */
  setInterval(() => {
    let x = state.live && liveRows[state.live];
    if (!x || !x.anotador || document.visibilityState !== "visible") return;
    liveQ = liveQ
      .then(async () => {
        let r = await db.from("directos").select("*").eq("id", x.id),
          s = r.data && r.data[0];
        /* v11.53: la cámara de este móvil le dice al anotador cómo está y hace lo que él mande */
        if (s && cam && cam.id === x.partido_id) {
          camEst(cam, camEstDe(cam));
          camSig(cam);
          camEnc(cam);
          camLen(cam);
          camEmi(cam);
          camOrden(s.cam_ord);
        } else if (s && !cam && tri && tri.id === x.partido_id) {
          /* v11.66: móvil en el trípode esperando a que el anotador abra la cámara */
          triEst("espera");
          triOrden(s.cam_ord);
        }
        if (!s || s.actualizado === x.actualizado) return;
        x._cambio = false;
        let ch = liveMerge(x, s);
        x.actualizado = s.actualizado;
        liveSync(s);
        if (!x._cambio) return;
        for (let [pid, d] of ch) await liveMatch(x, pid, d);
        if (x._fin) {
          x._fin = false;
          await liveMatch(x, null, 0, true);
        } else if (!ch.length) await liveMatch(x, null, 0);
        let a = document.activeElement;
        if (state.live === x.partido_id && !(a && /INPUT|SELECT|TEXTAREA/.test(a.tagName) && !a.readOnly)) render();
        if (cam) camBotones();
      })
      .catch(() => {});
  }, 4000);
  /* Fuera del Directo: si hay algún partido con anotador sin terminar, se mira cada 20 s (y al volver
     a la app) para que el partido se vea al día aunque lo empiece, lo apunte y lo termine el anotador */
  async function liveRefresca() {
    if (!curUser || document.visibilityState !== "visible") return;
    if (!Object.values(liveRows).some((x) => x && x.anotador && x.estado !== "FIN" && x.partido_id !== state.live)) return;
    let r;
    try {
      r = await db.from("directos").select("*");
    } catch (e) {
      return;
    }
    if (r.error || !Array.isArray(r.data)) return;
    r.data.forEach((s) => {
      let x = liveRows[s.partido_id];
      if (x && (state.live === s.partido_id || x.actualizado === s.actualizado)) return;
      s._seen = new Set((Array.isArray(s.eventos) ? s.eventos : []).map((e) => e.id));
      s._clk = liveClk(s);
      liveRows[s.partido_id] = s;
    });
    await liveAlTodos();
  }
  setInterval(liveRefresca, 20000);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") setTimeout(liveRefresca, 500);
  });
  async function liveOff(x) {
    if (
      !confirm(
        "El enlace dejará de funcionar y se borrará el directo de este partido. El resultado y los goles ya guardados en el partido se mantienen. ¿Seguir?",
      )
    )
      return;
    await liveQ;
    let r = await db.from("directos").delete().eq("id", x.id);
    if (r.error) return note(r.error.message);
    delete liveRows[x.partido_id];
    state.live = null;
    render();
    note("Enlace desactivado.", true);
  }
  document.addEventListener("click", (e) => {
    let x = state.live && liveRows[state.live];
    if (!x) return;
    let b = e.target.closest("[data-live]"),
      sc = e.target.closest("[data-scorer]"),
      dl = e.target.closest("[data-lvdel]"),
      lp = e.target.closest("[data-lvp]"),
      sd = e.target.closest("[data-lvside]"),
      lst = e.target.closest("[data-lvst]"),
      lsp = e.target.closest("[data-lvsp]"),
      lso = e.target.closest("[data-lvso],[data-lvsi]");
    if (e.target.closest("[data-antir-pro]"))
      return proLimite(`En el plan gratuito, el anotador puede apuntar los <b>tiros a puerta y fuera de cada jugador</b> en <b>${LIM.at} partidos al mes</b>. Todo lo demás del anotador (goles, faltas, cambios, tarjetas y el reloj) sigue igual, y tú puedes apuntar los tiros en tu Directo siempre gratis.`);
    if (e.target.closest("[data-lvloc-pro]"))
      return proLimite(`En el plan gratuito puedes marcar en el campo dónde fue cada acción (para el <b>mapa de calor</b> y el <b>campograma de tiro</b>) en <b>${LIM.mp} partidos al mes</b>. Apuntar los datos sigue siendo gratis.`);
    if (e.target.closest("[data-lvloc-tg]")) {
      try {
        localStorage.setItem("mf_lvloc", locOn() ? "0" : "1");
      } catch (er) {}
      return render();
    }
    if (state.lvLoc) {
      let m0 = state.matches.find((z) => z.id === state.live);
      if (e.target.closest("[data-lvloc-off]"))
        try {
          localStorage.setItem("mf_lvloc", "0");
        } catch (er) {}
      if (e.target.closest("svg[data-lvloc]") && m0) lvLocMarca(x, m0, e);
      if (e.target.closest("svg[data-lvloc],[data-lvloc-no],[data-lvloc-off]")) {
        state.lvLoc = null;
        return render();
      }
      /* Cualquier otro toque: se deja sin marcar y sigue */
      state.lvLoc = null;
    }
    if (lso && state.lvPick === "sub") {
      let S = state.lvSub || (state.lvSub = { o: [], i: [] }),
        k = lso.hasAttribute("data-lvso") ? "o" : "i",
        id = lso.getAttribute(k === "o" ? "data-lvso" : "data-lvsi"),
        j = S[k].indexOf(id);
      if (j >= 0) S[k].splice(j, 1);
      else S[k].push(id);
      return render();
    }
    if (lst) {
      state.lvSt = lst.dataset.lvst;
      return render();
    }
    if (lsp) {
      let m0 = state.matches.find((z) => z.id === state.live);
      if (m0) liveStat(x, m0, lsp.dataset.lvsp, state.lvSt || "rob");
      return render();
    }
    if (sd) {
      state.lvSide = sd.dataset.lvside;
      return render();
    }
    if (lp && state.lvPick) {
      let k = state.lvPick,
        id = lp.dataset.lvp;
      if (k === "sub") state.lvPick = { out: id };
      else {
        state.lvPick = null;
        if (k.out) liveIncid(x, "s", k.out, id);
        else liveIncid(x, k, id);
      }
      return render();
    }
    if (sc) {
      state.livePick = false;
      let g = liveGoal(x, "f", sc.dataset.scorer),
        m0 = state.matches.find((z) => z.id === state.live);
      if (g && g.pid && m0) lvLocPide(m0, g.pid, "gol", g.id);
      return render();
    }
    if (dl) {
      liveDel(x, dl.dataset.lvdel);
      return render();
    }
    if (!b) return;
    let k = b.dataset.live,
      m = state.matches.find((z) => z.id === state.live);
    if (k === "close") {
      state.lvDs = false;
      state.live = null;
      state.livePick = false;
      state.lvPick = null;
      state.lvUndo = [];
      return render();
    }
    if (k === "rok") return liveRival(x);
    if (k === "subok" && m) {
      liveSubOk(m, x);
      return render();
    }
    if ((k === "rfal" || k === "rtir" || k === "undo") && m) {
      if (!m.alineacion || typeof m.alineacion !== "object") m.alineacion = {};
      if (k === "undo") liveUndo(x, m);
      if (k === "rfal") {
        let f = liveFoulEv(x, 1);
        if (!f) return note("Demasiadas faltas apuntadas en este partido.");
        lvUndoPush({ ev: f.id });
        liveSave(x, () => liveMatch(x, null, 0));
      }
      if (k === "rtir") {
        let R = (m.alineacion.estR = { ...(m.alineacion.estR || {}) });
        R.tir = Math.min(999, (Number(R.tir) || 0) + 1);
        lvUndoPush({ rt: 1 });
        liveStatSave(m);
      }
      return render();
    }
    if (k === "subw") {
      state.livePick = false;
      state.lvSub = state.lvSubMin = null;
      state.lvSide = "n";
      state.lvDs = false;
      state.lvW = Number(b.dataset.p) === 2 ? 2 : 1;
      state.lvPick = "sub";
      return render();
    }
    if (k === "subds") {
      state.lvW = null;
      state.livePick = false;
      state.lvSub = null;
      state.lvSide = "n";
      state.lvDs = true;
      state.lvPick = "sub";
      return render();
    }
    if (k === "sub" || k === "ta" || k === "tr") {
      state.lvDs = false;
      state.lvW = state.lvSubMin = null;
      if (k === "sub" && m && ventDe(m) && ventPuedeVer(x.partido_id) && lvParteV(x) && x.estado !== "FIN") {
        let h = lvParteV(x);
        if (ventUsadas(lvSubs(x), x.parte_min)[h].length >= ventDe(m) && !confirm(`Ya has usado las ${ventDe(m)} ventanas de cambios de la ${h}ª parte. ¿Apuntar otro cambio igualmente?`)) return;
      }
      state.livePick = false;
      state.lvSub = null;
      state.lvSide = "n";
      state.lvPick = k === "sub" ? "sub" : k === "ta" ? "a" : "r";
      return render();
    }
    if (k === "cam") return camAbre(x.partido_id);
    if (k === "tri") return triPon(x);
    if (k === "share") return liveShare(x);
    if (k === "anon" && m) return anotOn(x, m);
    if (k === "anoff") return anotOff(x);
    if (k === "anshare") return anotShare(x);
    if (k === "off") return liveOff(x);
    if (k === "nopick") {
      state.livePick = state.lvPick = state.lvSub = state.lvW = state.lvSubMin = null;
      state.lvDs = false;
    }
    if (k === "gf") {
      state.lvPick = null;
      if (m && entries(m).length) state.livePick = true;
      else liveGoal(x, "f", "");
    }
    if (k === "gc") liveGoal(x, "c");
    if (["start", "pause", "resume", "half", "start2", "end", "reopen", "m-", "m+", "reset"].includes(k)) {
      if (k === "end" && !confirm("¿Terminar el partido?")) return;
      /* Vuelve el reloj a «Sin empezar» (0'), por ejemplo tras un partido de prueba. Lo apuntado se queda. */
      if (k === "reset") {
        if (!confirm("¿Poner el reloj a 0 y volver a «Sin empezar»? Los goles y lo que hayas apuntado se quedan (si quieres, los quitas con la ✕ de cada uno).")) return;
        x.estado = "pre";
        x.acum_ms = 0;
        x.desde = null;
      }
      if (k === "start") {
        let d = parseInt(($("lvDur") || {}).value);
        if (d >= 5 && d <= 60) x.parte_min = d;
        x.estado = "1T";
        x.acum_ms = 0;
        liveStart(x);
      }
      if (k === "pause") livePause(x);
      if (k === "resume") liveStart(x);
      if (k === "half") {
        livePause(x);
        x.estado = "DES";
      }
      if (k === "start2") {
        x.estado = "2T";
        x.acum_ms = 0;
        liveStart(x);
      }
      if (k === "end") {
        livePause(x);
        x.estado = "FIN";
      }
      if (k === "reopen") x.estado = "2T";
      if (k === "m-" || k === "m+") {
        let run = !!x.desde;
        livePause(x);
        x.acum_ms = Math.max(0, x.acum_ms + (k === "m+" ? 60000 : -60000));
        if (run) liveStart(x);
      }
      liveSave(x, k === "end" ? () => liveMatch(x, null, 0, true) : null);
    }
    render();
  });
  $("view").addEventListener("change", (e) => {
    if (e.target.id === "mdVent" && state.draft) {
      state.draft.alineacion.vent = e.target.checked ? VENT_N : 0;
      return render();
    }
    let x = state.live && liveRows[state.live];
    if (!x) return;
    if (e.target.id === "lvTeam") {
      x.equipo = e.target.value.trim().slice(0, 60) || "Mi equipo";
      try {
        localStorage.setItem("mf_equipo", x.equipo);
      } catch (z) {}
      liveSave(x);
      render();
    }
    if (e.target.id === "lvCap" || e.target.id === "lvGk") {
      let m = state.matches.find((z) => z.id === x.partido_id);
      if (!m) return;
      if (!m.alineacion || typeof m.alineacion !== "object") m.alineacion = {};
      let k = e.target.id === "lvCap" ? "capitan" : "portero";
      if (e.target.value) m.alineacion[k] = e.target.value;
      else delete m.alineacion[k];
      db.from("futbol_personal_partidos")
        .update({ alineacion: JSON.stringify(m.alineacion) })
        .eq("id", m.id)
        .then((r) => r.error && note(r.error.message));
      render();
    }
    if (e.target.id === "lvVent") {
      let m = state.matches.find((z) => z.id === x.partido_id);
      if (!m) return;
      if (!m.alineacion || typeof m.alineacion !== "object") m.alineacion = {};
      m.alineacion.vent = e.target.checked ? VENT_N : 0;
      db.from("futbol_personal_partidos")
        .update({ alineacion: JSON.stringify(m.alineacion) })
        .eq("id", m.id)
        .then((r) => r.error && note(r.error.message));
      note(e.target.checked ? `Ventanas de cambios activadas: ${VENT_N} por parte.` : "Sin ventanas de cambios en este partido.", true);
      render();
    }
    if (e.target.id === "lvSubMin") state.lvSubMin = e.target.value;
    if (e.target.id === "lvDur") {
      let d = parseInt(e.target.value);
      if (d >= 5 && d <= 60) {
        x.parte_min = d;
        liveSave(x);
      }
    }
  });
  setInterval(() => {
    let x = state.live ? liveRows[state.live] : pubRow;
    if (!x || !x.desde) return;
    let c = liveClock(x, serverNow());
    document
      .querySelectorAll("[data-lvmin]")
      .forEach((n) => (n.textContent = c[0]));
    document
      .querySelectorAll("[data-lvss]")
      .forEach((n) => (n.textContent = c[1]));
  }, 1000);
  /* ===== Cámara del directo: graba el partido con el marcador encima y lo guarda en el móvil ===== */
  let cam = null;
  /* Vídeo en directo: Edge Function "video-directo" (Cloudflare Realtime reparte el vídeo) */
  const VID_ICE = [{ urls: "stun:stun.cloudflare.com:3478" }];
  /* Espera a tener los candidatos de red en la descripción (máx. 2 s) */
  const vidIce = (pc) =>
    pc.iceGatheringState === "complete"
      ? Promise.resolve()
      : new Promise((ok) => {
          let t = setTimeout(ok, 2000);
          pc.addEventListener("icegatheringstatechange", () => pc.iceGatheringState === "complete" && (clearTimeout(t), ok()));
        });
  async function vidFn(body, auth) {
    let h = { "Content-Type": "application/json", apikey: c.supabaseAnonKey };
    if (auth) {
      let s = await db.auth.getSession(),
        t = s && s.data && s.data.session && s.data.session.access_token;
      if (t) h.Authorization = "Bearer " + t;
    }
    let r = await fetch(c.supabaseUrl + "/functions/v1/video-directo", { method: "POST", headers: h, body: JSON.stringify(body) }),
      d = await r.json().catch(() => ({}));
    if (!r.ok || d.error) throw new Error(d.error || "No se ha podido conectar con el vídeo (" + r.status + ").");
    return d;
  }
  const camTipo = () =>
      ["video/mp4;codecs=avc1,mp4a", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"].find(
        (t) => window.MediaRecorder && MediaRecorder.isTypeSupported(t),
      ) || "",
    camHora = (ms) => {
      let s = Math.floor(ms / 1000);
      return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
    };
  /* ===== Imagen derecha aunque el móvil tenga la rotación bloqueada (v11.50) =====
     Con el móvil en horizontal en el trípode y la rotación bloqueada, la app sigue en vertical y la cámara
     da la imagen de lado (la familia veía el campo girado). En «Automático» se mira hacia dónde está el
     móvil (sensor de movimiento) y se gira la imagen; si no hay sensor o se prefiere, se elige a mano. */
  const CAM_GIROS = ["auto", 270, 90, 0],
    camGiroTxt = (g) => (g === "auto" ? "Automática" : g === 270 ? "Girada ↶" : g === 90 ? "Girada ↷" : "Sin girar");
  let camGrav = null;
  function camGiroGuardado() {
    try {
      let g = localStorage.getItem("mf_cam_giro");
      return g == null || g === "auto" ? "auto" : CAM_GIROS.includes(+g) ? +g : "auto";
    } catch (e) {
      return "auto";
    }
  }
  window.addEventListener("devicemotion", (e) => {
    let a = e.accelerationIncludingGravity;
    if (!a || a.x == null || a.y == null) return;
    /* En iPhone/iPad el sensor da los signos al revés que en Android */
    let k = luzIOS ? -1 : 1,
      x = a.x * k,
      y = a.y * k,
      f = null;
    if (Math.abs(x) > 6 && Math.abs(x) > Math.abs(y) * 1.5) f = x > 0 ? 90 : 270;
    else if (Math.abs(y) > 6 && Math.abs(y) > Math.abs(x) * 1.5) f = y > 0 ? 0 : 180;
    if (f == null) return;
    if (!camGrav || camGrav.f !== f) camGrav = { f, t: Date.now() };
  });
  /* En iPhone/iPad con iOS 13 o más hay que pedir permiso para el sensor (solo dentro de un toque) */
  function camPideSensor() {
    try {
      if (window.DeviceMotionEvent && typeof DeviceMotionEvent.requestPermission === "function" && !camPideSensor.ya) {
        camPideSensor.ya = true;
        DeviceMotionEvent.requestPermission().catch(() => {});
      }
    } catch (e) {}
  }
  const camPantallaAng = () => {
    let a = screen.orientation && typeof screen.orientation.angle === "number" ? screen.orientation.angle : +window.orientation || 0;
    return ((a % 360) + 360) % 360;
  };
  /* Giro (en grados, sentido del reloj) que hay que dar a la imagen de la cámara */
  function camRot(c) {
    if (c.giro !== "auto") return c.giro;
    /* Solo con el móvil quieto en esa postura 1 s, para que no baile al moverlo */
    if (camGrav && Date.now() - camGrav.t > 1000) {
      let d = (camGrav.f - camPantallaAng() + 360) % 360;
      c.rot = d === 180 ? 0 : (360 - d) % 360;
    }
    return c.rot || 0;
  }
  /* En la pantalla del entrenador, la vista se gira al revés para que se vea derecha con el móvil en la mano */
  function camVista(c, r) {
    let cv = c.canvas,
      vw = cv.parentNode;
    if (!vw) return;
    let k = r + ":" + vw.clientWidth + "x" + vw.clientHeight;
    if (cv.dataset.vista === k) return;
    cv.dataset.vista = k;
    if (!r) {
      cv.style.cssText = "";
      return;
    }
    let W = vw.clientWidth,
      H = vw.clientHeight,
      st = r % 180 ? [H, W] : [W, H];
    cv.style.cssText = `position:absolute;left:50%;top:50%;width:${st[0]}px;height:${st[1]}px;transform:translate(-50%,-50%) rotate(${-r}deg)`;
  }
  /* ===== v11.59 «🎯 Seguir la jugada» (estilo Veo) =====
     Con el móvil quieto en el trípode viendo todo el campo, la app mira en el propio móvil dónde se mueven
     los jugadores y dónde está el balón (un punto claro pequeño que se mueve) y hace zoom digital hacia la
     jugada, moviendo el encuadre suave como un cámara. Lo que se graba y lo que ve la familia es ese encuadre.
     Sin librerías ni internet: se compara cada imagen con la anterior en una copia pequeña (80 px de ancho),
     así va también en móviles e iPad antiguos. Si el móvil va justo, mira menos veces por segundo, y si
     va muy lento, lo apaga y avisa. Plan gratuito: LIM.sig partidos o entrenos al mes; con Pro, ilimitado. */
  const SG_ZMAX = 2,
    SG_W = 160;
  /* v11.68: un entrenador vio su partido grabado «muy pillado»: no se veía dónde estaba el balón y en la
     segunda parte nunca llegaba a la portería rival. Ahora el encuadre se elige (Abierto por defecto, que
     acerca poco), llega hasta las porterías cuando la jugada se va a un lado y reacciona antes. */
  const SG_ENC = { a: ["Abierto", 1.35], m: ["Medio", 1.65], c: ["Cerrado", SG_ZMAX] },
    sgEnc = () => {
      let k = "a";
      try {
        k = localStorage.getItem("mf_cam_enc") || "a";
      } catch (e) {}
      return SG_ENC[k] ? k : "a";
    };
  /* v11.67: más fino. En un partido real (móvil bajo en la banda, de noche) se iba detrás del entrenador o de
     quien pasaba delante de la cámara, y cambiaba de sitio diez veces por segundo. Ahora:
     - mira con el doble de detalle (160 px) para ver a los jugadores del otro lado del campo;
     - no hace caso a lo que está muy cerca de la cámara (manchas altas o pegadas al borde de abajo);
     - suma el movimiento de los últimos ~2 segundos antes de decidir (sgCentro sobre lo acumulado);
     - solo cambia de sitio si la jugada se ha ido de verdad (se tiene que mantener casi 1 segundo)
       y se mueve más despacio, como un cámara. */
  /* Ventana (del tamaño del encuadre) donde más movimiento hay y cuánto zoom conviene */
  function sgCentro(col, aw, zm) {
    let kx = Math.max(4, Math.round(aw * 0.3)),
      s = 0,
      b = -1,
      bi = 0,
      tot = 0;
    for (let i = 0; i < aw; i++) {
      tot += col[i];
      s += col[i] - (i >= kx ? col[i - kx] : 0);
      if (i >= kx - 1 && s > b) (b = s), (bi = i - kx + 1);
    }
    let cx = bi + kx / 2,
      sx = 0,
      sw = 0;
    for (let x = 0; x < aw; x++)
      if (Math.abs(x - cx) < aw * 0.4) {
        sx += col[x] * (x - cx) * (x - cx);
        sw += col[x];
      }
    let sd = sw ? Math.sqrt(sx / sw) : aw / 4;
    return { cx, z: Math.max(1, Math.min(zm || SG_ZMAX, (aw * 0.5) / (2.2 * sd + aw * 0.06))), peso: tot };
  }
  /* Análisis de una imagen (gris, 0-255) frente a la anterior. Devuelve el centro de la jugada (0-1), el zoom
     que conviene, el balón si se ve y el movimiento por columnas (col) para ir sumándolo; o null si no hay
     nada que seguir (todo quieto o el móvil se ha movido). */
  function sgAnaliza(gr, pr, br, aw, ah) {
    let n = 0,
      tot = aw * ah,
      m = new Uint8Array(tot);
    for (let i = 0; i < tot; i++)
      if (Math.abs(gr[i] - pr[i]) > 22) {
        m[i] = 1;
        n++;
      }
    /* Casi nada se mueve: no hay jugada. Demasiado: se ha movido el móvil o ha cambiado la luz */
    if (n < tot * 0.0015 || n > tot * 0.35) return null;
    /* Manchas de movimiento (zonas que se tocan). Una persona pegada a la cámara es una mancha alta o que
       llega al borde de abajo: casi no cuenta. Los jugadores del campo son manchas pequeñas. */
    let col = new Float32Array(aw),
      row = new Float32Array(ah),
      lab = new Int32Array(tot),
      pila = new Int32Array(tot),
      alto = ah * 0.28,
      bx = 0,
      by = 0,
      bn = 0,
      bmal = false,
      nl = 0,
      cuenta = 0;
    for (let i0 = 0; i0 < tot; i0++) {
      if (!m[i0] || lab[i0]) continue;
      nl++;
      let sp = 0,
        y0 = ah,
        y1 = 0,
        x0 = aw,
        x1 = 0,
        k = 0,
        px = [];
      pila[sp++] = i0;
      lab[i0] = nl;
      while (sp) {
        let i = pila[--sp],
          x = i % aw,
          y = (i / aw) | 0;
        px.push(i);
        k++;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            let xx = x + dx,
              yy = y + dy;
            if (xx < 0 || yy < 0 || xx >= aw || yy >= ah) continue;
            let j = yy * aw + xx;
            if (m[j] && !lab[j]) {
              lab[j] = nl;
              pila[sp++] = j;
            }
          }
      }
      let h = y1 - y0 + 1,
        /* Cuanto más abajo (más cerca de la cámara), menos cuenta */
        /* Alta y llena (una persona delante), no una fila de jugadores en diagonal */
        cerca = y1 >= ah - 2 || (h > alto && k > h * (x1 - x0 + 1) * 0.3),
        wv = cerca ? 0.05 : 1;
      for (let q = 0; q < k; q++) {
        let i = px[q],
          x = i % aw,
          y = (i / aw) | 0,
          /* v11.68: lo del fondo (lejos, jugadores pequeños) cuenta algo más, para no perder la otra portería */
          wy = y < ah * 0.4 ? 1.4 : y < ah * 0.6 ? 1 : Math.max(0.2, 1 - ((y / ah - 0.6) / 0.4) * 0.8),
          v = wv * wy;
        col[x] += v;
        row[y] += v;
        if (!cerca) cuenta += v;
        if (br[i] && !cerca) {
          bx += x;
          by += y;
          bn++;
        } else if (br[i]) bmal = true;
      }
    }
    /* Solo se mueve lo que está pegado a la cámara: no hay jugada que seguir */
    if (cuenta < tot * 0.001) return null;
    let C = sgCentro(col, aw),
      cx = C.cx,
      ky = Math.max(3, Math.round(ah * 0.4)),
      s = 0,
      b = -1,
      cy = ah / 2,
      ball = null;
    for (let i = 0; i < ah; i++) {
      s += row[i] - (i >= ky ? row[i - ky] : 0);
      if (i >= ky - 1 && s > b) (b = s), (cy = i - ky + 1 + ky / 2);
    }
    /* Balón: pocos puntos claros que se mueven, juntos, cerca de la jugada */
    let rb = Math.max(4, Math.round(aw / 20));
    if (!bmal && bn >= 1 && bn <= Math.max(6, tot * 0.004)) {
      bx /= bn;
      by /= bn;
      let ok = true;
      for (let i = 0; i < tot && ok; i++)
        if (m[i] && br[i] && (Math.abs((i % aw) - bx) > rb || Math.abs(((i / aw) | 0) - by) > rb)) ok = false;
      if (ok && Math.abs(bx - cx) < aw * 0.35) ball = { x: bx / aw, y: by / ah };
    }
    let fx = cx / aw,
      fy = cy / ah;
    if (ball) {
      fx = fx * 0.65 + ball.x * 0.35;
      fy = fy * 0.65 + ball.y * 0.35;
    }
    return { x: fx, y: fy, z: C.z, ball, mov: n / tot, col, cy: cy / ah };
  }
  /* Para las pruebas: el análisis y cómo está el encuadre */
  window.__mfSg = sgAnaliza;
  window.__mfCam = () => cam;
  window.__mfSgEst = () => (cam && cam.sg ? { x: cam.sg.x, y: cam.sg.y, z: cam.sg.z, w: cam.sg.w, h: cam.sg.h, cada: cam.sg.cada } : null);
  /* Pinta la imagen de la cámara (girada si hace falta) en un lienzo de w×h */
  function camDibuja(g, v, w, h, r, w0, h0) {
    if (r) {
      g.save();
      g.translate(w / 2, h / 2);
      g.rotate((r * Math.PI) / 180);
      let k = (r % 180 ? h : w) / w0;
      g.drawImage(v, (-w0 * k) / 2, (-h0 * k) / 2, w0 * k, h0 * k);
      g.restore();
    } else g.drawImage(v, 0, 0, w, h);
  }
  /* Mira la imagen en pequeño (pocas veces por segundo) y pone el objetivo del encuadre */
  function sgMira(c, w, h, r, w0, h0) {
    let S = c.sg,
      t = performance.now();
    if (document.hidden || camSinImagen(c) || t - (S.ult || 0) < S.cada) return;
    S.ult = t;
    let aw = S.aw || SG_W,
      ah = Math.max(16, Math.round((aw * h) / w));
    if (!S.cv) {
      S.cv = document.createElement("canvas");
      S.g = S.cv.getContext("2d", { willReadFrequently: true });
    }
    if (S.cv.width !== aw || S.cv.height !== ah) {
      S.cv.width = aw;
      S.cv.height = ah;
      S.pr = null;
    }
    let d;
    try {
      camDibuja(S.g, c.video, aw, ah, r, w0, h0);
      d = S.g.getImageData(0, 0, aw, ah).data;
    } catch (e) {
      return sgApaga(c, "Este móvil no deja analizar la imagen de la cámara. El vídeo sigue sin seguir la jugada.");
    }
    let L = aw * ah,
      gr = new Uint8Array(L),
      br = new Uint8Array(L);
    for (let i = 0, j = 0; i < L; i++, j += 4) {
      let R = d[j],
        G = d[j + 1],
        B = d[j + 2];
      gr[i] = (R * 77 + G * 150 + B * 29) >> 8;
      br[i] = gr[i] > 185 && Math.max(R, G, B) - Math.min(R, G, B) < 45 ? 1 : 0;
    }
    if (S.pr) {
      let a = sgAnaliza(gr, S.pr, br, aw, ah);
      /* Se suma el movimiento de los últimos ~2 s (lo de antes va pesando menos) */
      if (!S.hc || S.hc.length !== aw) (S.hc = new Float32Array(aw)), (S.hy = 0.5);
      let dec = Math.pow(0.88, S.cada / 100);
      for (let x = 0; x < aw; x++) S.hc[x] = S.hc[x] * dec + (a ? a.col[x] : 0);
      if (a) {
        S.hy = S.hy * 0.85 + a.cy * 0.15;
        let zm = SG_ENC[sgEnc()][1],
          C = sgCentro(S.hc, aw, zm),
          fx = C.cx / aw;
        if (a.ball) fx = fx * 0.75 + a.ball.x * 0.25;
        /* v11.68: si la jugada se va hacia un lado, el encuadre llega hasta esa portería (no se queda a medias) */
        fx = Math.max(0, Math.min(1, 0.5 + (fx - 0.5) * 1.35));
        let nx = fx * w,
          ny = (S.hy * 0.6 + 0.5 * 0.4) * h;
        /* Paciencia: un cambio grande de sitio se tiene que mantener casi 1 s antes de ir */
        /* v11.68: medio segundo (antes casi 1 s), para llegar a tiempo a los ataques */
        if (S.tx == null || Math.abs(nx - S.tx) < w * 0.12) S.tx = S.tx == null ? nx : S.tx + (nx - S.tx) * 0.5;
        else if (S.cand != null && Math.abs(nx - S.cand) < w * 0.14) {
          if (t - S.candT > 450) (S.tx = nx), (S.cand = null);
        } else (S.cand = nx), (S.candT = t);
        /* En vertical se mueve menos: desde la banda casi todo pasa a la misma altura */
        S.ty = ny;
        S.tz = S.tz + (C.z - S.tz) * 0.3;
        S.quieto = 0;
        S.balon = a.ball ? t : S.balon;
      } else if (++S.quieto > 30) S.tz = Math.max(1, S.tz - 0.01);
    }
    S.pr = gr;
    /* Móvil lento: menos veces por segundo; muy lento, se apaga */
    let ms = performance.now() - t;
    S.ms = S.ms == null ? ms : S.ms * 0.9 + ms * 0.1;
    /* Móvil justo: primero mira con menos detalle (como antes, 80 px) y luego menos veces */
    if (S.ms > 12 && !S.aw) (S.aw = 80), (S.ms = null), (S.hc = null);
    else S.cada = S.ms > 25 ? 330 : S.ms > 12 ? 200 : 100;
    if (S.ms > 70 && ++S.lento > 20) sgApaga(c, "Este móvil va justo para seguir la jugada y grabar a la vez, así que se ha quitado. El vídeo sigue normal, con todo el campo.");
  }
  /* Mueve el encuadre poco a poco hacia el objetivo (como un cámara, sin tirones) */
  function sgMueve(c, w, h) {
    let S = c.sg;
    if (S.w !== w || S.h !== h) Object.assign(S, { w, h, x: w / 2, y: h / 2, tx: w / 2, ty: h / 2, z: 1, tz: 1, pr: null, hc: null, cand: null });
    let dx = S.tx - S.x,
      dy = S.ty - S.y,
      zona = (w * 0.08) / S.z,
      paso = w * 0.012;
    /* Suave como un cámara (v11.67), pero algo más rápido (v11.68) para llegar a la portería en un ataque */
    if (Math.abs(dx) > zona) S.x += Math.max(-paso, Math.min(paso, dx * 0.05));
    if (Math.abs(dy) > zona * 0.6) S.y += Math.max(-paso * 0.5, Math.min(paso * 0.5, dy * 0.03));
    S.z += (Math.max(1, Math.min(SG_ENC[sgEnc()][1], S.tz)) - S.z) * 0.015;
    let hw = w / (2 * S.z),
      hh = h / (2 * S.z);
    S.x = Math.max(hw, Math.min(w - hw, S.x));
    S.y = Math.max(hh, Math.min(h - hh, S.y));
  }
  function sgApaga(c, txt) {
    if (!c || !c.sg) return;
    c.sg = null;
    if (txt) note(txt);
    camBotones();
  }
  /* Busca la cámara más abierta (0,5x / gran angular) para ver todo el campo; sin ella, la normal sin zoom */
  async function sgAncha(c) {
    let t = c.s.getVideoTracks()[0];
    /* Más resolución para que al acercar se vea nítido (no mientras graba: cambiaría el tamaño del vídeo) */
    try {
      if (t && !c.rec && (navigator.hardwareConcurrency || 2) >= 4 && (t.getSettings().width || 0) < 1920)
        await t.applyConstraints({ width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } });
    } catch (e) {}
    if (c.frente) return false;
    return camLente(c, true);
  }
  /* v11.71: lente 0,5x (gran angular) o 1x también sin «Seguir la jugada». Un entrenador deja el móvil fijo
     en la banda y con la 1x no le entraban las dos porterías. Primero el zoom de la propia cámara (Android);
     si no, la cámara ultra gran angular (iPhone). Se cambia sin cortar la grabación ni el directo. */
  async function camPista(c, video) {
    let n = await navigator.mediaDevices.getUserMedia({ video });
    if (cam !== c) {
      n.getTracks().forEach((k) => k.stop());
      return false;
    }
    c.s.getVideoTracks().forEach((k) => {
      k.stop();
      c.s.removeTrack(k);
    });
    n.getVideoTracks().forEach((k) => (c.s.addTrack(k), camVigila(k)));
    c.v.srcObject = new MediaStream(n.getVideoTracks());
    c.v.play().catch(() => {});
    return true;
  }
  async function camLente(c, ancha) {
    let t = c.s.getVideoTracks()[0],
      st = (t && t.getSettings && t.getSettings()) || {},
      res = { width: { ideal: st.width || 1280 }, height: { ideal: st.height || 720 }, frameRate: { ideal: 30 } };
    if (c.frente) return false;
    try {
      let cap = t && typeof t.getCapabilities === "function" ? t.getCapabilities() : null;
      if (cap && cap.zoom && cap.zoom.min < 1) {
        let z = ancha ? cap.zoom.min : Math.max(cap.zoom.min, Math.min(cap.zoom.max, 1));
        if (Math.abs((st.zoom || 1) - z) > 0.01) await t.applyConstraints({ advanced: [{ zoom: z }] });
        c.lente = ancha ? "05" : "1";
        return true;
      }
    } catch (e) {}
    if (!navigator.mediaDevices.enumerateDevices) return false;
    try {
      if (!ancha) {
        if (c.lente !== "05") return true;
        if (!(await camPista(c, Object.assign({ facingMode: "environment" }, res)))) return false;
        c.lente = "1";
        return true;
      }
      let ds = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "videoinput"),
        tras = ds.filter((d) => !/front|frontal|delantera/i.test(d.label)),
        /* Primero la «ultra» (iPhone: «Cámara ultra gran angular trasera»); la «gran angular dual» empieza en 1x */
        u = tras.find((d) => /ultra|0[.,]5/i.test(d.label));
      if (!u) return false;
      if (st.deviceId !== u.deviceId && !(await camPista(c, Object.assign({ deviceId: { exact: u.deviceId } }, res)))) return false;
      c.lente = "05";
      return true;
    } catch (e) {
      return false;
    }
  }
  const lenteBtn = (c) =>
    c.frente
      ? ""
      : `<button class="secondary small" data-cam="lente" aria-label="Cambiar de lente">📐 Lente: ${c.lente === "05" ? "0,5x (más campo)" : "1x" + (esPro() || (envLee().lente || []).includes(c.id) ? "" : ` · 0,5x: ${Math.max(0, LIM.lente - envUsados("lente"))} gratis este mes`)}</button>`;
  async function lentePon(c) {
    let ancha = c.lente !== "05";
    /* Plan gratuito: si ya ha gastado los del mes, se le enseña el Pro; si no, solo cuenta si la 0,5x funciona */
    if (ancha && !esPro() && !(envLee().lente || []).includes(c.id) && envUsados("lente") >= LIM.lente) return envPuede("lente", c.id);
    if (c.lenteVa) return;
    c.lenteVa = true;
    let ok = await camLente(c, ancha);
    c.lenteVa = false;
    if (cam !== c) return;
    if (ok && ancha) envPuede("lente", c.id);
    try {
      localStorage.setItem("mf_cam_lente", c.lente === "05" ? "05" : "1");
    } catch (e) {}
    camBotones();
    if (!ok)
      return note(
        ancha
          ? "Este móvil no deja usar la lente 0,5x desde la app (o no la tiene). Para que entre todo el campo, separa un poco el trípode o súbelo más."
          : "No se ha podido volver a la lente 1x.",
      );
    note(ancha ? "📐 Lente 0,5x: se ve más campo. Con el móvil fijo en el centro de la banda deberían entrar las dos porterías." : "📐 Lente 1x: la normal del móvil.", true);
  }
  const sgQueda = (c) => (esPro() || (envLee().sig || []).includes(c.id) ? "" : ` (${Math.max(0, LIM.sig - envUsados("sig"))} gratis este mes)`),
    sgBtn = (c) =>
      `<button class="${c.sg ? "primary" : "secondary"} small" data-cam="sigue" aria-pressed="${c.sg ? "true" : "false"}">🎯 Seguir la jugada: ${c.sg ? "Sí" : "No" + sgQueda(c)}</button>` +
      (c.sg ? `<button class="secondary small" data-cam="encuadre" aria-label="Cuánto se acerca la imagen">🔍 Encuadre: ${SG_ENC[sgEnc()][0]}</button>` : "");
  function sgPonEnc(n) {
    try {
      localStorage.setItem("mf_cam_enc", n);
    } catch (e) {}
    camBotones();
  }
  async function sgPon(c) {
    if (c.sg) {
      sgApaga(c);
      try {
        localStorage.setItem("mf_cam_sigue", "0");
      } catch (e) {}
      return note("Seguir la jugada quitado: se ve todo el campo.", true);
    }
    if (!envPuede("sig", c.id)) return;
    c.sg = { cada: 100, z: 1, tz: 1, quieto: 0, lento: 0 };
    try {
      localStorage.setItem("mf_cam_sigue", "1");
    } catch (e) {}
    camBotones();
    let an = await sgAncha(c);
    camBotones();
    note(
      "🎯 Siguiendo la jugada: la imagen se acerca y se mueve sola hacia donde están el balón y los jugadores. Pon el móvil quieto en el trípode, alto y en el centro de la banda, viendo todo el campo" +
        (an ? " (ya está puesta la cámara más abierta)." : "; si tu móvil tiene la cámara 0,5x, usa esa.") +
        " Lo que ves es lo que se graba y lo que ve la familia.",
      true,
    );
  }
  function camPinta() {
    let c = cam;
    if (!c) return;
    let v = c.video,
      cv = c.canvas,
      w0 = v.videoWidth,
      h0 = v.videoHeight;
    if (w0 && h0) {
      /* v11.50: si el móvil está en horizontal con la rotación bloqueada, la cámara da la imagen de lado:
         se endereza aquí, así la familia y la grabación la ven bien */
      let r = camRot(c),
        w = r % 180 ? h0 : w0,
        h = r % 180 ? w0 : h0;
      if (cv.width !== w || cv.height !== h) {
        cv.width = w;
        cv.height = h;
      }
      let g = c.ctx,
        x = liveRows[c.id];
      /* v11.59: con «Seguir la jugada» se dibuja solo el trozo del campo donde está la jugada, ampliado */
      if (c.sg) {
        sgMira(c, w, h, r, w0, h0);
        if (c.sg) sgMueve(c, w, h);
      }
      let S = c.sg;
      if (S && S.z > 1.001) {
        g.save();
        g.translate(w / 2, h / 2);
        g.scale(S.z, S.z);
        g.translate(-S.x, -S.y);
      }
      camDibuja(g, v, w, h, r, w0, h0);
      if (S && S.z > 1.001) g.restore();
      camVista(c, r);
      if (x && !c.tr) {
        /* Marcador arriba a la izquierda, a escala del vídeo */
        let u = Math.min(w, h) / 360,
          clk = liveClock(x, serverNow())[0],
          t1 = String(x.equipo || "").slice(0, 16).toUpperCase(),
          t2 = String(x.rival || "").slice(0, 16).toUpperCase(),
          sc = x.gf + " - " + x.gc,
          pad = 8 * u,
          fs = 15 * u,
          y0 = 10 * u;
        g.font = `700 ${fs}px "Barlow Condensed", Arial, sans-serif`;
        g.textBaseline = "middle";
        let wt1 = g.measureText(t1).width,
          wt2 = g.measureText(t2).width,
          wsc = g.measureText(sc).width + 2 * pad,
          wck = g.measureText(clk).width + 2 * pad,
          bh = fs + 2 * pad,
          xx = 10 * u;
        g.fillStyle = "rgba(5,15,10,.82)";
        g.fillRect(xx, y0, wt1 + wt2 + 4 * pad + wsc + wck, bh);
        g.fillStyle = "#fff";
        g.fillText(t1, xx + pad, y0 + bh / 2);
        xx += wt1 + 2 * pad;
        g.fillStyle = "#2be36a";
        g.fillRect(xx, y0, wsc, bh);
        g.fillStyle = "#03140a";
        g.fillText(sc, xx + pad, y0 + bh / 2);
        g.fillStyle = "#fff";
        xx += wsc;
        g.fillText(t2, xx + pad, y0 + bh / 2);
        xx += wt2 + 2 * pad;
        g.fillStyle = "#facc15";
        g.fillRect(xx, y0, wck, bh);
        g.fillStyle = "#111";
        g.fillText(clk, xx + pad, y0 + bh / 2);
      } else if (c.tr) {
        /* Entreno: etiqueta con el equipo y la fecha arriba a la izquierda */
        let u = Math.min(w, h) / 360,
          pad = 8 * u,
          fs = 15 * u,
          y0 = 10 * u,
          t1 = c.emite === "on" ? "● ENTRENO EN DIRECTO" : "ENTRENO",
          t2 = (String(c.tr.equipo || "").slice(0, 20) + " · " + c.tr.fecha.split("-").reverse().slice(0, 2).join("/")).toUpperCase();
        g.font = `700 ${fs}px "Barlow Condensed", Arial, sans-serif`;
        g.textBaseline = "middle";
        let w1 = g.measureText(t1).width + 2 * pad,
          w2 = g.measureText(t2).width + 2 * pad,
          bh = fs + 2 * pad,
          xx = 10 * u;
        g.fillStyle = "#2be36a";
        g.fillRect(xx, y0, w1, bh);
        g.fillStyle = "#03140a";
        g.fillText(t1, xx + pad, y0 + bh / 2);
        g.fillStyle = "rgba(5,15,10,.82)";
        g.fillRect(xx + w1, y0, w2, bh);
        g.fillStyle = "#fff";
        g.fillText(t2, xx + w1 + pad, y0 + bh / 2);
      }
    }
    if (document.hidden || camSinImagen(c)) camCartel(c);
    if (c.rec) {
      let n = c.box.querySelector("[data-camt]");
      if (n) n.textContent = (c.pausaDesde ? "⏸ " : "● ") + camHora(camT(c));
    }
    /* requestAnimationFrame se para con la pantalla apagada; el temporizador sigue grabando */
    c.raf = setTimeout(camPinta, 1000 / 30);
  }
  /* Llamada o cámara en pausa: no hay imagen nueva de la cámara */
  const camSinImagen = (c) => {
      let t = c.s.getVideoTracks()[0];
      return !t || t.readyState === "ended" || t.muted;
    },
    camVideo = (frente) => ({ facingMode: frente ? "user" : "environment", width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } });
  /* Cartel «Pausa» dentro del vídeo: lo ve la familia en el directo y queda en la grabación */
  function camCartel(c) {
    let cv = c.canvas,
      w = cv.width,
      h = cv.height;
    if (!w || !h) return;
    let g = c.ctx,
      u = Math.min(w, h) / 360,
      t1 = "PAUSA",
      t2 = c.tr ? "LA CÁMARA VUELVE ENSEGUIDA" : "EL VÍDEO VUELVE ENSEGUIDA · EL MARCADOR SIGUE";
    g.fillStyle = "rgba(5,15,10,.78)";
    g.fillRect(0, h / 2 - 40 * u, w, 80 * u);
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillStyle = "#facc15";
    g.font = `800 ${28 * u}px "Barlow Condensed", Arial, sans-serif`;
    g.fillText(t1, w / 2, h / 2 - 12 * u);
    g.fillStyle = "#fff";
    g.font = `700 ${14 * u}px "Barlow Condensed", Arial, sans-serif`;
    g.fillText(t2, w / 2, h / 2 + 18 * u);
    g.textAlign = "start";
  }
  function camBotones() {
    let c = cam;
    if (!c) return;
    camEst(c, camEstDe(c));
    camSig(c);
    camEnc(c);
    camLen(c);
    camEmi(c);
    let m = state.matches.find((z) => z.id === c.id),
      pick = c.pick && m
        ? `<div class="cam-pick">${entries(m)
            .map((e) => [e.id, name(e.id)])
            .sort((a, b) => a[1].localeCompare(b[1], "es"))
            .map((e) => `<button data-camsc="${esc(e[0])}">${esc(e[1])}</button>`)
            .join("")}<button data-camsc="">Sin asignar</button><button class="danger" data-cam="nopick">Cancelar</button></div>`
        : "";
    let em = c.emite
      ? `<button class="danger" data-cam="unemit">${c.emite === "on" ? "● En directo · Cortar" : "Conectando… · Cortar"}</button>`
      : `<button class="secondary" data-cam="emit">${ic("live", 18)}Emitir para la familia${plan === "pro" ? "" : " (Pro)"}</button>`;
    let av = c.pausa
      ? `<p class="cam-aviso" role="status">⏸️ <b>Cámara o sonido en pausa.</b> Una llamada u otra app los está usando. Vuelven solos en cuanto termine, no cierres la cámara${c.rec ? "; la grabación sigue" : ""}${c.emite ? "; la familia ve «Pausa» y el marcador" : ""}.</p>`
      : "";
    if (c.tr) {
      /* v11.52: el entreno también se puede emitir en directo, con su enlace para la familia o el cuerpo técnico */
      let xt = liveRows[c.id],
        q = esPro() || (envLee().etv || []).includes(c.id) ? "" : ` (${Math.max(0, LIM.etv - envUsados("etv"))} gratis este mes)`,
        emt = c.emite
          ? `<button class="danger" data-cam="unemit">${c.emite === "on" ? "● En directo · Cortar" : "Conectando… · Cortar"}</button>`
          : `<button class="secondary" data-cam="emit">📡 Emitir en directo${q}</button>`,
        lnk = xt ? `<a class="secondary" data-cam-lnk href="${esc(trLiveWa(xt))}" target="_blank" rel="noopener">${ic("share", 18)}Enviar el enlace</a>` : "",
        vd = xt && (c.emite || c.tr.live) ? viendoHtml(xt.id) : "";
      c.box.querySelector(".cam-ui").innerHTML = c.listo
        ? `<div class="cam-fin">${camFinHtml(c)}<button class="secondary" data-cam="again">Grabar otro trozo</button>${c.emite ? emt : ""}<button class="danger" data-cam="close">Cerrar</button></div>`
        : `${av}${vd}<p class="cam-luz" data-camluz role="status"></p><div class="cam-row">${emt}${lnk}</div><div class="cam-row">${camRecBtns(c)}<button class="secondary" data-cam="flip" aria-label="Cambiar de cámara">Girar cámara</button></div><div class="cam-row"><button class="secondary small" data-cam="giro" aria-label="Enderezar la imagen">🔄 Imagen: ${camGiroTxt(c.giro)}</button>${lenteBtn(c)}${sgBtn(c)}</div>${c.rec || c.emite ? "" : '<p class="cam-tip">Grabar el entreno: el vídeo se guarda solo en tu móvil, no se sube a internet. «📡 Emitir en directo» hace que quien tenga el enlace (la familia, el cuerpo técnico o el coordinador) vea el entreno en vivo, sin cuenta; puedes emitir y grabar a la vez. Pon el móvil en horizontal; si la imagen sale de lado, toca «🔄 Imagen». Consejo: graba cada ejercicio por separado, los archivos más pequeños se guardan mejor. La pantalla se queda encendida sola mientras la cámara está abierta (si en tu iPhone se apaga igualmente, pon Ajustes › Pantalla y brillo › Bloqueo automático › Nunca); si vas a grabar mucho rato, conecta el móvil al cargador y no lo dejes al sol.</p>'}`;
      luzAviso();
      return;
    }
    c.box.querySelector(".cam-ui").innerHTML = c.listo
      ? `<div class="cam-fin">${camFinHtml(c)}<button class="secondary" data-cam="again">Grabar otro trozo</button>${c.emite ? em : ""}<button class="danger" data-cam="close">Cerrar</button></div>`
      : `${av}${liveRows[c.id] ? viendoHtml(liveRows[c.id].id) : ""}${pick}<p class="cam-luz" data-camluz role="status"></p><div class="cam-row"><button class="cam-g" data-cam="gf">+ Gol nuestro</button><button class="cam-g" data-cam="gc">+ Gol rival</button></div><div class="cam-row">${em}${camRecBtns(c)}<button class="secondary" data-cam="flip" aria-label="Cambiar de cámara">Girar cámara</button></div><div class="cam-row"><button class="secondary small" data-cam="giro" aria-label="Enderezar la imagen">🔄 Imagen: ${camGiroTxt(c.giro)}</button>${lenteBtn(c)}${sgBtn(c)}</div>${c.rec || c.emite ? "" : '<p class="cam-tip">Pon el móvil en horizontal; si la imagen sale de lado, toca «🔄 Imagen». El marcador y el minuto se graban dentro del vídeo. «🎯 Seguir la jugada» acerca la imagen sola a donde están el balón y los jugadores (pon el móvil quieto viendo todo el campo). «Emitir» hace que quien tenga el enlace del directo vea el vídeo en vivo; puedes emitir y grabar a la vez. Consejo: para y guarda en el descanso, los archivos más pequeños se guardan mejor. La pantalla se queda encendida sola mientras la cámara está abierta (si en tu iPhone se apaga igualmente, pon Ajustes › Pantalla y brillo › Bloqueo automático › Nunca); para un partido entero, conecta el móvil a una batería externa y no lo dejes al sol.</p>'}`;
    luzAviso();
  }
  /* v11.53: «⏸ Pausar» / «▶ Reanudar» la grabación (en el móvil que graba o desde el anotador) */
  const camT = (c) => Date.now() - c.t0 - (c.pausaMs || 0) - (c.pausaDesde ? Date.now() - c.pausaDesde : 0),
    camRecBtns = (c) =>
      c.rec
        ? `${
            c.pausaDesde
              ? '<button class="primary" data-cam="resume">▶ Reanudar</button>'
              : typeof c.rec.pause === "function"
                ? '<button class="secondary" data-cam="pause">⏸ Pausar</button>'
                : ""
          }<button class="danger cam-rec" data-cam="stop"><span data-camt>${c.pausaDesde ? "⏸" : "●"} ${camHora(camT(c))}</span> Parar</button>`
        : '<button class="primary cam-rec" data-cam="rec">● Grabar</button><button class="secondary" data-cam="close">Cerrar</button>';
  function camPausa(on) {
    let c = cam,
      r = c && c.rec;
    if (!r || typeof r.pause !== "function") return false;
    try {
      if (on && r.state === "recording") {
        r.pause();
        c.pausaDesde = Date.now();
      } else if (!on && r.state === "paused") {
        r.resume();
        c.pausaMs = (c.pausaMs || 0) + Date.now() - c.pausaDesde;
        c.pausaDesde = 0;
      } else return false;
    } catch (e) {
      return false;
    }
    camBotones();
    return true;
  }
  /* v11.53: el anotador ve cómo está la cámara (directos.cam_est) y le manda órdenes (directos.cam_ord):
     empezar a grabar, pausar y reanudar. Este móvil las mira cada 4 s con el resto del anotador.
     Sin supabase-anotador-grabar.sql no se insiste. */
  let camEstNo = false;
  const camEstDe = (c) => (c.listo && !c.guardado ? "listo" : c.rec ? (c.pausaDesde ? "pausa" : "rec") : "lista");
  function camEst(c, e) {
    let x = c && !c.tr && liveRows[c.id];
    if (!x || !x.anotador || camEstNo || x._camEst === e) return;
    x._camEst = e;
    db.from("directos")
      .update({ cam_est: e })
      .eq("id", x.id)
      .then(
        (r) => {
          if (!r || !r.error) return;
          x._camEst = undefined;
          if (/cam_est|schema cache|column/i.test(String(r.error.message || r.error))) camEstNo = true;
        },
        () => (x._camEst = undefined),
      );
  }
  /* v11.62: el anotador ve si este móvil sigue la jugada (directos.cam_sig) y puede ponerlo o quitarlo.
     Sin supabase-anotador-sigue.sql no se insiste. */
  let camSigNo = false;
  function camSig(c, v) {
    let x = c && !c.tr && liveRows[c.id];
    if (v === undefined) v = !!(c && c.sg);
    if (!x || !x.anotador || camSigNo || x._camSig === v) return;
    x._camSig = v;
    db.from("directos")
      .update({ cam_sig: v })
      .eq("id", x.id)
      .then(
        (r) => {
          if (!r || !r.error) return;
          x._camSig = undefined;
          if (/cam_sig|schema cache|column/i.test(String(r.error.message || r.error))) camSigNo = true;
        },
        () => (x._camSig = undefined),
      );
  }
  /* v11.69: el anotador ve el encuadre de «Seguir la jugada» (directos.cam_enc: a, m o c) y lo cambia.
     Sin supabase-anotador-encuadre.sql no se insiste. */
  let camEncNo = false;
  function camEnc(c) {
    let x = c && !c.tr && liveRows[c.id],
      v = sgEnc();
    if (!x || !x.anotador || camEncNo || x._camEnc === v) return;
    x._camEnc = v;
    db.from("directos")
      .update({ cam_enc: v })
      .eq("id", x.id)
      .then(
        (r) => {
          if (!r || !r.error) return;
          x._camEnc = undefined;
          if (/cam_enc|schema cache|column/i.test(String(r.error.message || r.error))) camEncNo = true;
        },
        () => (x._camEnc = undefined),
      );
  }
  /* v11.71: el anotador ve la lente del móvil que graba (directos.cam_len: 05 o 1) y la cambia.
     Sin supabase-anotador-lente.sql no se insiste. */
  let camLenNo = false;
  function camLen(c) {
    let x = c && !c.tr && liveRows[c.id],
      v = c && c.frente ? "f" : c && c.lente === "05" ? "05" : "1";
    if (!x || !x.anotador || camLenNo || x._camLen === v) return;
    x._camLen = v;
    db.from("directos")
      .update({ cam_len: v })
      .eq("id", x.id)
      .then(
        (r) => {
          if (!r || !r.error) return;
          x._camLen = undefined;
          if (/cam_len|schema cache|column/i.test(String(r.error.message || r.error))) camLenNo = true;
        },
        () => (x._camLen = undefined),
      );
  }
  /* v11.66: el anotador ve si este móvil está emitiendo para la familia (directos.cam_emi).
     Sin supabase-anotador-tripode.sql no se insiste. */
  let camEmiNo = false;
  function camEmi(c, v) {
    let x = c && !c.tr && liveRows[c.id];
    if (v === undefined) v = !!(c && c.emite);
    if (!x || !x.anotador || camEmiNo || x._camEmi === v) return;
    x._camEmi = v;
    db.from("directos")
      .update({ cam_emi: v })
      .eq("id", x.id)
      .then(
        (r) => {
          if (!r || !r.error) return;
          x._camEmi = undefined;
          if (/cam_emi|schema cache|column/i.test(String(r.error.message || r.error))) camEmiNo = true;
        },
        () => (x._camEmi = undefined),
      );
  }
  /* ===== Móvil en el trípode (v11.66) =====
     Idea de un entrenador: deja el móvil en el trípode con la app abierta y, cuando empieza el partido,
     el anotador abre la cámara desde su enlace (y si quiere, emite para la familia y graba).
     Mientras espera: pantalla encendida (luz «tri», pedida dentro del toque), la cámara cerrada (no gasta
     batería ni se calienta) y directos.cam_est = 'espera'. El permiso de la cámara se pide ya, con el
     entrenador delante, para que luego se abra sin preguntar. */
  let tri = null,
    triNo = false;
  function triEst(e) {
    let t = tri,
      x = t && liveRows[t.id];
    if (!x || !x.anotador || (triNo && e)) return;
    if (x._camEst === e) return;
    x._camEst = e;
    db.from("directos")
      .update({ cam_est: e })
      .eq("id", x.id)
      .then(
        (r) => {
          if (!r || !r.error) return;
          x._camEst = undefined;
          if (e && /cam_est|check|schema cache|column/i.test(String(r.error.message || r.error))) {
            triNo = true;
            let el = document.querySelector(".tri [data-trino]");
            if (el) el.hidden = false;
          }
        },
        () => (x._camEst = undefined),
      );
  }
  async function triPon(x) {
    if (tri || cam || !x) return;
    if (!x.anotador) return note("Primero crea el enlace del anotador (más abajo, «Anotador»).");
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream)
      return note("Este móvil o navegador no permite grabar vídeo desde la app.");
    /* Dentro del toque: así en iPhone el vídeo de la luz puede sonar y la pantalla no se apaga */
    luzPon("tri");
    let t = (tri = { id: x.partido_id });
    try {
      let s = await navigator.mediaDevices.getUserMedia({ video: camVideo(false), audio: true });
      s.getTracks().forEach((k) => k.stop());
    } catch (e) {
      if (tri === t) triQuita();
      return note(
        e && e.name === "NotAllowedError"
          ? "No hay permiso para usar la cámara. Actívalo en los ajustes del móvil (permisos de la app o de Chrome) y vuelve a intentarlo."
          : "No se ha podido abrir la cámara.",
      );
    }
    if (tri !== t || cam) return;
    /* Las órdenes que ya había no se hacen: se apunta la última */
    try {
      let r = await db.from("directos").select("cam_ord").eq("id", x.id),
        o = r && r.data && r.data[0] && r.data[0].cam_ord;
      t.ordN = (o && +o.n) || 0;
    } catch (e) {}
    if (tri !== t || cam) return;
    triCaja(t);
    triEst("espera");
  }
  function triCaja(t) {
    let box = (t.box = document.createElement("div"));
    box.className = "tri";
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-label", "Móvil en el trípode");
    box.innerHTML = `<div class="tri-in"><div class="tri-ic" aria-hidden="true">📱</div><h2>Móvil en el trípode</h2><p class="tri-big">Esperando al anotador…</p><p>Cuando el anotador pulse <b>«🎥 Abrir la cámara»</b> en su enlace, la cámara se abre sola aquí. Desde su enlace también puede <b>emitir para la familia</b> (Pro), <b>grabar</b>, pausar y seguir la jugada.</p><p class="cam-luz" data-camluz role="status"></p><p class="cam-luz no" data-trino ${triNo ? "" : "hidden"}>Falta un paso en el servidor para que el anotador abra la cámara desde su enlace (avisa a quien lleva la app). Mientras, ábrela tú con «Abrir la cámara ya».</p><p class="tri-tip">No bloquees el móvil ni salgas de la app. Pon el móvil en horizontal y, si vas a esperar mucho, conéctalo a una batería.</p><div class="tri-bt"><button class="primary" data-tri="abrir">🎥 Abrir la cámara ya</button><button class="secondary" data-tri="salir">Salir</button></div></div>`;
    box.addEventListener("click", (e) => {
      let b = e.target.closest("[data-tri]");
      if (!b) return;
      if (b.dataset.tri === "salir") triQuita();
      else triAbre();
    });
    document.body.appendChild(box);
    document.body.classList.add("tri-on");
    luzAviso();
  }
  function triQuita() {
    let t = tri;
    if (!t) return;
    triEst(null);
    if (t.box) t.box.remove();
    document.body.classList.remove("tri-on");
    tri = null;
    luzQuita("tri");
  }
  /* El anotador ha mandado una orden: «abrir» abre la cámara; «emit1» la abre y emite para la familia.
     Como en la cámara, la primera vez solo se apunta la última orden que había */
  function triOrden(o) {
    let t = tri;
    if (!t || !t.box) return;
    let n = (o && +o.n) || 0,
      ya = t.ordN;
    if (ya === undefined || n <= ya) return void (t.ordN = Math.max(n, ya || 0));
    t.ordN = n;
    if (o.a === "abrir" || o.a === "emit1") triAbre(o.a === "emit1", true);
  }
  async function triAbre(emi, anot) {
    let t = tri;
    if (!t || t.abriendo) return;
    t.abriendo = true;
    await camAbre(t.id);
    t.abriendo = false;
    if (!cam) return;
    /* Ya está la cámara (con su propia luz): fuera la espera */
    if (t.box) t.box.remove();
    document.body.classList.remove("tri-on");
    if (tri === t) tri = null;
    luzQuita("tri");
    cam.ordN = t.ordN;
    camEst(cam, camEstDe(cam));
    if (anot) note(emi ? "El anotador ha abierto la cámara y enciende el directo para la familia." : "El anotador ha abierto la cámara.", true);
    if (emi) camEmite();
  }
  function camOrden(o) {
    let c = cam;
    if (!c || c.tr) return;
    let n = (o && +o.n) || 0,
      ya = c.ordN;
    /* La primera vez solo se apunta la última orden que había: las de antes de abrir la cámara no se hacen */
    if (ya === undefined || n <= ya) return void (c.ordN = Math.max(n, ya || 0));
    c.ordN = n;
    /* v11.66: el anotador enciende o corta el vídeo en directo para la familia */
    if (o.a === "abrir") return;
    if (o.a === "emit1") {
      if (!c.emite) {
        camEmite();
        if (c.emite) note("El anotador ha encendido el directo para la familia.", true);
      }
      return;
    }
    if (o.a === "emit0") {
      if (c.emite) {
        camCorta();
        camBotones();
        note("El anotador ha cortado el directo para la familia.", true);
      }
      return;
    }
    /* v11.71: el anotador cambia la lente (len05 / len1) */
    if (o.a === "len05" || o.a === "len1") {
      if ((o.a === "len05") !== (c.lente === "05")) {
        let c0 = c;
        lentePon(c).then(() => cam === c0 && (c0.lente === "05") === (o.a === "len05") && note(c0.lente === "05" ? "El anotador ha puesto la lente 0,5x." : "El anotador ha puesto la lente 1x.", true));
      }
      return;
    }
    /* v11.69: el anotador cambia el encuadre (enca / encm / encc) */
    if (/^enc[amc]$/.test(o.a)) {
      let n = o.a.slice(3);
      if (sgEnc() !== n) {
        sgPonEnc(n);
        note("El anotador ha puesto el encuadre «" + SG_ENC[n][0] + "».", true);
      }
      return;
    }
    if (o.a === "sig1" || o.a === "sig0") {
      if (o.a === "sig1" && !c.sg) {
        sgPon(c);
        if (c.sg) note("El anotador ha puesto «🎯 Seguir la jugada».", true);
      } else if (o.a === "sig0" && c.sg) {
        sgApaga(c);
        note("El anotador ha quitado «🎯 Seguir la jugada»: se ve todo el campo.", true);
      }
      return;
    }
    if (o.a === "rec") {
      if (c.rec) return;
      if (c.listo && !c.guardado)
        return note("El anotador quiere empezar a grabar, pero aquí hay un vídeo sin guardar. Guárdalo y pulsa «Grabar otro trozo».");
      c.listo = null;
      c.enArchivos = false;
      camGraba();
      if (c.rec) note("El anotador ha empezado a grabar.", true);
    } else if (o.a === "stop") {
      if (!c.rec) return;
      c.parando = true;
      c.rec.stop();
      note("El anotador ha parado la grabación. Guarda el vídeo en este móvil (" + (camFotos() ? "«Guardar en Fotos»" : "«Guardar en el móvil»") + ") antes de grabar otro trozo.");
    } else if (camPausa(o.a === "pause")) note(o.a === "pause" ? "El anotador ha pausado la grabación." : "El anotador ha reanudado la grabación.", true);
  }
  /* tr: grabar un entrenamiento ({ fecha, equipo }); sin marcador ni emisión */
  async function camAbre(id, frente, tr) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream)
      return note("Este móvil o navegador no permite grabar vídeo desde la app.");
    /* v11.65: la pantalla encendida se pide ya, dentro del toque en «Cámara». Después de pedir la cámara el
       toque ya no cuenta y el iPhone solo deja el vídeo de la luz en silencio, que no evita que se bloquee:
       con el móvil en el trípode esperando al anotador (sin tocar nada más) la pantalla se apagaba. */
    luzPon("cam");
    /* v11.72: el mezclador del sonido se crea aquí, dentro del toque (si no, el iPhone lo deja mudo) */
    let ac = camAC();
    let s;
    try {
      s = await navigator.mediaDevices.getUserMedia({ video: camVideo(frente), audio: true });
    } catch (e) {
      if (!cam) luzQuita("cam");
      if (ac) ac.close().catch(() => {});
      return note(
        e && e.name === "NotAllowedError"
          ? "No hay permiso para usar la cámara. Actívalo en los ajustes del móvil (permisos de la app o de Chrome) y vuelve a intentarlo."
          : "No se ha podido abrir la cámara.",
      );
    }
    let box = document.createElement("div");
    box.className = "cam";
    box.innerHTML = '<div class="cam-vw"><canvas class="cam-cv" aria-label="Vista de la cámara con el marcador"></canvas></div><div class="cam-ui"></div>';
    let v = document.createElement("video");
    v.muted = true;
    v.playsInline = true;
    v.srcObject = new MediaStream(s.getVideoTracks());
    document.body.appendChild(box);
    document.body.classList.add("cam-on");
    cam = { id: tr ? trLiveKey() : id, tr: tr || null, s, v, video: v, box, canvas: box.querySelector("canvas"), frente: !!frente, rec: null, listo: null, pick: false, giro: camGiroGuardado(), rot: 0 };
    cam.ctx = cam.canvas.getContext("2d");
    cam.conAudio = s.getAudioTracks().length > 0;
    cam.ac = ac;
    s.getTracks().forEach(camVigila);
    cam.vig = setInterval(camRevisa, 2000);
    cam.out = cam.canvas.captureStream(30);
    camSyncOut();
    try {
      await v.play();
    } catch (e) {}
    camLuz();
    camPinta();
    camBotones();
    /* v11.71: si la última vez se usó la lente 0,5x, se pone sola (Pro, o si este partido ya cuenta) */
    try {
      if (!frente && localStorage.getItem("mf_cam_lente") === "05" && (esPro() || (envLee().lente || []).includes(cam.id))) {
        let c = cam;
        if (await camLente(c, true)) cam === c && camBotones();
      }
    } catch (e) {}
    /* v11.59: con Pro, si la última vez se dejó «Seguir la jugada» puesto, se pone solo */
    try {
      if (esPro() && localStorage.getItem("mf_cam_sigue") === "1") sgPon(cam);
    } catch (e) {}
    /* v11.52: «Emitir en directo» desde el entreno: se prepara ya el enlace para mandarlo a las familias */
    if (tr && tr.live) {
      let c = cam;
      if (await trLiveRow(c)) cam === c && camBotones();
    }
  }
  /* Cambia de cámara sin cortar la grabación ni el directo (solo se cambia la imagen que se pinta) */
  async function camGira() {
    let c = cam,
      n;
    try {
      n = await navigator.mediaDevices.getUserMedia({ video: camVideo(!c.frente) });
    } catch (e) {
      return note("No se ha podido cambiar de cámara.");
    }
    if (cam !== c) return n.getTracks().forEach((t) => t.stop());
    c.s.getVideoTracks().forEach((t) => {
      t.stop();
      c.s.removeTrack(t);
    });
    n.getVideoTracks().forEach((t) => (c.s.addTrack(t), camVigila(t)));
    c.v.srcObject = new MediaStream(n.getVideoTracks());
    c.v.play().catch(() => {});
    c.frente = !c.frente;
    c.lente = "1";
    camBotones();
  }
  function camSuelta() {
    if (!cam) return;
    camCorta();
    clearTimeout(cam.raf);
    clearInterval(cam.vig);
    clearTimeout(cam.recT);
    cam.s.getTracks().forEach((t) => t.stop());
    if (cam.ac) cam.ac.close().catch(() => {});
    luzQuita("cam");
  }
  function camCierra() {
    if (!cam) return;
    if (cam.rec && !confirm("Se está grabando. Si cierras, se pierde lo grabado. ¿Cerrar?")) return;
    if (cam.emite && !cam.rec && !confirm("Se cortará el vídeo en directo. ¿Cerrar?")) return;
    if (cam.listo && !cam.guardado && !confirm("Aún no has guardado el vídeo. Si cierras, se pierde. ¿Cerrar?")) return;
    camEst(cam, null);
    camSig(cam, false);
    camEmi(cam, false);
    if (cam.rec) {
      cam.rec.ondataavailable = cam.rec.onstop = null;
      try {
        cam.rec.stop();
      } catch (e) {}
    }
    camSuelta();
    cam.box.remove();
    document.body.classList.remove("cam-on");
    cam = null;
    render();
  }
  async function camGraba() {
    let c = cam,
      tipo = camTipo(),
      r;
    if (c.ac && c.ac.state !== "running") await c.ac.resume().catch(() => {});
    camSyncOut();
    let out = c.out;
    try {
      r = new MediaRecorder(out, { mimeType: tipo || undefined, videoBitsPerSecond: c.canvas.width >= 1600 || c.canvas.height >= 1600 ? 4000000 : 2500000, audioBitsPerSecond: 96000 });
    } catch (e) {
      return note("Este móvil no permite grabar vídeo desde la app.");
    }
    c.trozos = [];
    c.tipo = r.mimeType || tipo || "video/webm";
    r.ondataavailable = (e) => e.data && e.data.size && c.trozos.push(e.data);
    r.onerror = () => (c.cortada = true);
    r.onstop = () => {
      if (!c.parando) c.cortada = true;
      c.parando = false;
      c.sinSonido = false;
      c.listo = new Blob(c.trozos, { type: c.tipo });
      c.trozos = [];
      c.dur = camT(c);
      c.pausaDesde = 0;
      c.rec = null;
      c.guardado = false;
      c.enArchivos = false;
      camLuz();
      camBotones();
      if (c.cortada) {
        c.cortada = false;
        note("La grabación se ha parado sola (el móvil cortó la cámara: una llamada, otra app, un aviso del móvil o la pantalla apagada). Lo grabado hasta ese momento está listo: guárdalo y pulsa «Grabar otro trozo».");
      }
    };
    r.start(2000);
    c.rec = r;
    c.t0 = Date.now();
    c.pausaMs = 0;
    c.pausaDesde = 0;
    camLuz();
    camBotones();
  }
  /* Aviso al volver si la app se fue de la pantalla grabando o emitiendo (v11.50: con cómo dejar la pantalla siempre encendida) */
  const camTxtApagada = () =>
    "Has salido de la app mientras " +
    (cam && cam.emite ? "emitías" : "grababas") +
    " (una llamada, otra app o la pantalla apagada). " +
    (cam && cam.emite ? "El directo se vuelve a conectar solo. " : "La grabación sigue, pero ese rato puede no haberse grabado. ") +
    (luzIOS
      ? "Si la pantalla se apagó sola: en el iPhone o iPad ve a Ajustes › Pantalla y brillo › Bloqueo automático › Nunca durante el partido, y quita el Modo de bajo consumo (con él se bloquea a los 30 segundos)."
      : "Si la pantalla se apagó sola: en Ajustes › Pantalla › Tiempo de espera de la pantalla, pon el máximo durante el partido, y quita el ahorro de batería.");
  /* Que no se apague la pantalla mientras la cámara está abierta (en el trípode, antes de grabar, grabando o emitiendo) */
  function camLuz() {
    if (cam) luzPon("cam");
  }
  /* Si la cámara o el micro se cortan (llamada, pantalla apagada, otra app que los usa…), no se para nada:
     el vídeo sigue con el cartel «Pausa» y la cámara y el micro se piden otra vez solos */
  function camVigila(t) {
    t.addEventListener("ended", () => {
      try {
        t.stop();
      } catch (e) {}
      camRevisa();
    });
    t.addEventListener("mute", camRevisa);
    t.addEventListener("unmute", camRevisa);
  }
  /* v11.72: un entrenador perdía la grabación cuando el iPhone avisaba del 20 % de batería: el aviso corta un
     momento el micro y, si el micro va directo a la grabación, el iPhone para la grabación entera. Ahora el
     sonido pasa por un mezclador de la app (Web Audio) cuya pista no se corta nunca: si el micro se va, se graba
     silencio y, cuando vuelve, se engancha otra vez al mezclador sin parar la grabación. Sin mezclador (iPad
     muy antiguo o si el móvil no lo deja), como antes. */
  function camAC() {
    let AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try {
      let ac = new AC();
      if (typeof ac.createMediaStreamDestination !== "function") {
        ac.close().catch(() => {});
        return null;
      }
      if (ac.resume) ac.resume().catch(() => {});
      return ac;
    } catch (e) {
      return null;
    }
  }
  /* Engancha el micro que funciona al mezclador. Devuelve la pista del mezclador (o null si no hay) */
  function camMezcla(c) {
    if (!c.ac || !c.conAudio || c.ac.state === "closed") return null;
    try {
      if (!c.mixDst) c.mixDst = c.ac.createMediaStreamDestination();
      let mic = c.s.getAudioTracks().find((t) => t.readyState === "live");
      if (mic && c.mixMic !== mic) {
        if (c.mixSrc) c.mixSrc.disconnect();
        c.mixSrc = c.ac.createMediaStreamSource(new MediaStream([mic]));
        c.mixSrc.connect(c.mixDst);
        c.mixMic = mic;
      }
      return c.mixDst.stream.getAudioTracks()[0] || null;
    } catch (e) {
      return null;
    }
  }
  /* El audio que se graba o se emite es siempre el micro que está funcionando (v11.72: a través del mezclador) */
  function camSyncOut() {
    let c = cam,
      o = c.out,
      m = c.ac && c.ac.state === "running" ? camMezcla(c) : null,
      a = m ? [m] : c.s.getAudioTracks();
    c.usaMezcla = !!m;
    o.getAudioTracks().forEach((t) => a.includes(t) || o.removeTrack(t));
    a.forEach((t) => o.getAudioTracks().includes(t) || o.addTrack(t));
  }
  function camRevisa() {
    let c = cam;
    if (!c) return;
    /* v11.72: tras un aviso del sistema el mezclador puede quedarse en pausa: se reanuda */
    if (c.ac && c.ac.state !== "running" && c.ac.state !== "closed" && !document.hidden) c.ac.resume().catch(() => {});
    let ahora = Date.now(),
      falta = false;
    c.s.getTracks().forEach((t) => {
      if (t.readyState === "ended") return (falta = true);
      if (!t.muted) return (t.mfMudo = 0);
      t.mfMudo = t.mfMudo || ahora;
      /* El iPhone a veces deja la cámara en pausa al acabar la llamada: con la app delante, se pide otra vez */
      if (!document.hidden && t.kind === "video" && ahora - t.mfMudo > 6000) {
        t.stop();
        falta = true;
      }
    });
    let vivas = (k) => c.s.getTracks().filter((t) => t.kind === k && t.readyState === "live"),
      pausa = camSinImagen(c) || (c.conAudio && (!vivas("audio").length || vivas("audio")[0].muted));
    if (!vivas("video").length || (c.conAudio && !vivas("audio").length)) falta = true;
    if (pausa !== !!c.pausa) {
      c.pausa = pausa;
      if (pausa) c.huboPausa = true;
      else if (c.huboPausa) {
        c.huboPausa = false;
        note(
          "La cámara y el sonido han vuelto." +
            (c.rec ? " La grabación ha seguido todo el rato." : "") +
            (c.emite ? " La familia vuelve a ver el vídeo." : "") +
            (c.sinSonido ? " Ojo: en este vídeo el sonido no vuelve hasta que pulses «Parar» y grabes otro trozo." : ""),
          true,
        );
      }
      camBotones();
    }
    if (falta) camRecupera();
  }
  /* Vuelve a pedir la cámara o el micro que se han cortado, sin parar la grabación ni el directo */
  async function camRecupera() {
    let c = cam;
    if (!c || c.recup || document.hidden) return;
    let vivas = (k) => c.s.getTracks().filter((t) => t.kind === k && t.readyState === "live"),
      nv = !vivas("video").length,
      na = c.conAudio && !vivas("audio").length;
    if (!nv && !na) return;
    c.recup = true;
    let n = null;
    try {
      n = await navigator.mediaDevices.getUserMedia({ video: nv ? camVideo(c.frente) : false, audio: na });
    } catch (e) {}
    c.recup = false;
    if (cam !== c) return n && n.getTracks().forEach((t) => t.stop());
    clearTimeout(c.recT);
    if (!n) {
      /* Sigue la llamada o la cámara la usa otra app: se vuelve a probar cada vez más espaciado */
      c.intentos = (c.intentos || 0) + 1;
      c.recT = setTimeout(camRecupera, Math.min(30000, 2000 * c.intentos));
      return;
    }
    c.intentos = 0;
    n.getTracks().forEach((t) => {
      c.s.getTracks().forEach((o) => {
        if (o.kind !== t.kind) return;
        o.stop();
        c.s.removeTrack(o);
      });
      c.s.addTrack(t);
      camVigila(t);
    });
    if (nv) {
      c.v.srcObject = new MediaStream(c.s.getVideoTracks());
      c.v.play().catch(() => {});
    }
    if (na) {
      let a = c.s.getAudioTracks()[0];
      if (c.aSnd && a) c.aSnd.replaceTrack(a).catch(() => {});
      /* v11.72: con el mezclador, el micro nuevo se engancha sin parar la grabación. Sin él, una grabación en
         marcha no admite otro micro: el vídeo sigue sin sonido hasta el próximo trozo */
      if (c.rec && c.usaMezcla) camMezcla(c);
      else if (c.rec) c.sinSonido = true;
      else camSyncOut();
    }
    camRevisa();
  }
  /* ===== Entreno en directo (v11.52) =====
     Un directo por día y entrenador (partido_id «tr:fecha:usuario», sin marcador: jornada = TR_JOR).
     El vídeo va igual que el del partido (Edge Function video-directo, máximo 25 viendo a la vez). */
  const TR_JOR = "🏃 Entreno";
  const trLiveKey = () => "tr:" + ymd(new Date()) + ":" + curUser;
  const esTrLive = (x) => !!x && x.jornada === TR_JOR;
  const trLiveWa = (x) =>
    "https://wa.me/?text=" +
    encodeURIComponent(`📡 *Entreno en directo · ${x.equipo || teamName()}*\nSigue el entreno de hoy en directo desde aquí (no hace falta cuenta):\n${liveUrl(x)}`);
  async function trLiveRow(c) {
    let t = state.trainings.find((z) => z.fecha === c.tr.fecha && ubDeTr(z)),
      l = t ? ubDeTr(t) : null,
      d = {
        modalidad: ["7", "11", "fs"].includes(String(state.mode)) ? String(state.mode) : "7",
        equipo: String(c.tr.equipo || "Mi equipo").slice(0, 60) || "Mi equipo",
        jornada: TR_JOR,
        lugar: l ? { n: String(l.n || "").slice(0, 120), ...(ubGeo(l) || {}) } : null,
      },
      x = liveRows[c.id],
      r;
    if (!x) {
      /* Puede que ya exista (abierto en otro móvil): se busca antes de crearlo */
      try {
        r = await db.from("directos").select("*").eq("partido_id", c.id);
        if (!r.error && r.data && r.data[0]) x = liveRows[c.id] = r.data[0];
      } catch (e) {}
    }
    if (x) {
      if (x.equipo !== d.equipo || x.modalidad !== d.modalidad || JSON.stringify(x.lugar || null) !== JSON.stringify(d.lugar)) {
        try {
          r = await db.from("directos").update(d).eq("id", x.id).select("id");
          if (!r.error) Object.assign(x, d);
        } catch (e) {}
      }
      return x;
    }
    let row = { id: crypto.randomUUID(), owner_id: curUser, partido_id: c.id, rival: "", gf: 0, gc: 0, estado: "pre", parte_min: 30, acum_ms: 0, desde: null, eventos: [], ...d };
    try {
      r = await db.from("directos").insert(row).select();
    } catch (e) {
      r = { error: e };
    }
    if (r.error) {
      note(liveErr(String(r.error.message || r.error)));
      return null;
    }
    x = liveRows[c.id] = (r.data && r.data[0]) || row;
    x._seen = new Set();
    x._clk = liveClk(x);
    return x;
  }
  async function camEmite() {
    let c = cam;
    if (plan !== "pro" && !c.tr) return note("El vídeo en directo para la familia es del plan Pro. Grabar en el móvil es gratis.");
    if (!window.RTCPeerConnection) return note("Este móvil no permite emitir vídeo en directo.");
    /* v11.52: entreno en directo. Plan gratuito: LIM.etv entrenos al mes (cada día cuenta una vez) */
    if (c.tr) {
      if (!(await trLiveRow(c)) || cam !== c) return;
      if (!envPuede("etv", c.id)) return;
    }
    c.emite = "con";
    camBotones();
    camLuz();
    try {
      let pc = new RTCPeerConnection({ iceServers: VID_ICE, bundlePolicy: "max-bundle" }),
        tr = c.out
          .getVideoTracks()
          .concat(c.s.getAudioTracks().filter((t) => t.readyState === "live").slice(0, 1))
          .map((t) => pc.addTransceiver(t, { direction: "sendonly" }));
      c.pc = pc;
      let as = tr.find((t) => t.sender.track.kind === "audio");
      c.aSnd = as ? as.sender : null;
      let vs = tr.find((t) => t.sender.track.kind === "video");
      if (vs) {
        let pr = vs.sender.getParameters();
        pr.encodings = pr.encodings && pr.encodings.length ? pr.encodings : [{}];
        pr.encodings[0].maxBitrate = 1500000;
        vs.sender.setParameters(pr).catch(() => {});
      }
      await pc.setLocalDescription(await pc.createOffer());
      await vidIce(pc);
      let d = await vidFn(
        {
          accion: "emitir",
          directo: liveRows[c.id].id,
          sdp: pc.localDescription.sdp,
          pistas: tr.map((t) => ({ mid: t.mid, trackName: t.sender.track.kind === "video" ? "v" : "a" })),
        },
        true,
      );
      if (cam !== c || c.pc !== pc) return pc.close();
      await pc.setRemoteDescription({ type: "answer", sdp: d.sdp });
      pc.onconnectionstatechange = () => {
        if (cam !== c || c.pc !== pc) return;
        if (pc.connectionState === "connected") c.emite = "on";
        if (pc.connectionState === "failed" || pc.connectionState === "disconnected") {
          c.emite = "con";
          /* Se ha cortado (cobertura): se vuelve a conectar sola */
          clearTimeout(c.reint);
          c.reint = setTimeout(() => cam === c && c.emite && c.pc === pc && (pc.close(), camEmite()), pc.connectionState === "failed" ? 1000 : 8000);
        }
        camBotones();
      };
    } catch (e) {
      if (c.pc) c.pc.close();
      c.pc = null;
      c.emite = null;
      camLuz();
      camBotones();
      note(e.message);
    }
  }
  function camCorta(aviso) {
    let c = cam;
    if (!c || !c.emite) return;
    clearTimeout(c.reint);
    if (c.pc) c.pc.close();
    c.pc = null;
    c.aSnd = null;
    c.emite = null;
    camLuz();
    let x = liveRows[c.id];
    if (x && aviso !== false) vidFn({ accion: "parar", directo: x.id }, true).catch(() => {});
  }
  function camArchivo() {
    let c = cam,
      x = liveRows[c.id] || {},
      m = state.matches.find((z) => z.id === c.id) || {},
      lim = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase().slice(0, 30),
      ext = /mp4/.test(c.tipo) ? "mp4" : "webm",
      n = c.tr
        ? ["entreno", lim(c.tr.equipo), c.tr.fecha, new Date().toTimeString().slice(0, 5).replace(":", "h")].filter(Boolean).join("-")
        : ["partido", lim(x.equipo), lim(x.rival), m.fecha || "", new Date().toTimeString().slice(0, 5).replace(":", "h")].filter(Boolean).join("-");
    return new File([c.listo], n + "." + ext, { type: c.tipo.split(";")[0] });
  }
  /* v11.54: en iPhone/iPad «Guardar en el móvil» (descarga) no lo deja en Fotos: va a la app Archivos › Descargas,
     y solo si se acepta el aviso «Descargar» de Safari. Por eso allí el botón principal es «Guardar en Fotos»
     (compartir › «Guardar vídeo») y el vídeo no se da por guardado con la descarga. */
  const camFotos = () => luzIOS && !!navigator.canShare;
  function camFinHtml(c) {
    let mb = Math.max(1, Math.round(c.listo.size / 1048576)),
      cab = `<p><b>Vídeo listo</b> · ${esc(camHora(c.dur))} · ${mb} MB</p>`;
    if (camFotos())
      return `${cab}<p class="cam-tip">En iPhone: pulsa <b>«Guardar en Fotos»</b> y elige <b>«Guardar vídeo»</b>. Con «Guardar en Archivos», Safari pregunta «¿Descargar?»: pulsa «Descargar» y el vídeo queda en la app <b>Archivos › Descargas</b> (no en Fotos).${c.guardado ? " <b>✓ Ya está en Fotos.</b>" : c.enArchivos ? " Si ya lo ves en Archivos, puedes grabar otro trozo." : ""}</p><button class="primary" data-cam="share">${ic("image", 18)}Guardar en Fotos</button><button class="secondary" data-cam="save">${ic("share", 18)}Guardar en Archivos</button>`;
    return `${cab}<button class="primary" data-cam="save">${ic("image", 18)}Guardar en el móvil</button>${navigator.canShare ? `<button class="secondary" data-cam="share">${ic("share", 18)}Compartir / Guardar en galería</button>` : ""}`;
  }
  function camGuarda() {
    let f = camArchivo(),
      u = URL.createObjectURL(f),
      a = document.createElement("a");
    a.href = u;
    a.download = f.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 60000);
    if (luzIOS) {
      /* No se sabe si han pulsado «Descargar»: no se da por guardado */
      cam.enArchivos = true;
      camBotones();
      return note("Si Safari pregunta «¿Descargar?», pulsa «Descargar». El vídeo queda en la app Archivos › Descargas (" + f.name + "), no en Fotos. Para tenerlo en Fotos, pulsa «Guardar en Fotos» y elige «Guardar vídeo».", true);
    }
    cam.guardado = true;
    camEst(cam, camEstDe(cam));
    note("Vídeo guardado en Descargas del móvil (" + f.name + ").", true);
  }
  async function camComparte() {
    let f = camArchivo();
    if (!navigator.canShare || !navigator.canShare({ files: [f] })) return camGuarda();
    try {
      await navigator.share({ files: [f], title: f.name });
      cam.guardado = true;
      camEst(cam, camEstDe(cam));
      camBotones();
      if (luzIOS) note("Si elegiste «Guardar vídeo», ya está en Fotos (puede tardar unos segundos en salir si es largo).", true);
    } catch (e) {
      if (!e || e.name !== "AbortError") {
        if (luzIOS) return note("No se ha podido abrir «Guardar en Fotos» (" + ((e && e.message) || "error") + "). Prueba «Guardar en Archivos». No cierres la cámara hasta tenerlo guardado.");
        camGuarda();
      }
    }
  }
  document.addEventListener("click", async (e) => {
    if (!cam) return;
    let b = e.target.closest("[data-cam]"),
      sc = e.target.closest("[data-camsc]"),
      x = liveRows[cam.id];
    if (sc) {
      cam.pick = false;
      if (x) liveGoal(x, "f", sc.dataset.camsc);
      return camBotones();
    }
    if (!b) return;
    let k = b.dataset.cam,
      m = state.matches.find((z) => z.id === cam.id);
    if (k === "close") return camCierra();
    if (k === "rec" || k === "emit" || k === "giro") camPideSensor();
    if (k === "giro") {
      cam.giro = CAM_GIROS[(CAM_GIROS.indexOf(cam.giro) + 1) % CAM_GIROS.length];
      if (cam.giro !== "auto") cam.rot = cam.giro;
      try {
        localStorage.setItem("mf_cam_giro", String(cam.giro));
      } catch (e) {}
      note(cam.giro === "auto" ? "Imagen automática: si el móvil está en horizontal con la rotación bloqueada, la imagen se endereza sola." : "Imagen: " + camGiroTxt(cam.giro).toLowerCase() + ". Así la ve la familia y así se graba.");
      return camBotones();
    }
    if (k === "sigue") return sgPon(cam);
    if (k === "encuadre") {
      /* v11.68: Abierto (se ve más campo, acerca poco) → Medio → Cerrado (acerca más) */
      let n = { a: "m", m: "c", c: "a" }[sgEnc()];
      sgPonEnc(n);
      return note(
        n === "a" ? "Encuadre abierto: se ve más campo y el balón, y acerca poco." : n === "m" ? "Encuadre medio: acerca algo más a la jugada." : "Encuadre cerrado: acerca mucho a la jugada (se ve menos campo y algo menos nítido).",
        true,
      );
    }
    if (k === "rec") return camGraba();
    if (k === "pause" || k === "resume") return camPausa(k === "pause");
    if (k === "stop") return cam.rec && ((cam.parando = true), cam.rec.stop());
    if (k === "save") return camGuarda();
    if (k === "emit") return camEmite();
    if (k === "unemit") {
      camCorta();
      return camBotones();
    }
    if (k === "share") return camComparte();
    if (k === "again") {
      if (!cam.guardado && !confirm(cam.enArchivos ? "¿Ya ves el vídeo en la app Archivos › Descargas? Si no lo has descargado, se pierde. ¿Seguir?" : "Aún no has guardado este vídeo. Si sigues, se pierde. ¿Seguir?")) return;
      cam.listo = null;
      cam.enArchivos = false;
      return camBotones();
    }
    if (k === "flip") return camGira();
    if (k === "lente") return lentePon(cam);
    if (k === "nopick") cam.pick = false;
    if (k === "gf" && x) {
      if (m && entries(m).length) cam.pick = true;
      else liveGoal(x, "f", "");
    }
    if (k === "gc" && x) liveGoal(x, "c");
    camBotones();
  });
  /* Al volver a la app con la cámara abierta: el vídeo de la cámara se vuelve a poner en marcha (el iPhone lo pausa) */
  document.addEventListener("visibilitychange", () => {
    let c = cam;
    if (!c) return;
    if (document.hidden) {
      if (c.rec || c.emite) c.fuera = true;
      /* Una llamada o salir de la app: la familia ve «Pausa» en vez de una imagen congelada */
      camCartel(c);
      return;
    }
    c.v.play().catch(() => {});
    if (c.fuera && (c.rec || c.emite)) note(camTxtApagada());
    c.fuera = false;
    camRevisa();
    /* Si el directo se cortó mientras estabas fuera, se vuelve a conectar ya */
    if (c.emite && c.pc && /failed|disconnected|closed/.test(c.pc.connectionState)) {
      let pc = c.pc;
      clearTimeout(c.reint);
      c.reint = setTimeout(() => cam === c && c.emite && c.pc === pc && (pc.close(), camEmite()), 300);
    }
  });
  window.addEventListener("beforeunload", (e) => {
    if (cam && (cam.rec || cam.emite || (cam.listo && !cam.guardado))) {
      e.preventDefault();
      e.returnValue = "";
    }
  });
  /* ===== Cámara externa (v11.55) =====
     Si el partido o el entreno se graba con otra cámara (XbotGo, Veo, una cámara de vídeo…), el
     entrenador la emite a YouTube (en «Oculto») y pega aquí el enlace. Quien abre el enlace del
     directo ve ese vídeo de YouTube justo debajo del marcador. Otros enlaces (Veo…) salen como botón.
     Se guarda en directos.video_ext (supabase-camara-externa.sql). Plan gratuito: LIM.ext partidos o
     entrenos al mes (cada directo cuenta una vez); con Pro, ilimitado. */
  const VEXT_MAX = 300;
  function vextParse(u) {
    u = String(u || "").trim();
    if (!u || u.length > VEXT_MAX) return null;
    if (!/^https?:\/\//i.test(u)) u = "https://" + u;
    let m = u.match(/^https?:\/\/(?:www\.|m\.|music\.)?(?:youtube\.com|youtube-nocookie\.com)\/(?:watch\?(?:[^#]*&)?v=|live\/|embed\/|shorts\/|v\/)([A-Za-z0-9_-]{11})(?![A-Za-z0-9_-])/i) || u.match(/^https?:\/\/youtu\.be\/([A-Za-z0-9_-]{11})(?![A-Za-z0-9_-])/i);
    if (m) return { yt: m[1], u: "https://www.youtube.com/watch?v=" + m[1] };
    /* Un enlace de YouTube sin vídeo concreto (canal, estudio…) no se puede ver dentro */
    if (/^https?:\/\/([a-z0-9-]+\.)*(youtube\.com|youtu\.be)(\/|$)/i.test(u)) return { malo: true };
    try {
      let x = new URL(u);
      if (x.protocol !== "https:" || !/\./.test(x.hostname)) return null;
      return { u: x.href.slice(0, VEXT_MAX), host: x.hostname.replace(/^www\./, "") };
    } catch (e) {
      return null;
    }
  }
  let vextNo = false;
  function vextHtml(x, tr) {
    if (!x) return "";
    let v = x._vextEdit ? null : vextParse(x.video_ext),
      donde = tr ? "el enlace del entreno" : "el enlace del directo",
      q = esPro() || (envLee().ext || []).includes(x.partido_id) ? "" : `<p class="muted lim-q">Plan gratuito: te quedan ${Math.max(0, LIM.ext - (envLee().ext || []).length)} de ${LIM.ext} este mes (partidos o entrenos). Con Pro, ilimitado.</p>`;
    return `<div class="lv-ext" data-vext-box="${esc(x.id)}"><h3>📺 Cámara externa <small>(YouTube, Veo, XbotGo…)</small></h3>${
      v
        ? `<p class="lv-ext-ok">✓ ${v.yt ? `Quien abra ${donde} ve <b>este vídeo de YouTube</b> justo debajo del marcador.` : `Quien abra ${donde} ve el botón <b>«▶ Ver el vídeo»</b> (${esc(v.host || "")}) debajo del marcador.`}</p><p class="lv-ext-u"><a href="${esc(v.u)}" target="_blank" rel="noopener">${esc(v.u)}</a></p><div class="lv-ctl"><button class="secondary" data-vext="cambia">Cambiar el enlace</button><button class="danger" data-vext="quita">Quitar el vídeo</button></div>`
        : `<p class="muted">¿Lo grabas con <b>otra cámara</b> (por ejemplo un soporte XbotGo con la app de XbotGo, o una Veo)? Emítelo a <b>YouTube</b> (mejor en «Oculto») y pega aquí el enlace: quien abra ${donde} verá ese vídeo con tu marcador encima. Tú sigues llevando el ${tr ? "entreno" : "partido"} en esta app${tr ? "" : " (o el anotador)"}.</p><div class="lv-ext-in"><input id="vextIn" type="url" inputmode="url" maxlength="${VEXT_MAX}" placeholder="https://youtube.com/live/…" aria-label="Enlace del vídeo de la cámara externa" autocomplete="off" value="${esc(x._vextTmp || "")}"><button class="primary" data-vext="pon">Poner el vídeo</button>${x._vextEdit ? '<button class="secondary" data-vext="no">Cancelar</button>' : ""}</div><p class="hint">Vale el enlace de YouTube del directo o del vídeo («Compartir › Copiar enlace»). Otros enlaces, como el de Veo, salen como un botón para abrirlo. El vídeo de YouTube va unos segundos por detrás del marcador.</p>${q}`
    }</div>`;
  }
  const vextRow = (id) => Object.values(liveRows).find((z) => z && z.id === id);
  async function vextGuarda(x, val) {
    if (vextNo) return note("Falta un paso para la cámara externa: hay que ejecutar «supabase-camara-externa.sql» en Supabase.");
    let r;
    try {
      r = await db.from("directos").update({ video_ext: val }).eq("id", x.id).select("id");
    } catch (e) {
      r = { error: e };
    }
    if (r.error) {
      let t = String(r.error.message || r.error);
      if (/video_ext|schema cache|column/i.test(t)) {
        vextNo = true;
        return note("Falta un paso para la cámara externa: hay que ejecutar «supabase-camara-externa.sql» en Supabase.");
      }
      return note(liveErr(t));
    }
    x.video_ext = val;
    note(val ? "Listo: el vídeo ya sale en el enlace, debajo del marcador." : "Vídeo quitado del enlace.", true);
    return true;
  }
  function vextPinta(x) {
    if (state.live && liveRows[state.live] === x) return render();
    if ($("info") && !$("info").classList.contains("hidden") && $("infoBody").querySelector("[data-vext-box]")) trExtPinta(x);
  }
  document.addEventListener("click", async (e) => {
    let b = e.target.closest("[data-vext]"),
      box = b && b.closest("[data-vext-box]"),
      x = box && vextRow(box.dataset.vextBox);
    if (!b || !x) return;
    let k = b.dataset.vext;
    if (k === "quita") {
      if (!confirm("¿Quitar el vídeo de la cámara externa del enlace?")) return;
      if (await vextGuarda(x, null)) vextPinta(x);
      return;
    }
    if (k === "cambia" || k === "no") {
      x._vextEdit = k === "cambia";
      x._vextTmp = "";
      return vextPinta(x);
    }
    if (k === "pon") {
      let inp = box.querySelector("#vextIn"),
        v = vextParse(inp && inp.value);
      if (!v) return note("Pega el enlace completo del vídeo (empieza por https://).");
      if (v.malo) return note("Ese enlace de YouTube no es de un vídeo. En YouTube, abre el directo o el vídeo, pulsa «Compartir» y «Copiar enlace», y pégalo aquí.");
      if (!envPuede("ext", x.partido_id)) return;
      b.disabled = true;
      if (await vextGuarda(x, v.u)) x._vextEdit = false, (x._vextTmp = "");
      b.disabled = false;
      vextPinta(x);
    }
  });
  document.addEventListener("input", (e) => {
    if (e.target.id !== "vextIn") return;
    let box = e.target.closest("[data-vext-box]"),
      x = box && vextRow(box.dataset.vextBox);
    if (x) x._vextTmp = e.target.value.slice(0, VEXT_MAX);
  });
  /* Entrenos: la cámara externa del entreno de hoy (mismo enlace que «📡 Emitir en directo») */
  function trExtPinta(x) {
    ciOpen("Cámara externa del entreno", `${vextHtml(x, true)}<div class="lv-share"><h3>Enlace del entreno de hoy</h3><p class="muted">Es el mismo que el de «📡 Emitir en directo». Quien lo abra ve el entreno sin necesidad de cuenta.</p><input readonly value="${esc(liveUrl(x))}" aria-label="Enlace del entreno"><div class="lv-ctl"><a class="primary" data-cam-lnk href="${esc(trLiveWa(x))}" target="_blank" rel="noopener">${ic("share", 18)}Enviar el enlace</a></div></div>`);
    $("infoBody").scrollTop = 0;
  }
  async function trExtAbre() {
    let x = await trLiveRow({ id: trLiveKey(), tr: { fecha: ymd(new Date()), equipo: teamName() } });
    if (x) trExtPinta(x);
  }
  /* Vídeo en la página pública: se conecta cuando el entrenador emite y se reconecta si cambia */
  /* Máximo de personas viendo el vídeo a la vez (lo controla la Edge Function); cada espectador
     avisa cada 30 s de que sigue mirando y, si lo deja, su sitio queda libre para otro. */
  let pubVid = { desde: null, pc: null, sesion: null };
  const pubLleno = (on) => {
    let n = $("pubLleno");
    if (n) n.classList.toggle("hidden", !on);
  };
  async function pubVideo(desde) {
    let box = $("pubVid");
    if (!box || desde === pubVid.desde) return;
    pubVid.desde = desde;
    if (pubVid.pc) pubVid.pc.close();
    pubVid.pc = null;
    pubVid.sesion = null;
    let v = box.querySelector("video");
    if (!desde) {
      box.classList.add("hidden");
      pubLleno(false);
      v.srcObject = null;
      luzQuita("pub");
      return;
    }
    try {
      let d = await vidFn({ accion: "ver", codigo: PUB });
      if (pubVid.desde === desde) pubLleno(!!d.lleno);
      if (!d.video || pubVid.desde !== desde) {
        if (pubVid.desde === desde) pubVid.desde = null;
        return;
      }
      pubVid.sesion = d.sesion;
      let pc = new RTCPeerConnection({ iceServers: VID_ICE, bundlePolicy: "max-bundle" }),
        ms = new MediaStream();
      pubVid.pc = pc;
      pc.ontrack = (e) => {
        ms.addTrack(e.track);
        v.srcObject = ms;
        v.play().catch(() => {});
        box.classList.remove("hidden");
        /* v11.50: que no se apague la pantalla de quien está viendo el partido */
        luzPon("pub");
      };
      pc.onconnectionstatechange = () => {
        if (pubVid.pc !== pc) return;
        if (pc.connectionState === "failed") pubVid.desde = null; /* reintenta en la próxima vuelta */
        /* v11.50: cortado más de 8 s (cobertura): se vuelve a conectar solo */
        clearTimeout(pubVid.reint);
        if (pc.connectionState === "disconnected")
          pubVid.reint = setTimeout(() => {
            if (pubVid.pc === pc && pc.connectionState !== "connected") {
              pubVid.desde = null;
              pubLoad();
            }
          }, 8000);
      };
      await pc.setRemoteDescription({ type: "offer", sdp: d.sdp });
      await pc.setLocalDescription(await pc.createAnswer());
      await vidIce(pc);
      await vidFn({ accion: "responder", sesion: d.sesion, sdp: pc.localDescription.sdp });
    } catch (e) {
      if (pubVid.desde === desde) pubVid.desde = null;
    }
  }
  /* Página pública del enlace (sin cuenta): se actualiza sola cada 10 s */
  const pubShell = (h) =>
    `<div class="pub-in"><div class="brand"><span class="mark" role="img" aria-label="Logo JV32"></span><span class="word">Mi Fútbol <i>JV32</i></span></div><section class="panel live">${h}</section><p class="legal-links"><a href="${esc(location.pathname)}">¿Eres entrenador? Lleva tu equipo con Mi Fútbol JV32</a></p></div>`;
  /* v11.51: la página del enlace avisa de que sigue abierta (para el contador de espectadores del entrenador) */
  const pubQuien = (() => {
    try {
      let q = sessionStorage.getItem("mf_quien");
      if (!q) sessionStorage.setItem("mf_quien", (q = Math.random().toString(36).slice(2) + Date.now().toString(36)));
      return q;
    } catch (e) {
      return Math.random().toString(36).slice(2) + Date.now().toString(36);
    }
  })();
  async function pubLoad() {
    if (PUB && !document.hidden)
      try {
        db.rpc("directo_visto", { codigo: PUB, quien: pubQuien }).then(
          (r) => {
            let el = $("pubViendo");
            if (!el || !r || r.error || typeof r.data !== "number") return;
            el.innerHTML = viendoFrase(Math.max(1, r.data)).replace("el directo ahora", esTrLive(pubRow) ? "este entreno ahora" : "este partido ahora");
          },
          () => {},
        );
      } catch (e) {}
    let r;
    try {
      r = await db.rpc("ver_directo", { codigo: PUB });
    } catch (e) {
      r = { error: e };
    }
    if (r.error) {
      if (!pubRow)
        $("pubData").innerHTML =
          '<h2 class="h2s">Directo</h2><p class="muted">No se ha podido cargar el directo. Revisa tu conexión; lo volvemos a intentar solos.</p>';
      return;
    }
    pubRow = r.data || null;
    if (pubRow && pubRow.ahora)
      liveSkew = Date.parse(pubRow.ahora) - Date.now();
    pubVideo((pubRow && pubRow.video_desde) || null);
    if (!pubRow) {
      $("pubData").innerHTML = '<h2 class="h2s">Directo no disponible</h2><p class="muted">Este enlace no existe o el entrenador lo ha desactivado.</p>';
      return;
    }
    let hora = `<p class="muted lv-upd">Se actualiza solo · ${new Date().toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</p>`;
    if (esTrLive(pubRow)) return pubPinta(pubTrHtml(pubRow), hora);
    /* v11.55: arriba el marcador, debajo el vídeo de la cámara externa (si hay) y luego lo demás */
    pubPinta(
      `<div class="kicker">${liveOn(pubRow) ? "En directo" : pubRow.estado === "FIN" ? "Partido terminado" : "Directo"} · ${esc(MN(pubRow.modalidad))}${pubRow.jornada ? " · " + esc(pubRow.jornada) : ""}</div>${liveBoard(pubRow, serverNow(), false)}`,
      `${pubRow.estado === "pre" ? '<p class="hint">El partido aún no ha empezado. Deja esta página abierta o vuelve a entrar con el mismo enlace cuando empiece: el marcador se pone en marcha solo.</p>' : ""}${pubRow.lugar && typeof pubRow.lugar === "object" ? `<div class="pub-lug">${ubVer(pubRow.lugar.n, pubRow.lugar, { sinMapa: pubRow.estado !== "pre" })}</div>` : ""}<h3 class="lv-h">Goles, cambios y tarjetas</h3>${liveEvents(pubRow, false)}${hora}`,
    );
  }
  /* El vídeo de la cámara externa va en su sitio fijo (#pubExt): no se vuelve a cargar cada 10 s */
  function pubPinta(arriba, abajo) {
    if (!$("pubTop")) $("pubData").innerHTML = '<div id="pubTop"></div><div id="pubExt" class="pub-ext hidden"></div><div id="pubMore"></div>';
    $("pubTop").innerHTML = arriba;
    $("pubMore").innerHTML = abajo;
    pubExtPon(pubRow && pubRow.video_ext);
  }
  function pubExtPon(u) {
    let box = $("pubExt"),
      v = vextParse(u);
    if (!box || box.dataset.u === (v && v.u ? v.u : "")) return;
    box.dataset.u = v && v.u ? v.u : "";
    box.classList.toggle("hidden", !(v && v.u));
    $("pub") && $("pub").classList.toggle("pub-con-ext", !!(v && v.yt));
    box.innerHTML = !v || !v.u
      ? ""
      : v.yt
        ? `<div class="pub-ext-fr"><iframe src="https://www.youtube-nocookie.com/embed/${v.yt}?autoplay=1&mute=1&playsinline=1&rel=0" title="Vídeo del ${esTrLive(pubRow) ? "entreno" : "partido"}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div><p class="hint">📺 Vídeo de la cámara del equipo (YouTube). Empieza sin sonido: toca el vídeo para oírlo. Puede ir unos segundos por detrás del marcador. <a href="${esc(v.u)}" target="_blank" rel="noopener">Abrir en YouTube</a></p>`
        : `<a class="primary pub-ext-btn" href="${esc(v.u)}" target="_blank" rel="noopener">▶ Ver el vídeo${v.host ? " en " + esc(v.host) : ""}</a><p class="hint">El vídeo se abre en otra pestaña. Vuelve aquí para seguir el marcador.</p>`;
  }
  /* v11.52: enlace de un entreno en directo: solo el vídeo, sin marcador */
  function pubTrHtml(x) {
    document.title = "Entreno en directo · Mi Fútbol JV32";
    let on = !!x.video_desde,
      ext = !!vextParse(x.video_ext);
    return `<div class="kicker">${on || ext ? "● En directo" : "Entreno"} · ${esc(MN(x.modalidad))}</div><h2>🏃 Entreno de ${esc(x.equipo || "Mi equipo")}</h2>${on ? '<p class="hint">El entrenador está emitiendo el entreno. Si no ves el vídeo, espera unos segundos: entra solo.</p>' : ext ? "" : '<p class="hint">El entrenador todavía no está emitiendo. Deja esta página abierta: el vídeo aparece solo en cuanto empiece.</p>'}${x.lugar && typeof x.lugar === "object" ? `<div class="pub-lug">${ubVer(x.lugar.n, x.lugar, { sinMapa: on || ext })}</div>` : ""}`;
  }
  function startPub() {
    $("login").classList.add("hidden");
    $("app").classList.add("hidden");
    let box = document.createElement("main");
    box.id = "pub";
    box.className = "pub";
    document.body.appendChild(box);
    document.title = "Directo · Mi Fútbol JV32";
    box.innerHTML = pubShell(
      '<div id="pubVid" class="pub-vid hidden"><video playsinline autoplay muted controls aria-label="Vídeo del partido en directo"></video><button class="secondary small" data-pubsound>🔊 Activar sonido</button><p class="pub-gira muted">Gira el móvil para verlo en grande.</p></div><p id="pubLleno" class="pro-fin hidden">El vídeo ya lo están viendo 25 personas, que es el máximo por directo. Sigue aquí el marcador; el vídeo te entrará solo en cuanto quede un sitio libre.</p><p id="pubViendo" class="lv-viendo" role="status" aria-live="polite"></p><div id="pubData"><p class="muted">Cargando el directo…</p></div>',
    );
    box.addEventListener("click", (e) => {
      let b = e.target.closest("[data-pubsound]");
      if (!b) return;
      let v = box.querySelector("#pubVid video");
      v.muted = false;
      v.play().catch(() => {});
      b.remove();
    });
    pubLoad();
    setInterval(() => {
      if (document.visibilityState === "visible") pubLoad();
    }, 10000);
    setInterval(async () => {
      let ses = pubVid.sesion;
      if (!ses) return;
      try {
        let d = await vidFn({ accion: "sigo", codigo: PUB, sesion: ses });
        if (d.fuera && pubVid.sesion === ses) {
          if (pubVid.pc) pubVid.pc.close();
          pubVid.pc = null;
          pubVid.sesion = null;
          pubVid.desde = null;
          $("pubVid").classList.add("hidden");
          luzQuita("pub");
          pubLleno(true);
        }
      } catch (e) {}
    }, 30000);
    window.addEventListener("pagehide", () => {
      if (!pubVid.sesion) return;
      try {
        fetch(c.supabaseUrl + "/functions/v1/video-directo", {
          method: "POST",
          keepalive: true,
          headers: { "Content-Type": "application/json", apikey: c.supabaseAnonKey },
          body: JSON.stringify({ accion: "salgo", codigo: PUB, sesion: pubVid.sesion }),
        });
      } catch (e) {}
    });
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") pubLoad();
    });
  }
  if (PUB) startPub();

  /* Página del enlace del equipo para los jugadores (?equipo=<código>, sin cuenta) */
  let eqD = null,
    eqYo = "",
    eqErr = false,
    eqUlt = "";
  const eqYoKey = () => "mf_eq_yo:" + EQ;
  /* Esfuerzo que ha anotado este jugador en este móvil (el servidor solo dice si ya lo anotó) */
  function eqEsfLee() {
    try {
      return JSON.parse(localStorage.getItem("mf_eq_esf:" + EQ) || "{}") || {};
    } catch (e) {
      return {};
    }
  }
  function eqEsfHtml(d, yo) {
    if (!yo || d.pideEsf === false || !Array.isArray(d.esf)) return "";
    let hoy = ymd(new Date()),
      desde = diasAntes(ESF_DIAS),
      L = d.esf.filter((x) => x && x.f >= desde && x.f <= hoy && (!Array.isArray(x.j) || x.j.includes(yo.id)));
    if (!L.length) return "";
    let mem = eqEsfLee(),
      hechos = (eqD && eqD.esfuerzos) || [];
    return `<section class="eq-sec eq-esf"><h3 class="ci-h3">💪 ¿Cuánto te ha costado?</h3><p class="muted">Del <b>1</b> (muy fácil) al <b>10</b> (lo máximo). Contesta un rato después de terminar, con sinceridad. Solo lo ven tu entrenador y el preparador físico.</p>${L.map((x) => {
      let v = cgRpe(mem[yo.id + "|" + x.t + "|" + x.ref]),
        ya = hechos.some((r) => r.tipo === x.t && r.ref === x.ref && r.j === yo.id);
      return `<div class="eq-card"><b class="eq-tit">${esc(x.n)}</b><p>📅 ${esc(trDayLabel(x.f).replace(/^./, (c) => c.toUpperCase()))}${x.h ? " · " + esc(x.h) : ""}</p><div class="cg-esc" role="group" aria-label="Tu esfuerzo en ${esc(x.n)}">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
        .map((n) => `<button type="button" class="cg-n${v === n ? " on" : ""}" style="--c:${cgCol(n)}" data-eqesf="${n}" data-t="${x.t}" data-ref="${esc(x.ref)}" aria-pressed="${v === n}" aria-label="${n}, ${CG_ESF[n]}">${n}</button>`)
        .join("")}</div><p class="muted eq-cuenta">${v ? `Has anotado <b style="color:${cgCol(v)}">${v} · ${CG_ESF[v]}</b>. Si te equivocas, toca otro número.` : ya ? "✓ Ya lo has anotado. Si quieres cambiarlo, toca otro número." : "Toca un número."}</p></div>`;
    }).join("")}</section>`;
  }
  async function eqLoad() {
    let r;
    try {
      r = await db.rpc("ver_espacio", { codigo: EQ });
    } catch (e) {
      r = { error: e };
    }
    eqErr = !!r.error;
    if (!r.error) {
      let s = JSON.stringify(r.data || null);
      if (s === eqUlt && $("eqData").querySelector(".kicker")) return;
      eqUlt = s;
      eqD = r.data || null;
    }
    eqPinta();
  }
  function eqMios(tipo, ref) {
    return ((eqD && eqD.respuestas) || []).filter((r) => r.tipo === tipo && r.ref === ref);
  }
  function eqBotones(tipo, ref) {
    if (!eqYo || eqYo === "-") return "";
    let L = eqMios(tipo, ref),
      mia = L.find((r) => r.j === eqYo),
      si = L.filter((r) => r.estado === "voy").length,
      no = L.length - si;
    return `<div class="eq-resp"><button type="button" class="${mia && mia.estado === "voy" ? "primary" : "secondary"} small" data-eqr="voy" data-t="${tipo}" data-ref="${esc(ref)}" aria-pressed="${!!(mia && mia.estado === "voy")}">${ic("check", 18)}Voy</button><button type="button" class="${mia && mia.estado === "no" ? "danger" : "secondary"} small" data-eqr="no" data-t="${tipo}" data-ref="${esc(ref)}" aria-pressed="${!!(mia && mia.estado === "no")}">${ic("x", 18)}No puedo ir</button></div><p class="muted eq-cuenta">${mia ? (mia.estado === "voy" ? "Has dicho que <b>vas</b>." : "Has avisado de que <b>no puedes ir</b>.") + " " : ""}✓ ${si} ${si === 1 ? "va" : "van"} · ✗ ${no} no ${no === 1 ? "puede" : "pueden"}</p>`;
  }
  function eqPinta() {
    let box = $("eqData");
    if (!box) return;
    if (!eqD) {
      box.innerHTML = eqErr
        ? '<h2 class="h2s">Mi equipo</h2><p class="muted">No se ha podido cargar. Revisa tu conexión; lo volvemos a intentar solos.</p>'
        : '<h2 class="h2s">Enlace no disponible</h2><p class="muted">Este enlace no existe o el entrenador lo ha desactivado.</p>';
      return;
    }
    let d = eqD.datos || {},
      J = Array.isArray(d.jugadores) ? d.jugadores : [],
      yo = J.find((p) => p.id === eqYo);
    if (eqYo && eqYo !== "-" && !yo) eqYo = "";
    let nom = (id) => (J.find((p) => p.id === id) || {}).n || "",
      h = `<div class="kicker">${esc(MN(d.modalidad))}</div><h2>${esc(d.equipo || "Mi equipo")}</h2>`;
    if (!eqYo) {
      box.innerHTML =
        h +
        `<h3 class="ci-h3">¿Quién eres?</h3><p class="muted">Elige tu nombre una vez y podrás avisar si vas o no a los entrenos y partidos.</p><div class="eq-quien">${J.map((p) => `<button type="button" class="secondary" data-eqyo="${esc(p.id)}">${p.d ? `<i class="bdn">${esc(p.d)}</i>` : ""}${esc(p.n)}</button>`).join("")}</div><div class="stack"><button type="button" class="secondary small" data-eqyo="-">Solo quiero mirar</button></div>`;
      return;
    }
    h += `<p class="muted eq-hola">${yo ? `Hola, <b>${esc(yo.n)}</b>.` : "Estás mirando sin elegir jugador."} <button type="button" class="linkbtn" data-eqyo="">${yo ? "No soy yo" : "Elegir mi nombre"}</button></p>`;
    h += eqEsfHtml(d, yo);
    let p = d.partido;
    h += `<section class="eq-sec"><h3 class="ci-h3">⚽ Próximo partido</h3>`;
    if (p) {
      let conv = Array.isArray(p.conv) ? p.conv : [],
        estoy = yo && conv.includes(yo.id);
      h += `<div class="eq-card"><b class="eq-tit">${p.rival ? "vs " + esc(p.rival) : "Partido"}</b><p>📅 ${esc(trDayLabel(p.fecha).replace(/^./, (x) => x.toUpperCase()))}</p>${p.hora || p.cita ? `<p>⏰ ${[p.hora ? "Partido: " + esc(p.hora) : "", p.cita ? "Citación: <b>" + esc(p.cita) + "</b>" : ""].filter(Boolean).join(" · ")}</p>` : ""}${p.lugar || ubGeo(p.geo) ? ubVer(p.lugar, p.geo) : ""}${p.nota ? `<p>📝 ${esc(p.nota)}</p>` : ""}${yo ? `<p class="eq-conv ${estoy ? "si" : "no"}">${estoy ? "✅ Estás convocado" : "No estás en la convocatoria"}</p>` : ""}<details class="eq-det"><summary>Convocados (${conv.length})</summary><ol>${conv.map((id) => `<li${yo && id === yo.id ? ' class="yo"' : ""}>${esc(nom(id))}</li>`).join("")}</ol></details>${!yo || estoy ? eqBotones("partido", p.ref) : ""}</div>`;
    } else h += '<p class="muted">Todavía no hay convocatoria.</p>';
    h += `</section><section class="eq-sec"><h3 class="ci-h3">🏃 Próximos entrenos</h3>`;
    let T = Array.isArray(d.entrenos) ? d.entrenos : [];
    h += T.length
      ? T.map(
          (t) =>
            `<div class="eq-card"><b class="eq-tit">${esc(trDayLabel(t.fecha).replace(/^./, (x) => x.toUpperCase()))}${t.hora ? " · " + esc(t.hora) : ""}</b>${t.lugar ? ubVer(t.lugar.n, t.lugar) : ""}${t.nota ? `<p>🎯 <b>Vamos a trabajar:</b> ${esc(t.nota)}</p>` : ""}${
              (t.ej || []).length
                ? `<ol class="eq-ej">${t.ej.map((s) => `<li><b>${esc(s.n)}</b> <small>(${trMin(s.t)})</small>${s.d ? `<br><span class="muted">${esc(s.d)}</span>` : ""}</li>`).join("")}</ol>`
                : ""
            }${t.circ ? `<p>💪 <b>Circuito: ${esc(t.circ.n)}</b> (${t.circ.s} ${t.circ.s === 1 ? "serie" : "series"})</p><ol class="eq-ej">${(t.circ.est || []).map((x) => `<li>${esc(x)}</li>`).join("")}</ol>` : ""}${eqBotones("entreno", t.id)}</div>`,
        ).join("")
      : '<p class="muted">No hay entrenos programados en los próximos días.</p>';
    h += `</section><section class="eq-sec"><h3 class="ci-h3">🎬 Jugadas</h3>`;
    let V = (Array.isArray(d.videos) ? d.videos : []).filter(vidVivo);
    h += V.length
      ? `<div class="eq-vids">${V.map((v) => `<div class="eq-vid"><b>${esc(v.n)}</b><small class="muted"> · hasta el ${esc(fmtDate(vidCad(v)))}</small><video src="${esc(v.url)}" controls playsinline preload="metadata"></video></div>`).join("")}</div>`
      : '<p class="muted">El entrenador todavía no ha subido jugadas.</p>';
    h += `</section><p class="muted lv-upd">Actualizado: ${esc(new Date(eqD.actualizado || Date.now()).toLocaleString("es-ES", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }))}</p>`;
    box.innerHTML = h;
  }
  function startEq() {
    $("login").classList.add("hidden");
    $("app").classList.add("hidden");
    let box = document.createElement("main");
    box.id = "pub";
    box.className = "pub eq";
    document.body.appendChild(box);
    document.title = "Mi equipo · Mi Fútbol JV32";
    try {
      eqYo = localStorage.getItem(eqYoKey()) || "";
    } catch (e) {}
    box.innerHTML = `<div class="pub-in"><div class="brand"><span class="mark" role="img" aria-label="Logo JV32"></span><span class="word">Mi Fútbol <i>JV32</i></span></div><section class="panel"><div id="eqData"><p class="muted">Cargando…</p></div></section><p class="legal-links"><a href="${esc(location.pathname)}">¿Eres entrenador? Lleva tu equipo con Mi Fútbol JV32</a></p></div>`;
    box.addEventListener("click", async (e) => {
      let y = e.target.closest("[data-eqyo]");
      if (y) {
        eqYo = y.dataset.eqyo;
        try {
          localStorage.setItem(eqYoKey(), eqYo);
        } catch (x) {}
        eqPinta();
        return window.scrollTo(0, 0);
      }
      let f = e.target.closest("[data-eqesf]");
      if (f && eqYo && eqYo !== "-") {
        let v = +f.dataset.eqesf,
          k = eqYo + "|" + f.dataset.t + "|" + f.dataset.ref;
        f.disabled = true;
        let r;
        try {
          r = await db.rpc("anotar_esfuerzo", { codigo: EQ, p_tipo: f.dataset.t, p_ref: f.dataset.ref, p_jugador: eqYo, p_rpe: v });
        } catch (x) {
          r = { error: x };
        }
        f.disabled = false;
        if (r.error) return note("No se pudo enviar: " + (r.error.message || "revisa tu conexión"));
        let m = eqEsfLee();
        m[k] = v;
        try {
          localStorage.setItem("mf_eq_esf:" + EQ, JSON.stringify(m));
        } catch (x) {}
        eqPinta();
        note("¡Gracias! Tu entrenador ya tiene tu esfuerzo (" + v + ").", true);
        return eqLoad();
      }
      let b = e.target.closest("[data-eqr]");
      if (!b || !eqYo || eqYo === "-") return;
      let est = b.dataset.eqr,
        motivo = "";
      if (est === "no") {
        motivo = prompt("¿Por qué no puedes ir? (opcional: lesión, estudios, viaje…)", "");
        if (motivo === null) return;
      }
      b.disabled = true;
      let r;
      try {
        r = await db.rpc("responder_espacio", { codigo: EQ, p_tipo: b.dataset.t, p_ref: b.dataset.ref, p_jugador: eqYo, p_estado: est, p_motivo: String(motivo).trim().slice(0, 200) });
      } catch (x) {
        r = { error: x };
      }
      if (r.error) {
        b.disabled = false;
        return note("No se pudo enviar: " + (r.error.message || "revisa tu conexión"));
      }
      note(est === "voy" ? "¡Apuntado! El entrenador ya sabe que vas." : "Avisado. El entrenador ya sabe que no puedes ir.", true);
      eqLoad();
    });
    eqLoad();
    /* Se pone al día al volver a la página y cada minuto (si no hay un vídeo en marcha) */
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") eqLoad();
    });
    setInterval(() => {
      let v = [...box.querySelectorAll("video")].some((x) => !x.paused);
      if (document.visibilityState === "visible" && !v) eqLoad();
    }, 60000);
  }
  if (EQ) startEq();

  /* Página del preparador físico (?carga=<código>): carga de cada jugador, solo para mirar */
  let pfD = null,
    pfErr = false,
    pfUlt = "";
  async function pfLoad() {
    let r;
    try {
      r = await db.rpc("ver_carga", { codigo: PF });
    } catch (e) {
      r = { error: e };
    }
    pfErr = !!r.error;
    if (!r.error) {
      let s = JSON.stringify(r.data || null);
      if (s === pfUlt && $("pfData").querySelector(".kicker")) return;
      pfUlt = s;
      pfD = r.data || null;
    }
    pfPinta();
  }
  function pfPinta() {
    let box = $("pfData");
    if (!box) return;
    if (!pfD || !pfD.cg) {
      box.innerHTML = pfErr
        ? '<h2 class="h2s">Carga física</h2><p class="muted">No se ha podido cargar. Revisa tu conexión; lo volvemos a intentar solos.</p>'
        : '<h2 class="h2s">Enlace no disponible</h2><p class="muted">Este enlace no existe o el entrenador lo ha quitado.</p>';
      return;
    }
    let cg = pfD.cg,
      Jg = Array.isArray(pfD.jugadores) ? pfD.jugadores : [],
      E = Array.isArray(pfD.esfuerzos) ? pfD.esfuerzos : [],
      J = (tipo, ref) => {
        let o = {};
        E.forEach((x) => x.tipo === tipo && x.ref === ref && cgRpe(x.rpe) && (o[x.j] = cgRpe(x.rpe)));
        return o;
      },
      S = cgMezcla(Array.isArray(cg.s) ? cg.s : [], J, cg.dd),
      { W, por, eq } = cgSemanas(S),
      pro = !!cg.pro,
      nom = (id) => (Jg.find((p) => p.id === id) || {}).n || "Jugador",
      cxp = cg.cx ? cxDe(cg.cx) : null,
      ccat = cg.cx ? CATS.find((z) => z[0] === cg.cx.cat) || null : null,
      ax = cxp ? cxAvisoX(cxp, ccat, W) : null,
      R = Jg.map((p) => {
        let L = por[p.id] || W.map(() => 0);
        return { p, L, a: cgAviso(L, ax) };
      }).sort((a, b) => b.L[5] - a.L[5] || String(a.p.n).localeCompare(String(b.p.n), "es")),
      avisos = pro ? R.filter((x) => x.a && x.a.k === "l") : [],
      h = `<div class="kicker">Preparador físico · ${esc(MN(pfD.modalidad))}</div><h2>${esc(pfD.equipo || "Mi equipo")}</h2><p class="muted">Carga física = <b>esfuerzo (1-10) × minutos</b>. Semana del ${cgSem(W[5])} · equipo: <b>${eq[5]}</b></p>${cxp ? `<p class="cx-pf">${esc(cxLinea(cxp, ccat))}</p>` : ""}${
      cg.fa && Object.keys(cg.fa).length
        ? `<p class="muted cx-pf">Esta semana por fases: ${FASES.filter((x) => cg.fa[x[0]])
            .map((x) => `${esc(x[2])} <b>${Math.round(cg.fa[x[0]])}</b> min`)
            .join(" · ")}</p>`
        : ""
    }`;
    if (pro)
      h += `<div class="cg-eq"><small>Carga del equipo, últimas 6 semanas</small>${cgBarras(eq, W, 64)}<div class="cg-ejes">${W.map((w, i) => `<span>${i === 5 ? "esta" : cgSem(w)}</span>`).join("")}</div></div>${avisos.length ? `<div class="cg-alerta" role="status">⚠ ${avisos.map((x) => esc(x.p.n)).join(", ")}: esta semana ${avisos.length === 1 ? "lleva" : "llevan"} mucha más carga que su media de las 4 anteriores.</div>` : ""}`;
    h += `<section class="eq-sec"><h3 class="ci-h3">Carga de cada jugador</h3>${R.map(
      (o) =>
        `<div class="row cg-row"><span class="pf-av">${esc(o.p.d || String(o.p.n || "?").slice(0, 1))}</span><div class="info"><strong>${esc(o.p.n)}</strong>${pro && o.a ? `<small class="cg-a ${o.a.k}">${o.a.t}</small>` : `<small>esta semana</small>`}</div>${pro ? cgBarras(o.L, W, 34) : ""}<div class="big"><b>${o.L[5]}</b><small>carga</small></div></div>`,
    ).join("")}</section>`;
    let ses = S.slice().sort((a, b) => b.f.localeCompare(a.f)).slice(0, 12);
    h += `<section class="eq-sec"><h3 class="ci-h3">Esfuerzo de cada sesión</h3>${
      ses.length
        ? ses
            .map((x) => {
              let ids = Object.keys(x.por),
                media = ids.reduce((a, id) => a + x.por[id].rpe, 0) / ids.length;
              return `<div class="esp-av-it"><b>${x.tipo === "e" ? "Entreno" : esc(x.nombre)} · ${esc(fmtDate(x.f))}</b><small><b style="color:${cgCol(Math.round(media))}">${media.toFixed(1).replace(".", ",")}</b> esfuerzo medio · ${ids.length} ${ids.length === 1 ? "jugador" : "jugadores"}</small><span class="esp-esf-l">${ids
                .sort((a, b) => x.por[b].rpe - x.por[a].rpe)
                .map((id) => `<i style="--c:${cgCol(x.por[id].rpe)}">${esc(nom(id))} ${x.por[id].rpe}</i>`)
                .join("")}</span></div>`;
            })
            .join("")
        : '<p class="muted">Todavía no hay esfuerzo anotado. Los jugadores lo anotan desde el enlace del equipo al terminar cada entreno o partido.</p>'
    }</section>`;
    if (!pro) h += `<p class="muted lim-q">El entrenador tiene el plan gratuito: aquí sale la <b>semana actual</b>. Con el plan Pro, las últimas 6 semanas con el gráfico de cada jugador y los avisos de sobrecarga.</p>`;
    h += `<p class="muted lv-upd">Es una ayuda, no un diagnóstico médico · Actualizado: ${esc(new Date(pfD.actualizado || Date.now()).toLocaleString("es-ES", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }))}</p>`;
    box.innerHTML = h;
  }
  function startPf() {
    $("login").classList.add("hidden");
    $("app").classList.add("hidden");
    let box = document.createElement("main");
    box.id = "pub";
    box.className = "pub eq pf";
    document.body.appendChild(box);
    document.title = "Carga física · Mi Fútbol JV32";
    box.innerHTML = `<div class="pub-in"><div class="brand"><span class="mark" role="img" aria-label="Logo JV32"></span><span class="word">Mi Fútbol <i>JV32</i></span></div><section class="panel cg-panel"><div id="pfData"><p class="muted">Cargando…</p></div></section><p class="legal-links"><a href="${esc(location.pathname)}">¿Eres entrenador? Lleva tu equipo con Mi Fútbol JV32</a></p></div>`;
    pfLoad();
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") pfLoad();
    });
    setInterval(() => document.visibilityState === "visible" && pfLoad(), 60000);
  }
  if (PF) startPf();

  /* Página del anotador (?anotar=<código>, sin cuenta): apunta goles, faltas, cambios y tarjetas
     en el directo del entrenador. El minuto lo pone el servidor con el reloj del entrenador. */
  let anRow = null,
    anPick = null,
    anDs = false,
    anSide = "n",
    anBusy = false,
    anErr = "";
  let anCamOp = "";
  const anMsg = (t) =>
    anCamOp === "stop" && /DATOS/.test(t)
      ? "Falta un paso en el servidor para parar la grabación desde aquí. Avisa al entrenador. Mientras, párala en el móvil que graba."
      : /^(abrir|emit1|emit0)$/.test(anCamOp) && /DATOS/.test(t)
      ? "Falta un paso en el servidor para abrir la cámara o emitir desde aquí. Avisa al entrenador."
      : /anotar_camara/i.test(t)
      ? "Falta un paso en el servidor para llevar la grabación desde aquí. Avisa al entrenador."
      : /SIN_CAMARA/.test(t)
      ? "La cámara no está abierta en el móvil que graba. Que la abran en el Directo («Cámara») y vuelve a probar."
      : /anotar_reloj/i.test(t)
      ? "Falta un paso en el servidor para llevar el reloj desde aquí. Avisa al entrenador."
      : /NO_EXISTE/.test(t)
      ? "Este enlace de anotador ya no funciona: el entrenador lo ha quitado."
      : /PRO_TIROS/.test(t)
      ? "Los tiros no están activados en este partido. Avisa al entrenador."
      : /DEMASIADOS|violates check/i.test(t)
        ? "Ya hay demasiadas jugadas apuntadas en este partido."
        : /JUGADOR/.test(t)
          ? "Ese jugador ya no está en la convocatoria. Elige otro."
          : /DATOS/.test(t)
            ? "Pon el dorsal o el nombre del jugador."
            : /anotar|ver_anotador|does not exist|schema cache/i.test(t)
              ? "El anotador aún no está activado. Avisa al entrenador."
              : "No se ha podido apuntar. Revisa tu conexión e inténtalo otra vez.";
  const anJug = () => (anRow && Array.isArray(anRow.jugadores) ? anRow.jugadores : []);
  const anJn = (id) => {
    let j = anJug().find((z) => z.id === id);
    return j ? (j.d ? j.d + " · " : "") + j.n : "Jugador";
  };
  /* Quién está en el campo (titulares + cambios) y quién ha sido expulsado, como en el Directo */
  function anCampo() {
    let on = new Set(anJug().filter((j) => j.s).map((j) => j.id)),
      fuera = new Set(),
      am = {};
    (Array.isArray(anRow.eventos) ? anRow.eventos : []).forEach((e) => {
      if (e.r) return;
      if (e.t === "s") {
        on.delete(e.pid);
        if (e.pin && !fuera.has(e.pin)) on.add(e.pin);
      }
      if (e.t === "a") am[e.pid] = (am[e.pid] || 0) + 1;
      if (e.t === "r" || (e.t === "a" && am[e.pid] === 2)) {
        on.delete(e.pid);
        fuera.add(e.pid);
      }
    });
    return { on, fuera };
  }
  const AN_R = {
    start: "Partido empezado.",
    pause: "Reloj parado.",
    resume: "Reloj en marcha.",
    half: "Descanso. Cuando empiece la 2ª parte, pulsa «Empezar 2ª parte».",
    start2: "2ª parte empezada.",
    end: "Partido terminado.",
  };
  /* v11.53: grabación desde el anotador */
  const AN_C = {
    rec: "Orden enviada: el móvil que graba empieza en unos segundos.",
    pause: "Orden enviada: la grabación se pausa en unos segundos.",
    resume: "Orden enviada: la grabación sigue en unos segundos.",
    stop: "Orden enviada: la grabación se para en unos segundos. Después hay que guardar el vídeo en el móvil que graba.",
    sig1: "Orden enviada: el móvil que graba empieza a seguir la jugada en unos segundos.",
    sig0: "Orden enviada: el móvil que graba vuelve a todo el campo en unos segundos.",
    abrir: "Orden enviada: la cámara se abre en el móvil del trípode en unos segundos.",
    emit1: "Orden enviada: el directo para la familia empieza en unos segundos (si el entrenador tiene Pro).",
    emit0: "Orden enviada: el directo para la familia se corta en unos segundos.",
    enca: "Orden enviada: el encuadre pasa a «Abierto» en unos segundos.",
    encm: "Orden enviada: el encuadre pasa a «Medio» en unos segundos.",
    encc: "Orden enviada: el encuadre pasa a «Cerrado» en unos segundos.",
    len05: "Orden enviada: el móvil que graba pasa a la lente 0,5x en unos segundos (si la tiene).",
    len1: "Orden enviada: el móvil que graba vuelve a la lente 1x en unos segundos.",
  };
  function anCamHtml(x, d) {
    if (!("cam" in x)) return "";
    let e = x.cam || "",
      o = x.cam_ord,
      sigO = o && (o.a === "sig1" || o.a === "sig0"),
      emiO = o && (o.a === "emit1" || o.a === "emit0"),
      encO = o && /^enc[amc]$/.test(o.a),
      lenO = o && (o.a === "len05" || o.a === "len1"),
      falta =
        o &&
        Date.parse(x.ahora) - Date.parse(o.at) < 20000 &&
        (o.a === "abrir"
          ? e === "espera"
          : lenO
            ? "len" in x && x.len !== o.a.slice(3) && !!e && e !== "listo"
          : encO
            ? "enc" in x && x.enc !== o.a.slice(3) && !!e && e !== "listo"
          : emiO
            ? e === "espera" || ("emi" in x && !!x.emi !== (o.a === "emit1") && !!e)
            : sigO
              ? "sig" in x && !!x.sig !== (o.a === "sig1") && !!e && e !== "listo"
              : ({ rec: "rec", pause: "pausa", resume: "rec", stop: "listo" })[o.a] !== e && e !== "listo"),
      C = (k, t, cl = "secondary") => `<button class="${cl}" data-anc="${k}" ${d || (falta ? "disabled" : "")}>${t}</button>`,
      st =
        e === "rec"
          ? ["🔴 <b>Grabando</b> en el móvil de la cámara", C("pause", "⏸ Pausar grabación") + C("stop", "■ Parar grabación", "danger")]
          : e === "pausa"
            ? ["⏸ <b>Grabación en pausa</b>", C("resume", "▶ Reanudar grabación", "primary") + C("stop", "■ Parar grabación", "danger")]
            : e === "lista"
              ? ["🎥 Cámara abierta, <b>sin grabar</b>", C("rec", "● Empezar a grabar", "primary")]
              : e === "espera"
                ? ["📱 El móvil del trípode está <b>preparado</b>: pantalla encendida y cámara cerrada.", C("abrir", "🎥 Abrir la cámara", "primary") + C("emit1", "🎥 Abrir y emitir para la familia")]
              : e === "listo"
                ? ["🎥 En el móvil de la cámara hay un vídeo terminado <b>sin guardar</b>. El vídeo solo se puede guardar en ese móvil: que pulsen allí «Guardar en Fotos» (iPhone) o «Guardar en el móvil» y luego «Grabar otro trozo». Desde aquí no se puede guardar.", ""]
                : ["🎥 La cámara no está abierta en el móvil que graba. Cuando la abran en el Directo («Cámara»), o dejen el móvil en «📱 Dejar en el trípode», aquí podrás abrir la cámara, empezar, pausar y reanudar la grabación.", ""];
    /* v11.62: «🎯 Seguir la jugada» desde el anotador (con supabase-anotador-sigue.sql) */
    let sg =
      "sig" in x && e && e !== "listo" && e !== "espera"
        ? `<p class="muted">${x.sig ? "🎯 <b>Siguiendo la jugada</b>: la imagen se acerca sola al balón y a los jugadores." : "🎯 Seguir la jugada: <b>no</b> (se ve todo el campo)."}</p><div class="lv-ctl">${
            x.sig ? C("sig0", "Ver todo el campo") : C("sig1", "🎯 Seguir la jugada", "primary")
          }</div>${
            /* v11.69: el encuadre también desde el anotador (con supabase-anotador-encuadre.sql) */
            x.sig && "enc" in x
              ? `<p class="muted">🔍 Encuadre: <b>${{ a: "Abierto", m: "Medio", c: "Cerrado" }[x.enc] || "Abierto"}</b> (Abierto: se ve más campo · Cerrado: acerca más).</p><div class="lv-ctl">${["a", "m", "c"]
                  .map((k) => C("enc" + k, { a: "Abierto", m: "Medio", c: "Cerrado" }[k], (x.enc || "a") === k ? "primary" : "secondary"))
                  .join("")}</div>`
              : ""
          }`
        : "";
    /* v11.71: la lente del móvil que graba, desde el anotador (con supabase-anotador-lente.sql) */
    let ln =
      "len" in x && x.len !== "f" && e && e !== "listo" && e !== "espera"
        ? `<p class="muted">📐 Lente: <b>${x.len === "05" ? "0,5x" : "1x"}</b> (0,5x: se ve más campo, con el móvil fijo entran las dos porterías).</p><div class="lv-ctl">${C("len1", "1x", x.len === "05" ? "secondary" : "primary")}${C("len05", "0,5x (más campo)", x.len === "05" ? "primary" : "secondary")}</div>`
        : "";
    /* v11.66: emitir para la familia desde el anotador (con supabase-anotador-tripode.sql) */
    let em =
      "emi" in x && e && e !== "espera"
        ? `<p class="muted">${x.emi ? "📡 <b>En directo para la familia</b>: quien tenga el enlace del directo ve el vídeo." : "📡 Directo para la familia: <b>no</b> (el entrenador necesita Pro)."}</p><div class="lv-ctl">${
            x.emi ? C("emit0", "Cortar el directo", "danger") : C("emit1", "📡 Emitir para la familia")
          }</div>`
        : "";
    return `<div class="an-cam"><h3 class="lv-h">Grabación</h3><p class="muted">${st[0]}</p>${st[1] ? `<div class="lv-ctl">${st[1]}</div>` : ""}${ln}${sg}${em}${
      falta ? '<p class="hint">Orden enviada. El móvil que graba la hace en unos segundos…</p>' : ""
    }</div>`;
  }
  const AN_Q = { f: "el gol", c: "el gol", s: "el cambio", a: "la tarjeta", r: "la tarjeta", fa: "la falta", tp: "el tiro", tf: "el tiro", tr: "el tiro" };
  const AN_TT = { tp: "🎯 Tiro a puerta", tf: "Tiro fuera" };
  function anPickHtml() {
    let k = anPick;
    if (!k) return "";
    let x = anRow,
      jug = anJug(),
      c = anCampo(),
      L = (ids, attr) =>
        ids.map((id) => `<button data-${attr}="${esc(id)}">${esc(anJn(id))}</button>`).join(""),
      no = '<button class="danger" data-an="no">Cancelar</button>',
      side =
        k === "sub" || k === "a" || k === "r"
          ? `<div class="lv-side" role="group" aria-label="¿De qué equipo?"><button class="${anSide === "r" ? "" : "on"}" data-ans="n">${esc(x.equipo)}</button><button class="${anSide === "r" ? "on" : ""}" data-ans="r">${esc(x.rival || "Rival")}</button></div>`
          : "",
      num = (id, l) => `<label>${l}<input id="${id}" type="number" min="0" max="99" inputmode="numeric" placeholder="Nº"></label>`,
      tj = (t) => `<i class="tj ${t}"></i>Tarjeta ${t === "r" ? "roja" : "amarilla"}`;
    if (k === "tp" || k === "tf") {
      /* Primero los que están en el campo; los expulsados no salen */
      let ids = jug.map((j) => j.id).filter((id) => !c.fuera.has(id)),
        en = ids.filter((id) => c.on.has(id)),
        resto = ids.filter((id) => !c.on.has(id));
      return `<div class="lv-pick"><h3>${AN_TT[k]} · ¿Quién ha tirado?</h3><div class="slotmenu">${L(en, "anx")}${resto.length && en.length ? '<p class="lv-bn">Banquillo</p>' : ""}${L(resto, "anx")}${no}</div></div>`;
    }
    if (k === "f")
      return `<div class="lv-pick"><h3>¿Quién ha marcado?</h3><div class="slotmenu">${L(jug.map((j) => j.id), "anp")}<button data-anp="">Sin asignar</button>${no}</div></div>`;
    if (side && (anSide === "r" || !jug.length))
      return `<div class="lv-pick"><h3>${k === "sub" ? (anDs || x.estado === "DES" ? "Cambio del descanso del rival" : "Cambio del rival") : tj(k) + " al rival"}</h3>${jug.length ? side : ""}<div class="formgrid lv-rf">${
        k === "sub" ? num("anRs", "Dorsal que sale") + num("anRe", "Dorsal que entra") : num("anRd", "Dorsal") + '<label>Nombre (opcional)<input id="anRn" maxlength="30" autocomplete="off"></label>'
      }</div><div class="lv-ctl"><button class="primary" data-an="rok">Apuntar</button>${no}</div></div>`;
    let t,
      list,
      dsT = anDs || x.estado === "DES" ? "Cambio del descanso" : "Cambio";
    if (k === "sub") {
      t = dsT + " · ¿Quién sale?";
      list = L(jug.map((j) => j.id).filter((id) => c.on.has(id)), "anx") || '<span class="muted">No hay nadie en el campo.</span>';
    } else if (k.out) {
      t = `${dsT} · ¿Quién entra por ${esc(anJn(k.out))}?`;
      list = L(jug.map((j) => j.id).filter((id) => !c.on.has(id) && !c.fuera.has(id)), "anx") || '<span class="muted">No quedan suplentes convocados.</span>';
    } else {
      t = tj(k) + " · ¿A quién?";
      list = L(jug.map((j) => j.id).filter((id) => !c.fuera.has(id)), "anx");
    }
    return `<div class="lv-pick"><h3>${t}</h3>${side}<div class="slotmenu">${list}${no}</div></div>`;
  }
  function anView() {
    let box = $("anData");
    if (!box) return;
    if (!anRow) {
      box.innerHTML = anErr
        ? `<h2 class="h2s">Anotador</h2><p class="muted">${esc(anErr)}</p>`
        : '<h2 class="h2s">Anotador no disponible</h2><p class="muted">Este enlace no existe o el entrenador lo ha quitado.</p>';
      return;
    }
    pubRow = anRow;
    let x = anRow,
      f = liveFal(x),
      h = lvParte(x),
      d = anBusy ? "disabled" : "",
      B = (k, t, cl = "secondary") => `<button class="${cl}" data-an="${k}" ${d}>${t}</button>`,
      mios = (Array.isArray(x.eventos) ? x.eventos : []).filter((e) => e.an).reverse(),
      txt = (e) =>
        e.t === "tp" || e.t === "tf"
          ? `${AN_TT[e.t]} · ${esc(anJn(e.pid))}`
          : e.t === "tr"
          ? "Tiro de " + esc(x.rival || "rival")
          : e.t === "fa"
          ? `Falta ${e.r ? "de " + esc(x.rival || "rival") : "de " + esc(x.equipo)} <small>(${e.p === 2 ? 2 : 1}ª parte)</small>`
          : e.t === "c"
            ? "⚽ " + esc(x.rival || "Rival")
            : e.t === "f"
              ? "⚽ " + esc(e.n ? lvN(e.n, e.d) : x.equipo)
              : e.t === "s"
                ? `🔄 ▲ ${esc(lvN(e.ni, e.di))} ▼ ${esc(lvN(e.n, e.d))}${e.r ? " <small>" + esc(x.rival) + "</small>" : ""}`
                : `<i class="tj ${e.t}"></i> ${esc(lvN(e.n, e.d))}${e.r ? " <small>" + esc(x.rival) + "</small>" : ""}`;
    let st = x.estado,
      run = !!x.desde,
      R = (k, t, cl = "secondary") => `<button class="${cl}" data-anr="${k}" ${d}>${t}</button>`,
      reloj =
        st === "pre"
          ? R("start", "Empezar partido", "primary")
          : st === "1T" || st === "2T"
            ? R(run ? "pause" : "resume", run ? "Pausar" : "Reanudar") + (st === "1T" ? R("half", "Descanso", "primary") : R("end", "Terminar partido", "primary"))
            : st === "DES"
              ? R("start2", "Empezar 2ª parte", "primary")
              : "";
    box.innerHTML = `<div class="kicker">Anotador · ${esc(MN(x.modalidad))}</div>${liveBoard(x, serverNow(), false)}${
      reloj ? `<div class="lv-ctl an-reloj" role="group" aria-label="Reloj del partido">${reloj}</div>` : ""
    }${
      st === "pre" ? '<p class="hint">El partido aún no ha empezado. Puedes empezarlo tú o el entrenador: el reloj es el mismo para los dos.</p>' : ""
    }${st === "FIN" ? '<p class="hint">El partido ha terminado. Si falta algo, aún puedes apuntarlo.</p>' : ""}${anCamHtml(x, d)}<div class="lv-goals an-goals">${B("f", "⚽ Gol nuestro", "primary")}${B("c", "⚽ Gol rival")}</div>${
      x.tiros && anJug().length
        ? `<div class="lv-ctl an-tir" role="group" aria-label="Tiros">${B("tp", AN_TT.tp)}${B("tf", AN_TT.tf)}${B("tr", "Tiro del rival")}</div>`
        : ""
    }<div class="lv-ctl an-fal">${B("fan", `Falta nuestra <b>${f["n" + h]}</b>`)}${B("far", `Falta del rival <b>${f["r" + h]}</b>`)}</div><div class="lv-ctl lv-more">${B("sub", x.estado === "DES" ? "🔄 Cambio del descanso" : "🔄 Cambio")}${B("a", '<i class="tj a"></i>Amarilla')}${B("r", '<i class="tj r"></i>Roja')}</div>${
      x.estado === "DES"
        ? '<p class="hint">Descanso: los cambios que apuntes ahora no gastan ventana.</p>'
        : x.estado === "2T" || x.estado === "FIN"
          ? `<div class="lv-ctl">${B("subds", "🔄 Cambio del descanso (no gasta ventana)")}</div>`
          : ""
    }${anPickHtml()}${
      mios.length
        ? `<h3 class="lv-h">Apuntado desde aquí</h3><div class="lv-ev">${mios
            .slice(0, 10)
            .map(
              (e) =>
                `<div class="lv-e ${e.t === "c" ? "c" : e.t === "s" ? "s" : e.t === "a" || e.t === "r" ? "t " + e.t : "f"}"><b>${e.ds ? "Desc." : (Number(e.m) || 0) + "'"}</b><span>${txt(e)}</span><button class="ib d" data-anq="${esc(e.id)}" aria-label="Quitar ${AN_Q[e.t] || "esto"} del minuto ${Number(e.m) || 0}" title="Quitar">${ic("x", 18)}</button></div>`,
            )
            .join("")}</div>`
        : ""
    }<h3 class="lv-h">Todo el partido</h3>${liveEvents(x, false)}<p class="muted lv-upd">Se actualiza solo · ${new Date().toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</p>`;
  }
  function anSet(r) {
    if (r.error) {
      anErr = anMsg(r.error.message || "");
      if (/NO_EXISTE/.test(r.error.message || "")) anRow = null;
      return false;
    }
    anErr = "";
    anRow = r.data || null;
    if (anRow && anRow.ahora) liveSkew = Date.parse(anRow.ahora) - Date.now();
    return true;
  }
  async function anLoad() {
    if (anBusy) return;
    let r;
    try {
      r = await db.rpc("ver_anotador", { codigo: AN });
    } catch (e) {
      r = { error: e };
    }
    if (anBusy || anPick) return;
    if (!anSet(r) && anRow) return note(anErr);
    anView();
  }
  async function anCall(fn, args, ok) {
    if (anBusy) return;
    anBusy = true;
    anPick = null;
    anDs = false;
    anView();
    let r;
    try {
      r = await db.rpc(fn, Object.assign({ codigo: AN }, args));
    } catch (e) {
      r = { error: e };
    }
    anBusy = false;
    let bien = anSet(r);
    anView();
    if (bien) note(ok(), true);
    else note(anErr);
  }
  const anUlt = () => {
    let e = (anRow && Array.isArray(anRow.eventos) ? anRow.eventos : []).filter((z) => z.an).pop();
    return " en el minuto " + (e ? Number(e.m) || 0 : 0) + ".";
  };
  const anApunta = (ev, txt) => anCall("anotar", { ev }, () => txt + anUlt());
  /* Cambio del descanso apuntado ya en la 2ª parte: lo marca el servidor (supabase-anotador-descanso.sql) */
  const anApuntaDs = (ev) =>
    anCall("anotar", { ev }, () => {
      let e = (anRow && Array.isArray(anRow.eventos) ? anRow.eventos : []).filter((z) => z.an).pop();
      return e && e.ds ? "Cambio del descanso apuntado. No gasta ventana." : "Cambio apuntado, pero con el minuto de ahora: falta un paso en el servidor para los cambios del descanso. Avisa al entrenador.";
    });
  function anRival() {
    let v = (id) => {
        let n = parseInt(($(id) || {}).value);
        return n >= 0 && n <= 99 ? String(n) : "";
      },
      k = anPick,
      ev = { t: k === "sub" ? "s" : k, r: 1 };
    if (k === "sub" && anDs) ev.ds = 1;
    if (k === "sub") {
      ev.d = v("anRs");
      ev.di = v("anRe");
      if (!ev.d && !ev.di) return note("Pon el dorsal del que sale o del que entra.");
    } else {
      ev.d = v("anRd");
      ev.n = (($("anRn") || {}).value || "").trim().slice(0, 30);
      if (!ev.d && !ev.n) return note("Pon el dorsal o el nombre del jugador.");
    }
    if (ev.ds) return anApuntaDs(ev);
    anApunta(ev, k === "sub" ? "Cambio del rival apuntado" : "Tarjeta al rival apuntada");
  }
  function startAn() {
    $("login").classList.add("hidden");
    $("app").classList.add("hidden");
    let box = document.createElement("main");
    box.id = "pub";
    box.className = "pub an";
    document.body.appendChild(box);
    document.title = "Anotador · Mi Fútbol JV32";
    box.innerHTML = pubShell('<div id="anData"><p class="muted">Cargando…</p></div>');
    box.addEventListener("click", (e) => {
      let b = e.target.closest("[data-an]"),
        p = e.target.closest("[data-anp]"),
        q = e.target.closest("[data-anq]"),
        xx = e.target.closest("[data-anx]"),
        sd = e.target.closest("[data-ans]"),
        rl = e.target.closest("[data-anr]"),
        cm = e.target.closest("[data-anc]");
      if (anBusy) return;
      if (cm) {
        if (cm.dataset.anc === "emit0" && !confirm("¿Cortar el directo para la familia? La grabación sigue.")) return;
        if (cm.dataset.anc === "stop" && !confirm("¿Parar la grabación? Después hay que guardar el vídeo en el móvil que graba (desde aquí no se puede).")) return;
        anCamOp = cm.dataset.anc;
        return anCall("anotar_camara", { accion: cm.dataset.anc }, () => AN_C[cm.dataset.anc]);
      }
      anCamOp = "";
      if (rl) {
        let a = rl.dataset.anr;
        if (a === "half" && !confirm("¿Pasar al descanso? El reloj se para.")) return;
        if (a === "end" && !confirm("¿Terminar el partido?")) return;
        return anCall("anotar_reloj", { accion: a }, () => AN_R[a]);
      }
      if (p) return anApunta({ t: "f", pid: p.dataset.anp }, "Gol apuntado");
      if (sd) {
        anSide = sd.dataset.ans;
        return anView();
      }
      if (xx && anPick) {
        let k = anPick,
          id = xx.dataset.anx;
        if (k === "sub") {
          anPick = { out: id };
          return anView();
        }
        if (k.out) return anDs ? anApuntaDs({ t: "s", pid: k.out, pin: id, ds: 1 }) : anApunta({ t: "s", pid: k.out, pin: id }, "Cambio apuntado");
        if (k === "tp" || k === "tf") return anApunta({ t: k, pid: id }, (k === "tp" ? "Tiro a puerta" : "Tiro fuera") + " de " + anJn(id) + " apuntado");
        return anApunta({ t: k, pid: id }, k === "r" ? "Roja apuntada" : "Amarilla apuntada");
      }
      if (q) {
        let ev = ((anRow && anRow.eventos) || []).find((z) => z.id === q.dataset.anq);
        if (!ev || !confirm(`¿Quitar ${AN_Q[ev.t] || "esto"} del minuto ${Number(ev.m) || 0}?`)) return;
        return anCall("anotar_quitar", { evento: ev.id }, () => "Quitado.");
      }
      if (!b) return;
      let k = b.dataset.an;
      if (k === "no") {
        anPick = null;
        anDs = false;
      }
      if (k === "subds") {
        anPick = "sub";
        anDs = true;
        anSide = anJug().length ? "n" : "r";
      }
      if (k === "rok") return anRival();
      if (k === "c") return anApunta({ t: "c" }, "Gol del rival apuntado");
      if (k === "tr") return anApunta({ t: "tr" }, "Tiro del rival apuntado");
      if (k === "tp" || k === "tf") anPick = k;
      if (k === "fan") return anApunta({ t: "fa" }, "Falta nuestra apuntada");
      if (k === "far") return anApunta({ t: "fa", r: 1 }, "Falta del rival apuntada");
      if (k === "f") {
        if (anJug().length) anPick = "f";
        else return anApunta({ t: "f" }, "Gol apuntado");
      }
      if (k === "sub" || k === "a" || k === "r") {
        anPick = k;
        anDs = false;
        anSide = anJug().length ? "n" : "r";
      }
      anView();
      let pk = document.querySelector("#anData .lv-pick");
      if (pk && pk.scrollIntoView) pk.scrollIntoView({ block: "nearest" });
    });
    anLoad();
    setInterval(() => document.visibilityState === "visible" && anLoad(), 5000);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") anLoad();
    });
  }
  if (AN) startAn();


  /* Pizarra: trazos (lápiz/flecha) + fichas que se arrastran (jugadores, rivales,
     balón y material) + jugada por pasos. Cada ficha guarda su posición en cada
     paso (p[i]); al reproducir se mueven de un paso al siguiente. Todo en coordenadas
     0..1 del campo y guardado solo en el dispositivo. */
  const BK = {
    own: "Jugador",
    riv: "Rival",
    ball: "Balón",
    cone: "Cono",
    hurdle: "Valla",
    pole: "Pica",
    goal: "Portería",
  };
  const BKI = {
    own: '<circle cx="12" cy="12" r="8" fill="#2be36a" stroke="#fff" stroke-width="2"/>',
    riv: '<circle cx="12" cy="12" r="8" fill="#ff4d5e" stroke="#fff" stroke-width="2"/>',
    ball: '<circle cx="12" cy="12" r="6" fill="#fff" stroke="#111" stroke-width="1.5"/><circle cx="12" cy="12" r="2" fill="#111"/>',
    cone: '<path d="M12 4 19 19H5z" fill="#ff8a1f" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/>',
    hurdle: '<rect x="3" y="10" width="18" height="5" rx="1.5" fill="#ffd60a" stroke="#fff" stroke-width="1.2"/><path d="M8 10v5M12 10v5M16 10v5" stroke="#3a2f00" stroke-width="1.4"/>',
    pole: '<path d="M12 3v18" stroke="#ffd60a" stroke-width="4" stroke-linecap="round"/><path d="M12 7v3M12 14v3" stroke="#ff4d5e" stroke-width="4"/>',
    goal: '<path d="M4 7v10h16V7" fill="none" stroke="#fff" stroke-width="2.4" stroke-linejoin="round"/><path d="M4 11h16M4 14h16M9 7v10M15 7v10" stroke="#fff" stroke-width=".8" opacity=".6"/>',
  };
  const BCOL = { own: "#2be36a", riv: "#ff4d5e", ball: "#ffffff" };
  /* Porteros: ficha de jugador o de rival con la «P» y su propio color. */
  const GK_OWN = "#ffd60a",
    GK_RIV = "#b388ff",
    BKI_GK = '<circle cx="12" cy="12" r="8" fill="#ffd60a" stroke="#fff" stroke-width="2"/><text x="12" y="16" text-anchor="middle" font-size="11" font-weight="800" font-family="Arial,sans-serif" fill="#111">P</text>';
  /* Tamaño de las fichas (para ABP con muchas fichas): 50 % a 130 %. */
  const esGK = (i) => !i.pid && (i.n === "P" || i.n === "PJ");
  const TSZ = [0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.15, 1.3];
  function tszOk(v) {
    v = Number(v);
    return TSZ.indexOf(v) >= 0 ? v : 1;
  }
  const boardState = {};
  const cleanItems = (L, n) =>
    (Array.isArray(L) ? L : [])
      .filter((i) => i && BK[i.k] && Array.isArray(i.p) && i.p.length)
      .map((i) => {
        let p = i.p.filter((q) => Array.isArray(q) && q.length === 2).slice(0, n);
        while (p.length < n) p.push((p[p.length - 1] || [0.5, 0.5]).slice());
        return {
          id: String(i.id || Math.random().toString(36).slice(2)),
          k: i.k,
          n: String(i.n || "").slice(0, 3),
          pid: i.pid || "",
          r: Number(i.r) || 0,
          c: isHex(i.c) ? i.c : "",
          p,
        };
      });
  const blankBoard = () => ({
    strokes: [],
    items: [],
    steps: 1,
    step: 0,
    hist: [],
    bg: "",
    color: "#ffd60a",
    tcol: {},
    tool: "move",
    est: "",
    f: "",
    ts: 1,
  });
  try {
    let r = JSON.parse(localStorage.getItem("mf_pizarra_v1") || "{}");
    Object.keys(MODES).forEach((k) => {
      let x = r[k] || {},
        n = Math.min(PASOS_MAX, Math.max(1, parseInt(x.steps) || 1));
      boardState[k] = {
        ...blankBoard(),
        strokes: Array.isArray(x.strokes)
          ? x.strokes.filter((s) => s && Array.isArray(s.p))
          : [],
        items: cleanItems(x.items, n),
        steps: n,
        step: Math.min(n - 1, Math.max(0, parseInt(x.step) || 0)),
        bg: x.bg || "",
        color: x.color || "#ffd60a",
        tcol: x.tcol && typeof x.tcol === "object" ? x.tcol : {},
        tool: "move",
        est: typeof x.est === "string" ? x.est : "",
        jn: typeof x.jn === "string" ? x.jn.slice(0, 60) : "",
        f: typeof x.f === "string" ? x.f : "",
        clean: !!x.clean,
        ts: tszOk(x.ts),
      };
    });
  } catch (e) {}
  const bd = () =>
    boardState[state.mode] || (boardState[state.mode] = blankBoard());
  function saveBoard() {
    try {
      let o = {};
      Object.keys(boardState).forEach((k) => {
        let x = boardState[k];
        o[k] = {
          strokes: x.strokes,
          items: x.items,
          steps: x.steps,
          step: x.step,
          bg: x.bg,
          color: x.color,
          tcol: x.tcol,
          tool: x.tool,
          est: x.est || "",
          f: x.f || "",
          jn: x.jn || "",
          clean: !!x.clean,
          ts: tszOk(x.ts),
        };
      });
      let s = JSON.stringify(o);
      if (s.length < 900000) localStorage.setItem("mf_pizarra_v1", s);
    } catch (e) {}
  }
  const snap = (b) =>
    JSON.stringify({ s: b.strokes, i: b.items, n: b.steps, c: b.step });
  function pushHist(b) {
    b.hist.push(snap(b));
    if (b.hist.length > 60) b.hist.shift();
  }
  function restoreHist(b, h) {
    let x = JSON.parse(h);
    if (Array.isArray(x)) x = { s: x, i: b.items, n: b.steps, c: b.step };
    b.strokes = x.s || [];
    b.steps = x.n || 1;
    b.items = cleanItems(x.i, b.steps);
    b.step = Math.min(b.steps - 1, x.c || 0);
  }
  function paintStrokes(g, list, x0, y0, w, h, lw, map) {
    g.save();
    g.lineCap = "round";
    g.lineJoin = "round";
    list.forEach((s) => {
      let P = s.p.map((q) => {
        let m = map ? map(q) : q;
        return [x0 + m[0] * w, y0 + m[1] * h];
      });
      if (!P.length) return;
      g.strokeStyle = s.c;
      g.fillStyle = s.c;
      g.lineWidth = lw;
      /* Flecha discontinua: movimiento del jugador (la continua es pase o tiro). */
      g.setLineDash(s.t === "darrow" ? [lw * 2.4, lw * 1.9] : []);
      g.shadowColor = "rgba(0,0,0,.55)";
      g.shadowBlur = lw * 0.8;
      g.beginPath();
      g.moveTo(P[0][0], P[0][1]);
      if (P.length === 1) g.lineTo(P[0][0] + 0.01, P[0][1]);
      else {
        for (let i = 1; i < P.length - 1; i++) {
          let mx = (P[i][0] + P[i + 1][0]) / 2,
            my = (P[i][1] + P[i + 1][1]) / 2;
          g.quadraticCurveTo(P[i][0], P[i][1], mx, my);
        }
        g.lineTo(P[P.length - 1][0], P[P.length - 1][1]);
      }
      g.stroke();
      if ((s.t === "arrow" || s.t === "darrow") && P.length > 1) {
        let k = P.length - 1,
          e = P[k],
          j = k;
        while (j > 0 && Math.hypot(e[0] - P[j][0], e[1] - P[j][1]) < lw * 3)
          j--;
        if (j < k) arrowHead(g, P[j], e, lw);
      }
    });
    g.restore();
  }
  function arrowHead(g, from, e, lw) {
    let a = Math.atan2(e[1] - from[1], e[0] - from[0]),
      L = lw * 4.4;
    g.save();
    g.shadowBlur = 0;
    g.setLineDash([]);
    g.beginPath();
    g.moveTo(e[0] + Math.cos(a) * lw * 0.6, e[1] + Math.sin(a) * lw * 0.6);
    g.lineTo(e[0] - L * Math.cos(a - 0.5), e[1] - L * Math.sin(a - 0.5));
    g.lineTo(e[0] - L * Math.cos(a + 0.5), e[1] - L * Math.sin(a + 0.5));
    g.closePath();
    g.fill();
    g.restore();
  }
  /* Tamaño base de las fichas según el ancho del campo y la modalidad. */
  const tokU = (w, mode) => w * (mode === "11" ? 0.031 : 0.038);
  const ORD = { goal: 0, hurdle: 1, pole: 2, cone: 3, riv: 4, own: 5, ball: 6 };
  const byOrd = (L) => L.slice().sort((a, b) => ORD[a.k] - ORD[b.k]);
  /* Etiqueta de una ficha: dorsal del jugador (si lo tiene), su inicial o el número puesto. */
  function itemLabel(it) {
    if (it.k === "own" && it.pid) {
      let p = state.players.find((x) => x.id === it.pid);
      if (p) return dorsal(p) || (p.nombre[0] || "?").toUpperCase();
    }
    return it.n;
  }
  function itemName(it) {
    if (it.k !== "own" || !it.pid) return "";
    let p = state.players.find((x) => x.id === it.pid);
    return p ? p.nombre.split(" ")[0] : "";
  }
  /* Dibuja trayectorias (del paso anterior al actual) y fichas. pos(it) da la posición 0..1. */
  function paintScene(g, b, x0, y0, w, h, pos, trails, map) {
    let u = tokU(Math.min(w, h), state.mode) * tszOk(b.ts),
      ff = '"Barlow Condensed","Arial Narrow",Impact,sans-serif',
      XY = (q) => {
        let m = map ? map(q) : q;
        return [x0 + m[0] * w, y0 + m[1] * h];
      };
    g.save();
    g.lineCap = "round";
    g.lineJoin = "round";
    if (trails && b.step > 0)
      b.items.forEach((it) => {
        let a = XY(it.p[b.step - 1]),
          c = XY(it.p[b.step]),
          d = Math.hypot(c[0] - a[0], c[1] - a[1]);
        if (d < u * 0.6) return;
        let col = it.c || BCOL[it.k] || "#e8f5d8",
          lw = Math.max(2, u * 0.13),
          stop = it.k === "ball" ? u * 0.6 : it.k === "own" || it.k === "riv" ? u * 1.1 : u * 0.9,
          e = [c[0] - ((c[0] - a[0]) / d) * stop, c[1] - ((c[1] - a[1]) / d) * stop];
        g.strokeStyle = col;
        g.fillStyle = col;
        g.globalAlpha = 0.9;
        g.lineWidth = lw;
        g.setLineDash(it.k === "ball" ? [] : [u * 0.42, u * 0.32]);
        g.beginPath();
        g.moveTo(a[0], a[1]);
        g.lineTo(e[0], e[1]);
        g.stroke();
        arrowHead(g, a, e, lw);
        g.globalAlpha = 1;
      });
    g.setLineDash([]);
    byOrd(b.items).forEach((it) => {
      let [x, y] = XY(pos(it));
      g.save();
      g.translate(x, y);
      g.shadowColor = "rgba(0,0,0,.5)";
      g.shadowBlur = u * 0.35;
      g.shadowOffsetY = u * 0.08;
      if (it.k === "own" || it.k === "riv") {
        let col = it.c || BCOL[it.k];
        if (it.id === state.boardPick && g.canvas.id === "bcanvas") {
          g.save();
          g.shadowBlur = 0;
          g.beginPath();
          g.arc(0, 0, u * 1.45, 0, Math.PI * 2);
          g.setLineDash([u * 0.35, u * 0.25]);
          g.lineWidth = Math.max(2, u * 0.16);
          g.strokeStyle = "#ffffff";
          g.stroke();
          g.restore();
        }
        g.beginPath();
        g.arc(0, 0, u, 0, Math.PI * 2);
        g.fillStyle = col;
        g.fill();
        g.shadowBlur = 0;
        g.shadowOffsetY = 0;
        g.lineWidth = Math.max(1.5, u * 0.14);
        g.strokeStyle = "#ffffff";
        g.stroke();
        let t = itemLabel(it);
        g.fillStyle = inkOn(col);
        g.font = `800 ${Math.round(u * (t.length > 2 ? 0.85 : 1.15))}px ${ff}`;
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillText(t, 0, u * 0.08);
        let nmx = itemName(it);
        if (nmx) {
          g.font = `700 ${Math.round(u * 0.62)}px ${ff}`;
          nmx = clipTxt(g, nmx, u * 3.4);
          let tw = g.measureText(nmx).width + u * 0.5;
          rr(g, -tw / 2, u * 1.2, tw, u * 0.82, u * 0.3);
          g.fillStyle = "rgba(5,15,10,.86)";
          g.fill();
          g.fillStyle = "#f1f7ea";
          g.fillText(nmx, 0, u * 1.63);
        }
      } else if (it.k === "ball") {
        let r = u * 0.48;
        g.beginPath();
        g.arc(0, 0, r, 0, Math.PI * 2);
        g.fillStyle = "#ffffff";
        g.fill();
        g.shadowBlur = 0;
        g.lineWidth = Math.max(1, r * 0.18);
        g.strokeStyle = "#111";
        g.stroke();
        g.beginPath();
        g.arc(0, 0, r * 0.38, 0, Math.PI * 2);
        g.fillStyle = "#111";
        g.fill();
      } else if (it.k === "cone") {
        let s = u * 0.62;
        g.beginPath();
        g.moveTo(0, -s * 1.15);
        g.lineTo(s, s * 0.8);
        g.lineTo(-s, s * 0.8);
        g.closePath();
        g.fillStyle = "#ff8a1f";
        g.fill();
        g.shadowBlur = 0;
        g.lineWidth = Math.max(1, u * 0.1);
        g.strokeStyle = "#ffffff";
        g.stroke();
      } else if (it.k === "pole") {
        let r = u * 0.3;
        g.beginPath();
        g.arc(0, 0, r, 0, Math.PI * 2);
        g.fillStyle = "#ffd60a";
        g.fill();
        g.shadowBlur = 0;
        g.lineWidth = Math.max(1, r * 0.35);
        g.strokeStyle = "#ff4d5e";
        g.stroke();
      } else {
        g.rotate(((it.r - (map ? 90 : 0)) * Math.PI) / 180);
        if (it.k === "hurdle") {
          let L = u * 1.9,
            H = u * 0.34;
          rr(g, -L / 2, -H / 2, L, H, H * 0.35);
          g.fillStyle = "#ffd60a";
          g.fill();
          g.shadowBlur = 0;
          g.lineWidth = Math.max(1, u * 0.08);
          g.strokeStyle = "#ffffff";
          g.stroke();
          g.strokeStyle = "#3a2f00";
          g.lineWidth = Math.max(1, u * 0.09);
          g.beginPath();
          [-0.25, 0, 0.25].forEach((f) => {
            g.moveTo(L * f, -H / 2);
            g.lineTo(L * f, H / 2);
          });
          g.stroke();
        } else {
          let L = u * 2.8,
            D = u * 0.9,
            lw = Math.max(2, u * 0.2);
          g.fillStyle = "rgba(255,255,255,.16)";
          g.fillRect(-L / 2, -D, L, D);
          g.shadowBlur = 0;
          g.strokeStyle = "rgba(255,255,255,.45)";
          g.lineWidth = Math.max(1, u * 0.05);
          g.beginPath();
          for (let i = 1; i < 6; i++) {
            g.moveTo(-L / 2 + (L * i) / 6, -D);
            g.lineTo(-L / 2 + (L * i) / 6, 0);
          }
          g.moveTo(-L / 2, -D / 2);
          g.lineTo(L / 2, -D / 2);
          g.stroke();
          g.strokeStyle = "#ffffff";
          g.lineWidth = lw;
          g.beginPath();
          g.moveTo(-L / 2, 0);
          g.lineTo(-L / 2, -D);
          g.lineTo(L / 2, -D);
          g.lineTo(L / 2, 0);
          g.stroke();
        }
      }
      g.restore();
    });
    g.restore();
  }
  /* Radio para tocar una ficha, en unidades u. */
  const HIT = { own: 1.3, riv: 1.3, ball: 0.9, cone: 1, pole: 0.8, hurdle: 1.2, goal: 1.6 };
  const ease = (f) => (f < 0.5 ? 2 * f * f : 1 - Math.pow(-2 * f + 2, 2) / 2);
  const ANIM_D = 1100,
    ANIM_H = 350;
  /* v11.64: las estrategias de fútbol sala y las ABP duran unos 8-10 s (antes 3-5 s): se ve la
     colocación un momento, cada paso va más despacio y el balón sale cuando el compañero ya
     está llegando (como en un partido de verdad), no a la vez que todos. Las jugadas propias, igual. */
  const EST_T0 = 1000,
    EST_TOT = 9300;
  function animT(b) {
    if (!b.est) return { t0: 0, D: ANIM_D, H: ANIM_H, est: false };
    let n = Math.max(1, b.steps - 1),
      paso = Math.min(2450, Math.max(1500, (EST_TOT - EST_T0) / n));
    return { t0: EST_T0, D: Math.round(paso * 0.78), H: Math.round(paso * 0.22), est: true };
  }
  /* Paso que se está viendo a los t ms (para el texto de la explicación). */
  function animPaso(b, t) {
    let T = animT(b),
      u = t - T.t0;
    if (u < 0) return 0;
    let seg = Math.floor(u / (T.D + T.H));
    return Math.min(b.steps - 1, seg + (u % (T.D + T.H) > T.D * 0.5 ? 1 : 0));
  }
  /* Posición de cada ficha a los t ms de reproducir la jugada. */
  function animPos(b, t) {
    let T = animT(b);
    t = Math.max(0, t - T.t0);
    let seg = Math.floor(t / (T.D + T.H)),
      last = b.steps - 1;
    if (seg >= last) return (it) => it.p[last];
    let r = Math.min(1, (t - seg * (T.D + T.H)) / T.D),
      f = ease(r),
      fb = T.est ? ease(Math.min(1, Math.max(0, (r - 0.3) / 0.7))) : f;
    return (it) => {
      let a = it.p[seg],
        c = it.p[seg + 1],
        g = it.k === "ball" ? fb : f;
      return [a[0] + (c[0] - a[0]) * g, a[1] + (c[1] - a[1]) * g];
    };
  }
  const animTotal = (b) => {
    let T = animT(b);
    return T.t0 + (b.steps - 1) * (T.D + T.H);
  };
  /* Campo en horizontal cuando la pantalla es más ancha que alta (tablet, PC, móvil girado). */
  function boardLand() {
    return window.innerWidth > window.innerHeight;
  }
  function boardPhoneLand() {
    return boardLand() && window.innerHeight <= 560;
  }
  /* v11.56: en iPad antiguos (iOS 15 o menos, app en pantalla de inicio), al girar la pantalla
     la barra de secciones se quedaba flotando a media pantalla (Safari calcula «abajo» con el alto
     de antes de girar). Se comprueba que la barra toque el borde de abajo y, si no, se recoloca. */
  let dockT = 0;
  function dockAbajo() {
    let dk = document.querySelector(".dock");
    if (!dk || document.hidden) return;
    let cs = getComputedStyle(dk),
      r = dk.getBoundingClientRect();
    /* solo cuando va abajo, a todo lo ancho (en tablet horizontal o móvil girado va a la izquierda) */
    if (r.width < window.innerWidth * 0.6 || cs.display === "none" || cs.visibility === "hidden") {
      if (dockT) {
        dockT = 0;
        dk.style.transform = "";
      }
      return;
    }
    let ae = document.activeElement;
    /* con el teclado abierto o con zoom, el alto visible no sirve de referencia */
    if (ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)) return;
    if (window.visualViewport && window.visualViewport.scale > 1.01) return;
    let h = window.innerHeight,
      d = h - r.bottom;
    if (!r.height || Math.abs(d) < 3) return;
    /* nunca la baja de su sitio normal: solo corrige cuando ha quedado por encima del borde */
    let t = Math.max(0, dockT + d);
    if (t > h * 0.6) t = 0;
    if (t === dockT) return;
    dockT = t;
    dk.style.transform = t ? "translateY(" + Math.round(t) + "px)" : "";
  }
  function dockReflow() {
    let dk = document.querySelector(".dock");
    if (!dk) return;
    dockT = 0;
    dk.style.transform = "";
    /* fuerza a Safari a recolocar la barra fija */
    dk.style.display = "none";
    void dk.offsetHeight;
    dk.style.display = "";
    try {
      window.scrollTo(window.pageXOffset, window.pageYOffset);
    } catch (e) {}
    dockAbajo();
  }
  function dockGiro() {
    [0, 250, 700, 1500].forEach((ms) => setTimeout(ms ? dockAbajo : dockReflow, ms));
  }
  window.addEventListener("orientationchange", dockGiro);
  window.addEventListener("resize", dockGiro);
  window.addEventListener("pageshow", dockGiro);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) dockGiro();
  });
  let dockScr = 0;
  window.addEventListener(
    "scroll",
    () => {
      if (dockScr) return;
      dockScr = setTimeout(() => {
        dockScr = 0;
        dockAbajo();
      }, 150);
    },
    { passive: true },
  );
  setInterval(dockAbajo, 2000);
  let boardWasLand = false;
  window.addEventListener("resize", () => {
    if (state.tab === "pizarra" && !state.draft && boardLand() !== boardWasLand) {
      stopAnim();
      if (!boardPhoneLand()) {
        state.presentOff = false;
        if (state.autoPres) state.present = state.autoPres = false;
      }
      render();
    }
  });
  let boardAnim = null,
    boardRedraw = null;
  function stopAnim(go) {
    if (!boardAnim) return;
    cancelAnimationFrame(boardAnim.raf);
    boardAnim = null;
    if (go) render();
  }
  function playAnim() {
    let b = bd();
    if (b.steps < 2) {
      note("Añade al menos un paso más para ver la jugada en movimiento.");
      return;
    }
    let t0 = performance.now(),
      mode = state.mode;
    boardAnim = { raf: 0 };
    render();
    const tick = (now) => {
      if (!boardAnim) return;
      if (state.tab !== "pizarra" || state.mode !== mode || !$("bcanvas")) {
        boardAnim = null;
        return;
      }
      let t = Math.max(0, now - t0);
      if (boardRedraw) boardRedraw(animPos(b, t));
      if (b.est) estStepTxt(animPaso(b, t));
      if (t >= animTotal(b) + 250) {
        b.step = b.steps - 1;
        saveBoard();
        stopAnim(true);
        return;
      }
      boardAnim.raf = requestAnimationFrame(tick);
    };
    boardAnim.raf = requestAnimationFrame(tick);
  }
  function addItem(k, pid, o) {
    let b = bd(),
      n = b.items.length,
      q = [
        Math.round((0.5 + ((n % 5) - 2) * 0.12) * 1000) / 1000,
        Math.round((0.4 + (Math.floor(n / 5) % 4) * 0.08) * 1000) / 1000,
      ],
      lab = "";
    if (k === "own" || k === "riv") {
      let used = b.items
        .filter((i) => i.k === k && !i.pid)
        .map((i) => parseInt(i.n) || 0);
      lab = String(used.length ? Math.max(...used) + 1 : 1);
    }
    pushHist(b);
    b.items.push({
      id: Math.random().toString(36).slice(2, 10),
      k,
      n: o && o.n ? o.n : pid ? "" : lab,
      pid: pid || "",
      r: 0,
      c: o && o.c ? o.c : isHex((b.tcol || {})[k]) ? b.tcol[k] : "",
      p: Array.from({ length: b.steps }, () => q.slice()),
    });
    if (b.tool === "erase") b.tool = "move";
    saveBoard();
  }
  /* Pone en el campo a los titulares de un partido, con su dorsal, en su posición. */
  function loadLineup(id) {
    let b = bd(),
      m = state.matches.find((x) => x.id === id);
    if (!m || !m.alineacion) return;
    let f = formations[m.modalidad][m.alineacion.formation];
    if (!f) return;
    pushHist(b);
    let keep = b.items.filter((i) => i.k !== "own"),
      gk = gkOf(m.alineacion),
      add = [];
    f.forEach((s, i) => {
      let pid = (m.alineacion.slots || {})[i];
      if (!pid) return;
      let q = [s[1] / 100, Math.min(s[2] / 100, 0.93)];
      add.push({
        id: Math.random().toString(36).slice(2, 10),
        k: "own",
        n: "",
        pid,
        r: 0,
        c: slotCol(m.alineacion, pid, gk) || (pid === gk ? "#fbbf24" : ""),
        p: Array.from({ length: b.steps }, () => q.slice()),
      });
    });
    b.items = keep.concat(add);
    saveBoard();
  }
  /* Estrategias de fútbol sala (estrategias-fs.js): biblioteca de jugadas a balón
     parado y 5x4 que se cargan en la pizarra como jugada por pasos. Las «top»
     son gratis; el resto, con el plan Pro. */
  /* v11.7: en fútbol 7 y fútbol 11, la biblioteca de ABP (abp.js) funciona igual, en un campo de 68 x 105. */
  const EST_FS = window.MF_EST_FS || { cats: [], list: [] },
    EST_ABP = window.MF_ABP || { cats: [], list: [] };
  /* Geometría de cada biblioteca: ancho y largo en metros */
  const estG = () => (state.mode === "fs" ? { W: 20, H: 40, s: 1 } : { W: 68, H: 105, s: 2.6 });
  let EST = EST_FS;
  const estLib = () => (EST = state.mode === "fs" ? EST_FS : EST_ABP);
  const estDe = (id) => {
    let e = estLib().list.find((x) => x.id === id);
    return e && estAmplia(e);
  };
  /* v11.64 (un entrenador: «las jugadas son muy cortas, no sirven; 8-10 s y más completas»):
     cada estrategia y ABP se alarga con dos pasos más, calculados de la propia jugada:
     · Amago: antes de arrancar, los que se desmarcan dan un paso hacia el lado contrario y su marca
       se va con ellos (así se ve por qué quedan libres).
     · Final: tras el remate, los de cerca entran al rechace y el más retrasado se queda vigilando
       la contra; en las defensivas, el equipo sale hacia arriba y el balón busca al más adelantado. */
  const estAmpC = {};
  function estAmplia(e) {
    let key = state.mode + ":" + e.id;
    if (estAmpC[key]) return estAmpC[key];
    let G = estG(),
      k = G.s,
      n = estPasos(e),
      def = e.cat === "defensa",
      atk = def ? "r" : "o",
      dfn = def ? "o" : "r",
      cl = (q) => [Math.round(Math.min(G.W - 0.3, Math.max(0.3, q[0])) * 10) / 10, Math.round(Math.min(G.H + 0.6, Math.max(-0.6, q[1])) * 10) / 10],
      P = e.it.map((i) => {
        let p = i[2].map((q) => q.slice());
        while (p.length < n) p.push(p[p.length - 1].slice());
        return p;
      }),
      bi = e.it.findIndex((i) => i[0] === "b"),
      ball0 = bi >= 0 ? P[bi][0] : [G.W / 2, G.H / 2],
      gk = (i) => i[1] === "P" && (i[0] === "o" ? i[2][0][1] > G.H * 0.8 : i[2][0][1] < G.H * 0.2),
      d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]),
      nom = (L) => {
        let t = L.map((x) => (state.mode === "fs" || x === "P" ? x : "el " + x));
        return t.length > 1 ? t.slice(0, -1).join(", ") + " y " + t[t.length - 1] : t[0] || "";
      },
      S = e.s.slice();
    /* Amago (nuevo paso, antes de la primera arrancada) */
    let run = [],
      j = 0;
    for (; j < n - 1 && !run.length; j++) {
      let bj = bi >= 0 ? P[bi][j] : ball0;
      e.it.forEach((i, x) => {
        if (i[0] !== atk || gk(i)) return;
        let a = P[x][j],
          b = P[x][j + 1];
        if (d(a, b) > 1.4 * k && d(a, bj) > 1.2 * k) run.push(x);
      });
    }
    j--;
    if (run.length) {
      let am = P.map((p) => p[j].slice()),
        mv = {};
      run.forEach((x) => {
        let a = P[x][j],
          b = P[x][j + 1],
          l = d(a, b),
          u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l],
          s2 = 0.9 * k;
        am[x] = cl([a[0] - u[0] * s2 + u[1] * 0.25 * k, a[1] - u[1] * s2 - u[0] * 0.25 * k]);
        mv[x] = [am[x][0] - a[0], am[x][1] - a[1]];
      });
      e.it.forEach((i, x) => {
        if (i[0] !== dfn || gk(i)) return;
        let best = -1,
          bd = 3.2 * k;
        run.forEach((r) => {
          let dd = d(P[x][j], P[r][j]);
          if (dd < bd) (bd = dd), (best = r);
        });
        if (best >= 0) am[x] = cl([P[x][j][0] + mv[best][0] * 0.7, P[x][j][1] + mv[best][1] * 0.7]);
      });
      P.forEach((p, x) => p.splice(j + 1, 0, am[x]));
      let qn = nom(run.map((x) => e.it[x][1]).filter(Boolean));
      S.splice(
        j + 1,
        0,
        def
          ? `Los rivales amagan antes de arrancar${qn ? " (" + qn + ")" : ""}: no te lo creas, aguanta tu marca sin perder de vista el balón.`
          : `Amago antes de arrancar: ${qn} ${run.length > 1 ? "dan" : "da"} un paso hacia el lado contrario y ${run.length > 1 ? "sus marcas se van" : "su marca se va"} detrás. Desde ahí, arrancada de verdad.`,
      );
    }
    /* Paso final */
    let m = P[0].length - 1,
      L = P.map((p) => p[m].slice()),
      fin = L.map((q) => q.slice()),
      bl = bi >= 0 ? L[bi] : null;
    if (def) {
      let ours = e.it.map((i, x) => x).filter((x) => e.it[x][0] === "o" && !gk(e.it[x]));
      ours.forEach((x) => (fin[x] = cl([L[x][0], L[x][1] - 5 * k])));
      let up = ours.slice().sort((a, b) => L[a][1] - L[b][1])[0];
      if (up !== undefined) {
        fin[up] = cl([L[up][0] + (L[up][0] < G.W / 2 ? -1 : 1) * 1.5 * k, L[up][1] - 7 * k]);
        if (bl) fin[bi] = cl([fin[up][0] + 0.4 * k, fin[up][1] - 0.6 * k]);
      }
      e.it.forEach((i, x) => {
        if (i[0] === "r" && !gk(i)) fin[x] = cl([L[x][0], L[x][1] - 3 * k]);
      });
      S.push(`Balón recuperado: todo el equipo sale hacia arriba a la vez y el pase busca ${e.it[up] ? (state.mode === "fs" ? "a " : "al ") + e.it[up][1] : "al compañero más adelantado"} para salir a la contra.`);
    } else {
      let gol = bl && bl[1] < 1.2 * k && Math.abs(bl[0] - G.W / 2) < 3 * k,
        ats = e.it.map((i, x) => x).filter((x) => e.it[x][0] === "o" && !gk(e.it[x])),
        shooter = gol ? ats.slice().sort((a, b) => d(P[a][m - 1], P[bi][m - 1]) - d(P[b][m - 1], P[bi][m - 1]))[0] : -1,
        cand = ats.filter((x) => x !== shooter),
        back = cand.slice().sort((a, b) => L[b][1] - L[a][1])[0],
        near = [],
        mouth = [G.W / 2, 2.4 * k];
      /* Los que la explicación ya deja atrás vigilando, no entran al rechace. */
      let ult = e.s[e.s.length - 1] || "",
        vigL = /vigila|contra|atrás/i.test(ult) ? ats.map((x) => e.it[x][1]).filter((l) => l && new RegExp("(^|[^0-9A-Za-z])" + l + "([^0-9A-Za-z]|$)").test(ult.replace(/^.*?(?=[^.]*(vigila|contra|atrás))/i, ""))) : [],
        vig = vigL.length ? new RegExp("^(" + vigL.join("|") + ")$") : /^\b$/;
      /* Si todos están en el área, el que vigila la contra es el que sacó. */
      if (back !== undefined && L[back][1] < 6 * k) back = cand.slice().sort((a, b) => d(P[a][0], ball0) - d(P[b][0], ball0))[0];
      ats.forEach((x) => {
        if (x === back || x === shooter || vig.test(e.it[x][1])) return;
        if (d(L[x], mouth) < 9 * k) {
          near.push(x);
          fin[x] = cl([L[x][0] + (mouth[0] - L[x][0]) * 0.4, L[x][1] + (mouth[1] - L[x][1]) * 0.4]);
        }
      });
      if (back !== undefined) fin[back] = cl([L[back][0] + (G.W / 2 - L[back][0]) * 0.3, L[back][1] + (state.mode === "fs" ? 5 : 12)]);
      e.it.forEach((i, x) => {
        if (i[0] === "r" && !gk(i)) fin[x] = cl([L[x][0] + (mouth[0] - L[x][0]) * 0.2, L[x][1] + (mouth[1] - L[x][1]) * 0.2]);
        if (i[0] === "r" && gk(i) && bl) fin[x] = cl([L[x][0] + (Math.min(Math.max(bl[0], G.W / 2 - 1.5 * k), G.W / 2 + 1.5 * k) - L[x][0]) * 0.6, L[x][1]]);
      });
      if (gol && bl) fin[bi] = cl([bl[0], -0.6]);
      let qn = nom(near.map((x) => e.it[x][1]).filter(Boolean)),
        qb = back !== undefined ? nom([e.it[back][1]]) : "";
      S.push(
        gol
          ? `Después del remate: ${qn ? qn + (near.length > 1 ? " entran" : " entra") + " a por el rechace por si el portero la saca" : "todos atentos al rechace"}${qb ? " y " + qb + " se queda atrás vigilando la contra" : ""}.`
          : `Sigue la jugada: ${qn ? qn + (near.length > 1 ? " atacan" : " ataca") + " el área" : "el equipo acompaña"}${qb ? " y " + qb + " se queda atrás por si hay que defender la contra" : ""}.`,
      );
    }
    P.forEach((p, x) => p.push(fin[x]));
    let r = { ...e, it: e.it.map((i, x) => [i[0], i[1], P[x]]), s: S };
    return (estAmpC[key] = r);
  }
  const estLibre = (e) => !!e.top || plan === "pro";
  const estCatN = (c) => (estLib().cats.find((x) => x[0] === c) || [c, c])[1];
  /* Fase del juego de una estrategia (para «Mis jugadas»): casi todas son ABP */
  const estFase = (e) => (e.cat === "5x4" ? "at" : e.cat === "defensa" && !/córner|falta|barrera|banda/i.test(e.n) ? "de" : "abp");
  const estTitulo = () => (state.mode === "fs" ? "Estrategias de fútbol sala" : "Jugadas a balón parado (ABP)");
  const EST_ORO = "#fbbf24";
  /* Metros del campo a coordenadas 0..1 del campo dibujado. */
  const estQ = (q) => {
    let G = estG();
    return [
      Math.round(Math.min(0.99, Math.max(0.01, 0.06 + (q[0] / G.W) * 0.88)) * 10000) / 10000,
      Math.round(Math.min(0.99, Math.max(0.01, 0.04 + (q[1] / G.H) * 0.92)) * 10000) / 10000,
    ];
  };
  const estPasos = (e) => Math.max(1, ...e.it.map((i) => i[2].length));
  function estItems(e) {
    let n = estPasos(e);
    return e.it.map((i, x) => {
      let p = i[2].map(estQ);
      while (p.length < n) p.push(p[p.length - 1].slice());
      return {
        id: e.id + "-" + x + "-" + Math.random().toString(36).slice(2, 6),
        k: i[0] === "o" ? "own" : i[0] === "r" ? "riv" : "ball",
        n: i[1] || "",
        pid: "",
        r: 0,
        c: i[0] === "o" && (i[1] === "P" || i[1] === "PJ") ? EST_ORO : "",
        p,
      };
    });
  }
  /* Dibujo pequeño de la jugada: posición inicial y recorrido de cada ficha. */
  function estSvg(e) {
    let G = estG(),
      k = G.s,
      ys = [];
    e.it.forEach((i) => {
      if (i[1] === "P" && i[2].length === 1) return;
      i[2].forEach((q) => ys.push(q[1]));
    });
    let mn = 18 * k,
      y0 = Math.max(-1.5 * k, Math.min(...ys) - 3 * k),
      y1 = Math.min(G.H + 1.5 * k, Math.max(...ys) + 3 * k);
    if (y1 - y0 < mn) y1 = Math.min(G.H + 1.5 * k, y0 + mn);
    if (y1 - y0 < mn) y0 = y1 - mn;
    const col = { o: "#2be36a", r: "#ff4d5e", b: "#ffffff" };
    let tr = "",
      dots = "";
    e.it.forEach((i) => {
      let P = i[2],
        c = i[0] === "o" && (i[1] === "P" || i[1] === "PJ") ? EST_ORO : col[i[0]];
      if (P.length > 1) {
        let pts = P.map((q) => q[0] + "," + q[1]).join(" "),
          moved = P.some((q) => Math.hypot(q[0] - P[0][0], q[1] - P[0][1]) > 0.6);
        if (moved) {
          let l = P[P.length - 1];
          tr += `<polyline points="${pts}" fill="none" stroke="${c}" stroke-width="${(i[0] === "b" ? 0.45 : 0.35) * k}" stroke-linecap="round" stroke-linejoin="round"${i[0] === "b" ? "" : ` stroke-dasharray="${0.9 * k} ${0.7 * k}"`} opacity=".85"/><circle cx="${l[0]}" cy="${l[1]}" r="${0.45 * k}" fill="${c}"/>`;
        }
      }
      dots += `<circle cx="${P[0][0]}" cy="${P[0][1]}" r="${(i[0] === "b" ? 0.55 : 0.95) * k}" fill="${c}" stroke="${i[0] === "b" ? "#111" : "#fff"}" stroke-width="${0.25 * k}"/>`;
    });
    let vw = G.W + 3 * k,
      lin =
        state.mode === "fs"
          ? `<rect x="0" y="0" width="20" height="40"/><path d="M0 20H20M2.5 0Q2.5 6 8.5 6H11.5Q17.5 6 17.5 0M2.5 40Q2.5 34 8.5 34H11.5Q17.5 34 17.5 40"/><circle cx="10" cy="20" r="3"/><path d="M8.5 0V-1H11.5V0M8.5 40V41H11.5V40" stroke-width="0.35"/>`
          : `<rect x="0" y="0" width="68" height="105"/><path d="M0 52.5H68M13.84 0V16.5H54.16V0M24.84 0V5.5H43.16V0M13.84 105V88.5H54.16V105M24.84 105V99.5H43.16V105"/><circle cx="34" cy="52.5" r="9.15"/><path d="M30.34 0V-1.6H37.66V0M30.34 105V106.6H37.66V105" stroke-width="0.9"/>`;
    return `<svg class="est-pv" width="84" height="${Math.min(150, Math.round((84 * (y1 - y0)) / vw))}" viewBox="${-1.5 * k} ${y0} ${vw} ${y1 - y0}" preserveAspectRatio="xMidYMid meet" aria-hidden="true"><rect x="${-1.5 * k}" y="${y0}" width="${vw}" height="${y1 - y0}" fill="${state.mode === "fs" ? "#12476a" : "#104228"}"/><g fill="none" stroke="rgba(232,245,216,.7)" stroke-width="${0.25 * k}">${lin}</g>${tr}${dots}</svg>`;
  }
  let estCat = "";
  function estLibHtml() {
    estLib();
    let L = EST.list.filter((e) => !estCat || (estCat === "top" ? e.top : e.cat === estCat)),
      pro = plan === "pro",
      nTop = EST.list.filter((e) => e.top).length;
    const chip = (v, t) =>
      `<button type="button" class="est-chip" data-estc="${v}" aria-pressed="${estCat === v}">${esc(t)}</button>`;
    return `<p>${
      state.mode === "fs"
        ? `${EST.list.length} estrategias de fútbol sala para ensayar: córners, saques de banda, faltas, saque de centro, saque del portero y el 5x4 con portero-jugador.`
        : `${EST.list.length} jugadas a balón parado (ABP) para ensayar: córners, faltas laterales y frontales, saques de banda y cómo defenderlas. Sirven para ${esc(MN())}: solo salen los jugadores que intervienen.`
    } Toca una y se carga en la pizarra <b>moviéndose paso a paso</b>, con lo que hace cada jugador.</p>${pro ? "" : `<p class="muted">Las <b>${nTop} más usadas</b> (marcadas con TOP) son gratis. Las demás vienen con el plan Pro.</p>`}<div class="est-chips" role="group" aria-label="Tipo de estrategia">${chip("", "Todas")}${chip("top", "Las más usadas")}${EST.cats.map((c) => chip(c[0], c[1])).join("")}</div><div class="est-list">${L.map((e) => {
      let ok = estLibre(e);
      return `<button type="button" class="est-item${ok ? "" : " lock"}" data-est="${e.id}">${estSvg(e)}<span class="est-tx"><span class="est-k">${e.top ? '<i class="est-top">TOP</i>' : ""}${esc(estCatN(e.cat))}${ok ? "" : ' <i class="est-pro">PRO</i>'}</span><b>${esc(e.n)}</b><small>${esc(e.d)}</small><span class="est-go">${ok ? "▶ Cargar en la pizarra" : "Disponible con el plan Pro"}</span></span></button>`;
    }).join("")}</div>`;
  }
  function estOpen() {
    $("infoTitle").textContent = estTitulo();
    $("infoBody").innerHTML = estLibHtml();
    $("info").classList.remove("hidden");
  }
  function estProHtml(e) {
    estLib();
    let qu = state.mode === "fs" ? "estrategia" : "jugada";
    return `<p><b>${esc(e.n)}</b></p><p>${esc(e.d)}</p><p>Esta ${qu} es del <b>plan Pro</b>. En el plan gratuito tienes las ${EST.list.filter((x) => x.top).length} más usadas; con el plan Pro, <b>las ${EST.list.length}</b>, además de jugadores, partidos y entrenamientos ilimitados y varios equipos.</p>${precioProHtml()}<div class="stack">${proBtn()}${clubLinkBtn()}<button type="button" class="secondary" data-estlib="1">Volver a la lista</button></div>`;
  }
  function estLoad(id) {
    let e = estDe(id);
    if (!e) return;
    if (!estLibre(e)) {
      $("infoTitle").textContent = state.mode === "fs" ? "Estrategia Pro" : "Jugada Pro";
      $("infoBody").innerHTML = estProHtml(e);
      return;
    }
    let b = bd();
    if (
      (b.strokes.length || b.items.length) &&
      b.est !== id &&
      !confirm("Se cambia lo que tienes en la pizarra por esta estrategia. Si te arrepientes, pulsa «Deshacer». ¿Seguir?")
    )
      return;
    stopAnim();
    pushHist(b);
    b.strokes = [];
    b.steps = estPasos(e);
    b.items = estItems(e);
    b.step = 0;
    b.tool = "move";
    b.est = id;
    b.jn = "";
    b.f = estFase(e);
    state.boardPick = null;
    state.boardMenu = false;
    saveBoard();
    $("info").classList.add("hidden");
    render();
    /* La explicación arriba y debajo el campo (la jugada pasa en la mitad de arriba). */
    try {
      let bar = document.querySelector(".est-bar"),
        hd = document.querySelector(".head");
      if (bar)
        window.scrollTo(0, Math.max(0, bar.getBoundingClientRect().top + window.pageYOffset - (hd ? hd.offsetHeight : 0) - 8));
    } catch (x) {}
    setTimeout(() => {
      if (state.tab === "pizarra" && bd().est === id && !boardAnim) playAnim();
    }, 450);
  }
  /* Tarjeta de la estrategia cargada: nombre, lo que pasa en el paso actual y claves. */
  function estCardHtml(b) {
    let e = b.est && estDe(b.est);
    if (!e || e.s.length !== b.steps) return "";
    return `<div class="est-card"><div class="est-ct"><span class="kicker">${esc(estCatN(e.cat))}</span><button type="button" class="bi" data-b="estx" aria-label="Quitar la explicación" title="Quitar la explicación">${ic("x", 18)}</button></div><b class="est-cn">${esc(e.n)}</b><p class="est-step" id="estStep"><b>Paso ${b.step + 1}:</b> ${esc(e.s[b.step] || "")}</p><details class="est-claves"><summary>Claves para que salga bien</summary><ul>${e.k.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></details></div>`;
  }
  function estStepTxt(i) {
    let el = $("estStep"),
      e = bd().est && estDe(bd().est);
    if (!el || !e || !e.s[i]) return;
    let t = `<b>Paso ${i + 1}:</b> ${esc(e.s[i])}`;
    if (el.innerHTML !== t) el.innerHTML = t;
  }
  function estBarHtml() {
    estLib();
    let b = bd();
    return `<div class="est-bar"><button type="button" class="est-btn" data-b="est"><svg class="ic" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M9 12h6M9 16h4"/></svg><span>${estTitulo()}</span><small>${EST.list.length}</small></button>${estCardHtml(b)}</div>`;
  }
  document.addEventListener("click", (e) => {
    let t = e.target.closest("[data-est],[data-estc],[data-estlib]");
    if (!t || !$("infoBody").contains(t)) return;
    if (t.dataset.estc !== undefined) {
      estCat = t.dataset.estc;
      $("infoBody").innerHTML = estLibHtml();
    } else if (t.dataset.estlib) $("infoBody").innerHTML = estLibHtml();
    else estLoad(t.dataset.est);
  });
  function boardView() {
    let b = bd(),
      gs = games().filter(
        (m) =>
          m.alineacion &&
          m.alineacion.slots &&
          Object.keys(m.alineacion.slots).length,
      );
    /* Pizarras guardadas antes de las fichas: la alineación de fondo pasa a ser fichas. */
    if (b.bg) {
      if (!b.items.length && gs.some((m) => m.id === b.bg)) {
        loadLineup(b.bg);
        b.hist = [];
      }
      b.bg = "";
      saveBoard();
    }
    const sw = [
      ["#ffd60a", "Amarillo"],
      ["#ffffff", "Blanco"],
      ["#ff4d5e", "Rojo"],
      ["#38bdf8", "Azul"],
    ];
    let onB = new Set(b.items.map((i) => i.pid).filter(Boolean)),
      gkMenu =
        state.boardMenu === "gk"
          ? `<div class="bmenu" role="menu"><button role="menuitem" data-b="addgk" data-v="own"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">${BKI_GK}</svg>Mi portero</button><button role="menuitem" data-b="addgk" data-v="riv"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">${BKI_GK.replace(GK_OWN, GK_RIV)}</svg>Portero rival</button></div>`
          : "",
      menu = state.boardMenu === true
        ? `<div class="bmenu" role="menu"><button role="menuitem" data-b="addp" data-v=""><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">${BKI.own}</svg>Ficha con número</button>${roster()
            .filter((p) => !onB.has(p.id))
            .map(
              (p) =>
                `<button role="menuitem" data-b="addp" data-v="${p.id}"><i class="bdn">${esc(dorsal(p) || (p.nombre[0] || "?").toUpperCase())}</i>${esc(p.nombre)}</button>`,
            )
            .join("")}</div>`
        : "",
      playing = !!boardAnim;
    const dis = (c) => (c || playing ? " disabled" : "");
    let pk = state.boardPick && !playing && b.items.find((i) => i.id === state.boardPick);
    if (!pk) state.boardPick = null;
    let pick = pk
      ? `<div class="bcolp" role="dialog" aria-label="Color de la ficha"><div class="bcolp-t"><b>Color ${pk.k === "own" ? (itemName(pk) ? "de " + esc(itemName(pk)) : "del jugador " + esc(itemLabel(pk))) : "del rival " + esc(itemLabel(pk))}</b><button type="button" class="bi" data-pcx="1" aria-label="Cerrar" title="Cerrar">${ic("x")}</button></div>${colorPicker(
          "bd",
          pk.c || BCOL[pk.k],
          `<button type="button" data-pca="all">A todos los ${pk.k === "own" ? "míos" : "rivales"}</button><button type="button" data-pc="">Color normal</button>`,
        )}</div>`
      : "";
    boardWasLand = boardLand();
    return `${state.present ? "" : estBarHtml()}<section class="panel board ${state.present ? "present" : ""}${playing ? " playing" : ""}${boardWasLand ? " land" : ""}${b.tool === "move" ? " tool-move" : ""}${b.clean && esPro() ? " clean" : ""}" id="boardPanel">
<div class="bw"><div class="br br-t" role="toolbar" aria-label="Dibujar">${[
      ["move", "Mover fichas (no pinta)", "hand"],
      ["pen", "Lápiz", "penline"],
      ["arrow", "Flecha continua: pase o tiro (golpeo)", "arrow"],
      ["darrow", "Flecha discontinua: movimiento del jugador", "arrowd"],
      ["erase", "Goma: borra la línea o la ficha que toques", "eraser"],
    ]
      .map(
        (t) =>
          `<button class="bi" data-b="tool" data-v="${t[0]}" aria-pressed="${b.tool === t[0]}" aria-label="${t[1]}" title="${t[1]}">${ic(t[2], 20)}</button>`,
      )
      .join(
        "",
      )}<span class="brs"></span>${sw.map((c) => `<button class="sw" data-b="color" data-v="${c[0]}" style="--c:${c[0]}" aria-label="${c[1]}" title="${c[1]}" aria-pressed="${b.color === c[0]}"><i></i></button>`).join("")}<span class="brs"></span><button class="bi" data-b="undo" aria-label="Deshacer" title="Deshacer">${ic("undo")}</button><button class="bi d" data-b="clear" aria-label="Borrar todo" title="Borrar todo">${ic("trash")}</button></div>
<div class="bfield"><div class="field ${state.mode === "fs" ? "fs" : ""}" id="bfield"><div class="wm"></div><div class="fm">${fieldMarks().replace('<div class="wm"></div>', "")}</div><canvas id="bcanvas" role="img" aria-label="Pizarra táctica: arrastra las fichas y dibuja con el dedo o el ratón"></canvas></div></div>
<div class="br br-p" role="toolbar" aria-label="Añadir al campo">${Object.keys(BK)
      .map(
        (k) =>
          `<button class="bpc" data-b="add" data-v="${k}" aria-label="Añadir ${BK[k].toLowerCase()}" title="Añadir ${BK[k].toLowerCase()}"${k === "own" ? ` aria-haspopup="menu" aria-expanded="${state.boardMenu === true}"` : ""}><svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">${BKI[k]}</svg><small>${BK[k]}</small></button>${k === "own" ? `<button class="bpc" data-b="add" data-v="gk" aria-label="Añadir portero" title="Añadir portero (tuyo o rival)" aria-haspopup="menu" aria-expanded="${state.boardMenu === "gk"}"><svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">${BKI_GK}</svg><small>Portero</small></button>` : ""}`,
      )
      .join("")}${menu}${gkMenu}</div></div>
<div class="bbot"><div class="bsteps" role="toolbar" aria-label="Jugada en movimiento"><button class="bi" data-b="prev" aria-label="Paso anterior" title="Paso anterior"${dis(b.step < 1)}>${ic("left")}</button><b class="bst-n" aria-live="polite">Paso ${b.step + 1} / ${b.steps}</b><button class="bi" data-b="next" aria-label="Paso siguiente" title="Paso siguiente"${dis(b.step >= b.steps - 1)}>${ic("right")}</button><button class="bi" data-b="addstep" aria-label="Añadir paso" title="Añadir paso"${dis()}>${ic("plus")}</button><button class="bi d" data-b="delstep" aria-label="Quitar este paso" title="Quitar este paso"${dis(b.steps < 2)}>${ic("x")}</button><span class="brs"></span><button class="bi go" data-b="play" aria-label="${playing ? "Parar" : "Ver jugada"}" title="${playing ? "Parar" : "Ver jugada"}">${ic(playing ? "stop" : "play")}</button><button class="bi" data-b="video" aria-label="Vídeo de la jugada" title="Vídeo de la jugada"${dis()}>${ic("film")}</button></div>
<div class="bextra"><span class="btsz" role="group" aria-label="Tamaño de las fichas"><button class="bi" data-b="tsz" data-v="-1" aria-label="Fichas más pequeñas" title="Fichas más pequeñas"${dis(tszOk(b.ts) <= TSZ[0])}><i aria-hidden="true">−</i></button><b class="btsz-n" title="Tamaño de las fichas">${ic("tsz", 16)}${Math.round(tszOk(b.ts) * 100)}%</b><button class="bi" data-b="tsz" data-v="1" aria-label="Fichas más grandes" title="Fichas más grandes"${dis(tszOk(b.ts) >= TSZ[TSZ.length - 1])}><i aria-hidden="true">+</i></button></span><button class="bi" data-b="img" aria-label="Guardar imagen" title="Guardar imagen">${ic("download")}</button><button class="btx${b.clean && esPro() ? " on" : ""}" data-b="clean" aria-pressed="${!!(b.clean && esPro())}" title="Pizarra limpia: campo liso, sin rayas ni escudo${esPro() ? "" : " (plan Pro)"}">${ic("eraser", 18)}Limpia${esPro() ? "" : '<em class="pro-tag">PRO</em>'}</button><button class="btx" data-b="vids" title="Vídeos de jugadas guardados en este dispositivo">${ic("film", 18)}Vídeos</button><button class="bi go" data-b="present" aria-label="${state.present ? "Salir de pantalla completa" : "Presentar a pantalla completa"}" title="${state.present ? "Salir" : "Presentar"}">${ic(state.present ? "x" : "maximize")}</button>${gs.length ? `<label class="bgsel"><span>Titulares</span><select id="boardBg" aria-label="Poner en el campo los titulares de un partido"><option value="">Poner titulares de…</option>${gs.map((m) => `<option value="${m.id}">vs ${esc(m.rival)} · ${esc(fmtDate(m.fecha))}</option>`).join("")}</select></label>` : ""}<button class="btx" data-b="env" title="Enviar la jugada por WhatsApp o guardarla en el móvil (imagen o vídeo)">${ic("share", 18)}Enviar</button><button class="btx" data-b="jg" title="Mis jugadas: guardar la jugada con un nombre y abrir las que ya guardaste">${ic("download", 18)}Mis jugadas</button></div></div>${pick}</section>`;
  }
  let boardRO = null;
  function initBoard() {
    const cv = $("bcanvas"),
      fe = $("bfield");
    if (!cv || !fe) return;
    const b = bd(),
      g = cv.getContext("2d"),
      dpr = Math.min(window.devicePixelRatio || 1, 2);
    let cur = null;
    /* En horizontal el campo se dibuja girado: las posiciones se guardan siempre
       como en vertical y aquí se pasan a pantalla (S) y de pantalla (L). */
    const land = boardLand(),
      S = land ? (q) => [q[1], 1 - q[0]] : null,
      L = (p) => (land ? [1 - p[1], p[0]] : p);
    const here = (it) => it.p[b.step];
    const redraw = (pos) => {
      g.clearRect(0, 0, cv.width, cv.height);
      if (!b.strokes.length && !b.items.length && !(b.clean && esPro())) {
        g.save();
        g.fillStyle = "rgba(241,247,234,.42)";
        g.font = `800 ${Math.round(Math.min(cv.width, cv.height) * 0.085)}px "Barlow Condensed","Arial Narrow",Impact,sans-serif`;
        g.textAlign = "center";
        g.fillText("DIBUJA AQUÍ", cv.width / 2, cv.height * (land ? 0.3 : 0.2));
        g.restore();
      }
      paintStrokes(
        g,
        b.strokes,
        0,
        0,
        cv.width,
        cv.height,
        Math.max(3, Math.min(cv.width, cv.height) * 0.0085),
        S,
      );
      paintScene(g, b, 0, 0, cv.width, cv.height, pos || here, !pos, S);
    };
    boardRedraw = redraw;
    const size = () => {
      let r = fe.getBoundingClientRect(),
        w = Math.max(1, Math.round(r.width * dpr)),
        h = Math.max(1, Math.round(r.height * dpr));
      if (cv.width !== w || cv.height !== h) {
        cv.width = w;
        cv.height = h;
      }
      if (!boardAnim) redraw();
    };
    if (boardRO) boardRO.disconnect();
    if (window.ResizeObserver) {
      boardRO = new ResizeObserver(size);
      boardRO.observe(fe);
    }
    size();
    const pt = (e) => {
      let r = cv.getBoundingClientRect();
      return L([
        Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)),
        Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)),
      ]);
    };
    /* Tamaño en píxeles de una unidad de campo a lo ancho (width) y a lo largo (height). */
    const box = () => {
      let r = cv.getBoundingClientRect();
      return land ? { width: r.height, height: r.width } : r;
    };
    const hitItem = (p) => {
      let r = box(),
        u = tokU(r.width, state.mode) * tszOk(b.ts),
        L = byOrd(b.items).reverse();
      return L.find(
        (it) =>
          Math.hypot(
            (here(it)[0] - p[0]) * r.width,
            (here(it)[1] - p[1]) * r.height,
          ) <
          Math.max(HIT[it.k] * u, 16),
      );
    };
    const erase = (p) => {
      let r = box(),
        px = p[0] * r.width,
        py = p[1] * r.height,
        before = snap(b),
        it = hitItem(p),
        n = b.strokes.length;
      if (it) b.items = b.items.filter((x) => x !== it);
      else
        b.strokes = b.strokes.filter(
          (s) =>
            !s.p.some(
              (q) => Math.hypot(q[0] * r.width - px, q[1] * r.height - py) < 24,
            ),
        );
      if (it || b.strokes.length !== n) {
        b.hist.push(before);
        if (b.hist.length > 60) b.hist.shift();
        redraw();
      }
    };
    cv.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      e.preventDefault();
      if (boardAnim) return;
      if (state.boardMenu) {
        state.boardMenu = false;
        render();
        return;
      }
      try {
        cv.setPointerCapture(e.pointerId);
      } catch (x) {}
      let p = pt(e);
      if (b.tool === "erase") {
        cur = { erase: 1 };
        erase(p);
        return;
      }
      let it = hitItem(p);
      if (it) {
        cur = {
          drag: it,
          off: [here(it)[0] - p[0], here(it)[1] - p[1]],
          start: p,
          before: snap(b),
          moved: false,
        };
        return;
      }
      if (state.boardPick) {
        state.boardPick = null;
        render();
        return;
      }
      /* Con «Mover» tocar el campo nunca pinta: solo se arrastran fichas. */
      if (b.tool === "move") return;
      pushHist(b);
      cur = { c: b.color, t: b.tool, p: [p] };
      b.strokes.push(cur);
      redraw();
    });
    cv.addEventListener("pointermove", (e) => {
      if (!cur) return;
      if (cur.drag) {
        let p = pt(e),
          r = box();
        if (
          !cur.moved &&
          Math.hypot(
            (p[0] - cur.start[0]) * r.width,
            (p[1] - cur.start[1]) * r.height,
          ) < 5
        )
          return;
        cur.moved = true;
        cur.drag.p[b.step] = [
          Math.round(Math.min(1, Math.max(0, p[0] + cur.off[0])) * 10000) /
            10000,
          Math.round(Math.min(1, Math.max(0, p[1] + cur.off[1])) * 10000) /
            10000,
        ];
        redraw();
        return;
      }
      let list = (e.getCoalescedEvents && e.getCoalescedEvents()) || [];
      if (!list.length) list = [e];
      list.forEach((ev) => {
        let p = pt(ev);
        if (cur.erase) {
          erase(p);
          return;
        }
        let l = cur.p[cur.p.length - 1],
          r = box();
        if (Math.hypot((p[0] - l[0]) * r.width, (p[1] - l[1]) * r.height) > 2)
          cur.p.push([
            Math.round(p[0] * 10000) / 10000,
            Math.round(p[1] * 10000) / 10000,
          ]);
      });
      if (!cur.erase) redraw();
    });
    const end = () => {
      if (!cur) return;
      if (cur.drag) {
        /* Tocar una valla o una portería sin moverla la gira 45°. */
        if (!cur.moved && (cur.drag.k === "hurdle" || cur.drag.k === "goal"))
          cur.drag.r = (cur.drag.r + 45) % 360;
        if (cur.moved || cur.drag.k === "hurdle" || cur.drag.k === "goal") {
          b.hist.push(cur.before);
          if (b.hist.length > 60) b.hist.shift();
        }
        /* Tocar un jugador sin moverlo abre (o cierra) su color. */
        if (!cur.moved && (cur.drag.k === "own" || cur.drag.k === "riv")) {
          let id = cur.drag.id;
          cur = null;
          saveBoard();
          state.boardPick = state.boardPick === id ? null : id;
          boardPickH = false;
          render();
          return;
        }
        redraw();
      }
      cur = null;
      saveBoard();
    };
    cv.addEventListener("pointerup", end);
    cv.addEventListener("pointercancel", end);
    cv.addEventListener("contextmenu", (e) => e.preventDefault());
  }
  /* Imagen de la pizarra (fondo del campo sin fichas de alineación + escena encima). */
  async function boardBase(b, pos, trails) {
    let o = {
      modalidad: state.mode,
      fecha: new Date().toISOString().slice(0, 10),
      rival: "",
      players: [],
      alineacion: { formation: Object.keys(formations[state.mode])[0], slots: {} },
      pizarra: true,
      limpia: !!b.clean && esPro(),
      paint: pos
        ? (g, x, y, w, h) => {
            paintStrokes(g, b.strokes, x, y, w, h, 10);
            paintScene(g, b, x, y, w, h, pos, trails);
          }
        : null,
    };
    try {
      await Promise.all([
        document.fonts.load('800 40px "Barlow Condensed"'),
        document.fonts.load('700 30px "Barlow Condensed"'),
        document.fonts.load('600 30px "Barlow Condensed"'),
      ]);
    } catch (e) {}
    return { cv: await drawLineup(o), o };
  }
  async function shareOrSave(blob, fname, title, done) {
    let file = new File([blob], fname, { type: blob.type });
    if (
      navigator.canShare &&
      navigator.canShare({ files: [file] }) &&
      window.matchMedia("(pointer:coarse)").matches
    ) {
      try {
        await navigator.share({ files: [file], title });
        return;
      } catch (e) {
        if (e && e.name === "AbortError") return;
      }
    }
    let a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = fname;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    note(done, true);
  }
  /* Imagen de la pizarra como archivo (la usan el botón de descargar y «Enviar») */
  async function boardImgFile(b) {
    let { cv, o } = await boardBase(b, (it) => it.p[b.step], true),
      blob = await new Promise((r) => cv.toBlob(r, "image/png"));
    if (!blob) throw new Error("el navegador no ha podido crear la imagen");
    return { blob, fname: `pizarra-${MFN(o.modalidad)}-${o.fecha}.png` };
  }
  async function boardExport() {
    let b = bd();
    if (!b.strokes.length && !b.items.length) {
      note("Dibuja algo en la pizarra antes de descargar la imagen.");
      return;
    }
    note("Preparando imagen…", true);
    let f = await boardImgFile(b);
    note("");
    await shareOrSave(f.blob, f.fname, "Pizarra", "Imagen descargada.");
  }
  /* Vídeo de la jugada: se dibuja cada fotograma en un lienzo y se graba con MediaRecorder. */
  let boardRec = false;
  const boardVidOk = () => !!(window.MediaRecorder && HTMLCanvasElement.prototype.captureStream);
  async function boardVideo() {
    let b = bd();
    if (b.steps < 2 || !b.items.length) {
      note("Para el vídeo, pon fichas en el campo y añade al menos un paso más moviéndolas.");
      return;
    }
    if (!boardVidOk()) {
      note("Tu navegador no permite crear vídeos. Prueba con Chrome.");
      return;
    }
    if (boardRec) return;
    note("Creando el vídeo de la jugada…", true);
    let f = await boardVidFile(b);
    if (!f) return;
    note("");
    await shareOrSave(f.blob, f.fname, "Jugada", "Vídeo descargado.");
  }
  /* Vídeo de la jugada como archivo (la usan el botón de la cámara y «Enviar») */
  async function boardVidFile(b) {
    if (boardRec) return null;
    boardRec = true;
    try {
      let { cv: base, o } = await boardBase(b, null),
        W = 720,
        H = Math.round((base.height * W) / base.width / 2) * 2,
        cv = document.createElement("canvas"),
        g = cv.getContext("2d"),
        sc = W / base.width,
        F = { x: 90 * sc, y: 300 * sc, w: 900 * sc, h: 1085 * sc },
        types = [
          "video/mp4;codecs=avc1",
          "video/mp4",
          "video/webm;codecs=vp9",
          "video/webm",
        ],
        type = types.find((t) => MediaRecorder.isTypeSupported(t)) || "";
      cv.width = W;
      cv.height = H;
      const frame = (pos) => {
        g.drawImage(base, 0, 0, W, H);
        g.save();
        rr(g, F.x, F.y, F.w, F.h, 36 * sc);
        g.clip();
        paintStrokes(g, b.strokes, F.x, F.y, F.w, F.h, 10 * sc);
        paintScene(g, b, F.x, F.y, F.w, F.h, pos, false);
        g.restore();
      };
      frame((it) => it.p[0]);
      let st = cv.captureStream(30),
        rec = new MediaRecorder(st, type ? { mimeType: type, videoBitsPerSecond: 3e6 } : {}),
        parts = [];
      rec.ondataavailable = (e) => e.data && e.data.size && parts.push(e.data);
      let stopped = new Promise((r) => (rec.onstop = r));
      rec.start(250);
      const HOLD = 700,
        tot = HOLD + animTotal(b) + 1000,
        t0 = performance.now();
      await new Promise((res) => {
        const tick = () => {
          let t = performance.now() - t0;
          frame(t < HOLD ? (it) => it.p[0] : animPos(b, t - HOLD));
          if (t >= tot) return res();
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
      rec.stop();
      await stopped;
      st.getTracks().forEach((x) => x.stop());
      let mt = (rec.mimeType || type || "video/webm").split(";")[0],
        blob = new Blob(parts, { type: mt });
      if (!blob.size) throw new Error("el vídeo ha salido vacío");
      return { blob, fname: `jugada-${MFN(o.modalidad)}-${o.fecha}.${mt.includes("mp4") ? "mp4" : "webm"}` };
    } finally {
      boardRec = false;
    }
  }
  $("view").addEventListener("click", (e) => {
    let t = e.target.closest("[data-b]");
    if (!t || state.tab !== "pizarra") return;
    let b = bd(),
      k = t.dataset.b;
    if (boardAnim && k !== "play" && k !== "present" && k !== "est" && k !== "jg" && k !== "jgsave" && k !== "env") return;
    if (k !== "add" && k !== "addp" && k !== "addgk") state.boardMenu = false;
    if (k === "est") {
      estOpen();
    } else if (k === "estx") {
      b.est = "";
      saveBoard();
      render();
    } else if (k === "clean") {
      if (!b.clean && !esPro()) return proLimite("La <b>pizarra limpia</b> (campo liso, sin rayas ni escudo) es del plan Pro.");
      b.clean = !b.clean;
      saveBoard();
      render();
      note(b.clean ? "Pizarra limpia: campo liso, sin rayas ni escudo." : "Pizarra normal.", true);
    } else if (k === "vids") {
      vjAbre();
    } else if (k === "env") {
      jeAbre();
    } else if (k === "jg") {
      jgAbre();
    } else if (k === "jgsave") {
      jgGuarda().catch((x) => note(x.message || String(x)));
    } else if (k === "tool") {
      b.tool = t.dataset.v;
      saveBoard();
      render();
    } else if (k === "color") {
      b.color = t.dataset.v;
      if (b.tool === "erase" || b.tool === "move") b.tool = "pen";
      saveBoard();
      render();
    } else if (k === "undo") {
      if (b.hist.length) {
        restoreHist(b, b.hist.pop());
        saveBoard();
        render();
      }
    } else if (k === "clear") {
      if (b.strokes.length || b.items.length || b.steps > 1) {
        pushHist(b);
        b.strokes = [];
        b.items = [];
        b.steps = 1;
        b.step = 0;
        b.est = "";
        b.f = "";
        b.jn = "";
        saveBoard();
        render();
      }
    } else if (k === "add") {
      if (t.dataset.v === "own") state.boardMenu = state.boardMenu === true ? false : true;
      else if (t.dataset.v === "gk") state.boardMenu = state.boardMenu === "gk" ? false : "gk";
      else {
        state.boardMenu = false;
        addItem(t.dataset.v);
      }
      render();
    } else if (k === "addp") {
      state.boardMenu = false;
      addItem("own", t.dataset.v);
      render();
    } else if (k === "addgk") {
      state.boardMenu = false;
      let r = t.dataset.v === "riv";
      addItem(r ? "riv" : "own", "", { n: "P", c: r ? GK_RIV : GK_OWN });
      render();
      note(r ? "Portero rival en el campo: arrástralo a su portería." : "Portero en el campo: arrástralo a la portería.", true);
    } else if (k === "tsz") {
      let i = TSZ.indexOf(tszOk(b.ts)) + (t.dataset.v === "1" ? 1 : -1);
      b.ts = TSZ[Math.min(TSZ.length - 1, Math.max(0, i))];
      saveBoard();
      render();
    } else if (k === "prev" || k === "next") {
      b.step = Math.min(b.steps - 1, Math.max(0, b.step + (k === "next" ? 1 : -1)));
      saveBoard();
      render();
    } else if (k === "addstep") {
      if (!esPro() && b.steps >= LIM.pasos)
        return proLimite(`En el plan gratuito una jugada puede tener <b>${LIM.pasos} pasos</b>. Con el plan Pro, todos los que quieras.`);
      if (b.steps >= PASOS_MAX) {
        note(`Una jugada puede tener como mucho ${PASOS_MAX} pasos.`);
        return;
      }
      pushHist(b);
      b.items.forEach((it) => it.p.splice(b.step + 1, 0, it.p[b.step].slice()));
      b.steps++;
      b.step++;
      saveBoard();
      render();
      note(`Paso ${b.step + 1}: arrastra las fichas a donde se mueven.`, true);
    } else if (k === "delstep") {
      if (b.steps < 2) return;
      pushHist(b);
      b.items.forEach((it) => it.p.splice(b.step, 1));
      b.steps--;
      b.step = Math.min(b.step, b.steps - 1);
      saveBoard();
      render();
    } else if (k === "play") {
      if (boardAnim) stopAnim(true);
      else playAnim();
    } else if (k === "video")
      boardVideo().catch((x) => {
        boardRec = false;
        note("No se pudo crear el vídeo: " + x.message);
      });
    else if (k === "img")
      boardExport().catch((x) =>
        note("No se pudo crear la imagen: " + x.message),
      );
    else if (k === "present") {
      state.present = !state.present;
      state.autoPres = false;
      if (!state.present && boardPhoneLand()) state.presentOff = true;
      render();
    }
  });
  $("view").addEventListener("change", (e) => {
    if (e.target.id === "boardBg" && e.target.value) {
      stopAnim();
      loadLineup(e.target.value);
      render();
      note("Titulares puestos en el campo. Arrástralos para moverlos.", true);
    }
  });
  /* Selector de color de las fichas (pizarra «bd» y alineación «al»). */
  let boardPickH = false;
  function setPickColor(ctx, c, all, done) {
    if (ctx === "bd") {
      let b = bd(),
        it = b.items.find((i) => i.id === state.boardPick);
      if (!it) return;
      if (!boardPickH) {
        pushHist(b);
        boardPickH = true;
      }
      if (all) {
        /* Los porteros (P) no cogen el color de todos, salvo si tocas uno de ellos. */
        b.items.forEach((i) => {
          if (i.k === it.k && (i === it || esGK(i) === esGK(it))) i.c = c;
        });
        b.tcol = { ...(b.tcol || {}), [it.k]: c };
      } else it.c = c;
      if (boardRedraw) boardRedraw();
      if (done) {
        saveBoard();
        render();
      }
    } else if (ctx === "al" && state.draft && state.selectedSlot !== null) {
      let al = state.draft.alineacion,
        pid = al.slots[state.selectedSlot];
      if (!pid) return;
      al.colors = al.colors || {};
      if (all) {
        al.color = c;
        al.colors = {};
      } else if (c) al.colors[pid] = c;
      else delete al.colors[pid];
      let bt = document.querySelector(`button[data-slot="${state.selectedSlot}"]`),
        pc = slotCol(al, pid, gkOf(al, state.draft.players.map((x) => x.id)));
      if (bt && pc) {
        bt.style.setProperty("--pc", pc);
        bt.style.setProperty("--pi", inkOn(pc));
      }
      if (done) render();
    }
  }
  const pickHex = (k) => {
    let h = +k.querySelector(".cpk-h").value,
      l = +k.querySelector(".cpk-l").value;
    return hslHex(h, 85, l);
  };
  document.addEventListener("input", (e) => {
    let k = e.target.dataset && e.target.dataset.pch && e.target.closest(".cpk");
    if (!k) return;
    let c = pickHex(k);
    k.style.setProperty("--cpk", c);
    k.querySelector(".cpk-l").style.setProperty("--h", k.querySelector(".cpk-h").value);
    setPickColor(k.dataset.for, c, false, false);
  });
  document.addEventListener("change", (e) => {
    let k = e.target.dataset && e.target.dataset.pch && e.target.closest(".cpk");
    if (k) setPickColor(k.dataset.for, pickHex(k), false, true);
  });
  document.addEventListener("click", (e) => {
    let x = e.target.closest("[data-pcx]");
    if (x) {
      state.boardPick = null;
      render();
      return;
    }
    let t = e.target.closest("[data-pc],[data-pca]"),
      k = t && t.closest(".cpk");
    if (!k) return;
    let all = t.dataset.pca !== undefined,
      c = all ? k.style.getPropertyValue("--cpk").trim() : t.dataset.pc;
    if (all && !isHex(c)) c = pickHex(k);
    if (!c && k.dataset.for === "bd") {
      setPickColor("bd", "", false, true);
      return;
    }
    setPickColor(k.dataset.for, c, all, true);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && state.boardPick) {
      state.boardPick = null;
      render();
    } else if (e.key === "Escape" && state.boardMenu) {
      state.boardMenu = false;
      render();
    } else if (e.key === "Escape" && state.present) {
      state.present = state.autoPres = false;
      if (boardPhoneLand()) state.presentOff = true;
      render();
    }
  });

  /* ===== Que no se cierre la sesión sola (por ejemplo, en mitad de un partido) =====
     Cada hora la app renueva el pase de la cuenta. Si en ese momento no hay cobertura
     (campo de fútbol, el móvil estaba en el bolsillo o grabando), Supabase a veces da la
     sesión por perdida y la app enseñaba la pantalla de «Entrar». Ahora solo se sale
     cuando el entrenador pulsa «Cerrar sesión» (o el servidor dice que la sesión ya no vale):
     si es por falta de conexión, la app sigue abierta con sus datos y lo reintenta sola. */
  const SES_KEY = "mf_sesion_copia";
  let saliendo = false,
    appCargada = false,
    sesPerdida = false,
    sesTimer = null,
    sesEspera = 3000;
  const sesCopia = () => {
    try {
      let j = JSON.parse(localStorage.getItem(SES_KEY) || "null");
      return j && j.rt && j.uid ? j : null;
    } catch (e) {
      return null;
    }
  };
  function sesGuarda(s) {
    try {
      if (s && s.refresh_token && s.user)
        localStorage.setItem(SES_KEY, JSON.stringify({ rt: s.refresh_token, uid: s.user.id }));
      else localStorage.removeItem(SES_KEY);
    } catch (e) {}
  }
  /* El pase que tenga guardado Supabase (puede ser más nuevo que la copia) */
  function sesTokenActual() {
    try {
      for (let k of Object.keys(localStorage))
        if (/^sb-.*-auth-token$/.test(k)) {
          let j = JSON.parse(localStorage.getItem(k) || "null");
          if (j && j.refresh_token) return j.refresh_token;
        }
    } catch (e) {}
    let c = sesCopia();
    return c ? c.rt : "";
  }
  /* ===== Entrar con Face ID / huella (v11.15, gratis para todos) =====
     Bloqueo opcional de ESTE dispositivo. Usa WebAuthn (el sistema estándar que usan los bancos en la web):
     la cara o la huella las comprueba el propio móvil y nunca salen de él, y no se guarda nada en el servidor.
     La sesión de Supabase sigue guardada como siempre: esto solo pide la cara o la huella antes de enseñar la app.
     Si el dispositivo no lo permite (p. ej. iPad antiguo desde el icono de inicio) la opción no aparece. */
  const BIO_KEY = "mf_bio",
    BIO_ESPERA = 5 * 60000; /* tras 5 min en segundo plano se vuelve a pedir (nunca durante un directo) */
  const esIOS =
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const bioNombre = () => (esIOS ? "Face ID / Touch ID" : "huella o cara");
  const bioCfg = () => {
    try {
      let j = JSON.parse(localStorage.getItem(BIO_KEY) || "null");
      return j && j.uid && j.id ? j : null;
    } catch (e) {
      return null;
    }
  };
  let bioPuede = null,
    bioBloq = false,
    bioEnCurso = false,
    bioOculta = 0;
  async function bioDisponible() {
    if (bioPuede !== null) return bioPuede;
    try {
      bioPuede = !!(
        window.isSecureContext &&
        window.PublicKeyCredential &&
        navigator.credentials &&
        navigator.credentials.create &&
        PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable &&
        (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable())
      );
    } catch (e) {
      bioPuede = false;
    }
    return bioPuede;
  }
  const b64u = (buf) => {
    let t = "",
      a = new Uint8Array(buf);
    for (let i = 0; i < a.length; i++) t += String.fromCharCode(a[i]);
    return btoa(t).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  };
  const deB64u = (s) => {
    let t = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
    let a = new Uint8Array(t.length);
    for (let i = 0; i < t.length; i++) a[i] = t.charCodeAt(i);
    return a;
  };
  const bioReto = () => crypto.getRandomValues(new Uint8Array(32));
  async function bioActivar() {
    let uid = new TextEncoder().encode(String(curUser).slice(0, 64));
    let cred = await navigator.credentials.create({
      publicKey: {
        challenge: bioReto(),
        rp: { name: "Mi Fútbol JV32" },
        user: { id: uid, name: curEmail || "entrenador", displayName: curEmail || "Mi Fútbol JV32" },
        pubKeyCredParams: [
          { type: "public-key", alg: -7 },
          { type: "public-key", alg: -257 },
        ],
        authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required", residentKey: "discouraged" },
        timeout: 60000,
        attestation: "none",
      },
    });
    if (!cred || !cred.rawId) throw new Error("cancelado");
    localStorage.setItem(BIO_KEY, JSON.stringify({ uid: curUser, id: b64u(cred.rawId) }));
  }
  async function bioComprobar(cfg) {
    let a = await navigator.credentials.get({
      publicKey: {
        challenge: bioReto(),
        allowCredentials: [{ type: "public-key", id: deB64u(cfg.id), transports: ["internal"] }],
        userVerification: "required",
        timeout: 60000,
      },
    });
    if (!a || !a.response || !a.response.authenticatorData) return false;
    let f = new Uint8Array(a.response.authenticatorData);
    /* byte 32 = banderas: 0x01 persona presente, 0x04 persona verificada (cara/huella/código) */
    return f.length > 32 && (f[32] & 0x05) === 0x05;
  }
  function bioBloquear() {
    if (bioBloq || $("bioLock")) return;
    bioBloq = true;
    let d = document.createElement("div");
    d.id = "bioLock";
    d.setAttribute("role", "dialog");
    d.setAttribute("aria-modal", "true");
    d.setAttribute("aria-label", "App bloqueada");
    d.innerHTML = `<div class="bio-box"><span class="mark xl" role="img" aria-label="Logo JV32"></span><h1 class="login-h1">Mi Fútbol <i>JV32</i></h1><p class="bio-ic" aria-hidden="true"><svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 3H5a2 2 0 0 0-2 2v2M17 3h2a2 2 0 0 1 2 2v2M7 21H5a2 2 0 0 1-2-2v-2M17 21h2a2 2 0 0 0 2-2v-2"/><path d="M9 9v1M15 9v1M12 9v4h-1M9 16c1.7 1.3 4.3 1.3 6 0"/></svg></p><p>Desbloquea con tu <b>${esc(bioNombre())}</b> para entrar.</p><div id="bioMsg" aria-live="polite"></div><div class="stack"><button type="button" class="primary" data-bio="ya">Desbloquear</button><button type="button" class="lnk" data-bio="pw">Entrar con mi email y contraseña</button></div></div>`;
    document.body.appendChild(d);
    document.documentElement.classList.add("bio-on");
    /* En Android se abre solo; en iPhone/iPad Safari solo deja pedir Face ID al tocar un botón */
    if (!esIOS) setTimeout(() => bioDesbloquear(true), 350);
  }
  function bioQuitar() {
    bioBloq = false;
    let d = $("bioLock");
    if (d) d.remove();
    document.documentElement.classList.remove("bio-on");
  }
  async function bioDesbloquear(auto) {
    let cfg = bioCfg();
    if (!cfg) return bioQuitar();
    if (bioEnCurso) return;
    bioEnCurso = true;
    let m = $("bioMsg");
    if (m) m.innerHTML = "";
    let ok = false;
    try {
      ok = await bioComprobar(cfg);
    } catch (e) {
      ok = false;
    }
    bioEnCurso = false;
    if (ok) return bioQuitar();
    if ((m = $("bioMsg")) && !auto)
      m.innerHTML = `<div class="message" role="alert"><span>No se ha podido comprobar. Pulsa «Desbloquear» para probar otra vez o entra con tu email y contraseña.</span></div>`;
  }
  document.addEventListener("click", (e) => {
    let b = e.target.closest && e.target.closest("#bioLock [data-bio]");
    if (!b) return;
    if (b.dataset.bio === "ya") bioDesbloquear(false);
    else if (confirm("Se cerrará la sesión en este dispositivo y podrás entrar con tu email y contraseña. ¿Seguir?")) doLogout();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      bioOculta = Date.now();
      return;
    }
    let cfg = bioCfg();
    if (bioOculta && Date.now() - bioOculta > BIO_ESPERA && cfg && curUser && cfg.uid === curUser && !state.live && !$("app").classList.contains("hidden"))
      bioBloquear();
    bioOculta = 0;
  });
  /* Al abrir la app con la sesión guardada se pide la cara o la huella (no en los enlaces sin cuenta ni al recuperar la contraseña) */
  (() => {
    if (PUB || EQ || PF || AN || /type=recovery/.test(location.hash)) return;
    let cfg = bioCfg(),
      cp = sesCopia();
    if (cfg && cp && cp.uid === cfg.uid) bioBloquear();
  })();
  bioDisponible();
  /* true = el servidor dice que la sesión ya no vale (no es un problema de conexión) */
  const sesDefinitivo = (e) =>
    !!e &&
    (["refresh_token_not_found", "refresh_token_already_used", "session_expired", "session_not_found", "user_not_found", "user_banned"].includes(e.code) ||
      (e.status >= 400 && e.status < 500 && e.name !== "AuthRetryableFetchError"));
  function sesAviso(on) {
    let d = $("sesAviso");
    if (!on) return d && d.remove();
    if (!d) {
      d = document.createElement("div");
      d.id = "sesAviso";
      d.setAttribute("role", "status");
      d.innerHTML =
        '<span><b>Sin conexión con tu cuenta</b><small>Tranquilo: no se ha cerrado la sesión y lo que apuntes se queda en este móvil. Se vuelve a conectar sola en cuanto haya cobertura.</small></span><button type="button" class="secondary small" data-ses="ya">Reintentar</button>';
      document.body.appendChild(d);
    }
  }
  async function sesRecupera() {
    clearTimeout(sesTimer);
    sesTimer = null;
    if (!sesPerdida) return;
    let rt = sesTokenActual(),
      r;
    if (!rt) return sesFin();
    try {
      r = await db.auth.refreshSession({ refresh_token: rt });
    } catch (e) {
      r = { error: e };
    }
    if (r && r.data && r.data.session) return; /* onAuthStateChange se encarga del resto */
    if (r && sesDefinitivo(r.error)) return sesFin(true);
    sesEspera = Math.min(30000, sesEspera * 2);
    sesTimer = setTimeout(sesRecupera, sesEspera);
  }
  /* Ahora sí: se sale de verdad y se enseña la pantalla de entrar */
  function sesFin(caducada) {
    sesPerdida = false;
    clearTimeout(sesTimer);
    sesAviso(false);
    sesGuarda(null);
    salirDeVerdad();
    if (caducada) loginNote("Tu sesión ha caducado. Vuelve a entrar con tu email y contraseña.");
  }
  function sesSinConexion() {
    if (!sesPerdida) {
      sesPerdida = true;
      sesEspera = 3000;
    }
    /* Si la app aún no estaba abierta (se abrió sin cobertura) se enseña igual, sin cargar nada */
    $("login").classList.add("hidden");
    $("app").classList.remove("hidden");
    sesAviso(true);
    if (!sesTimer) sesTimer = setTimeout(sesRecupera, 1500);
  }
  window.addEventListener("online", () => sesPerdida && sesRecupera());
  document.addEventListener("visibilitychange", () => {
    if (sesPerdida && document.visibilityState === "visible") sesRecupera();
  });
  document.addEventListener("click", (e) => {
    if (e.target.closest && e.target.closest('[data-ses="ya"]')) {
      sesEspera = 3000;
      sesRecupera();
    }
  });
  function salirDeVerdad() {
    salirVer();
    curUser = null;
    appCargada = false;
    liveRows = {};
    Object.assign(state, {
      players: [],
      matches: [],
      draft: null,
      editing: null,
      live: null,
      tab: iniOn() ? "inicio" : "plantilla",
    });
    $("info").classList.add("hidden");
    $("login").classList.remove("hidden");
    $("app").classList.add("hidden");
    if (amode === "newpass" && !recovering) setAm("login");
  }
  /* ===== Animación de entrada (v11.36) =====
     Se dibuja el campo, entra el balón, aparece el logo y lo que hace la app; después sale el acceso o la app.
     v11.37: sale al abrir la app aunque ya hayas iniciado sesión (en el iPhone casi nadie ve el acceso)
     y antes del «Actualizando…», que espera a que termine. Una vez cada vez que se abre; se salta tocando.
     APP_CONFIG.noIntro la quita. Devuelve true si se está viendo; despues() se llama al acabar. */
  let introHecha = false;
  function introPlay(despues) {
    if (introHecha) return false;
    introHecha = true;
    if (c.noIntro || PUB || EQ || PF || AN || (navigator.webdriver && !window.__probarIntro)) return false;
    try {
      if (sessionStorage.getItem("mf_intro") === "1") return false;
      sessionStorage.setItem("mf_intro", "1");
    } catch (e) {}
    let corta = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches,
      d = document.createElement("div"),
      tit = "MI FÚTBOL",
      F = ["Directo", "Pizarra", "Entrenos", "Estadísticas"];
    d.id = "intro";
    d.className = corta ? "corta" : "";
    d.setAttribute("role", "img");
    d.setAttribute("aria-label", "Mi Fútbol JV32");
    d.innerHTML = `<svg class="in-campo" viewBox="0 0 200 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path class="in-l" d="M16 16H184V284H16Z" pathLength="1"/><path class="in-l" d="M16 150H184" pathLength="1"/><path class="in-l" d="M100 120a30 30 0 1 1 0 60a30 30 0 1 1 0-60" pathLength="1"/><path class="in-l" d="M56 16v44h88V16" pathLength="1"/><path class="in-l" d="M56 284v-44h88v44" pathLength="1"/><path class="in-l" d="M80 16v16h40V16" pathLength="1"/><path class="in-l" d="M80 284v-16h40v16" pathLength="1"/></g></svg><div class="in-c"><div class="in-logo"><svg class="in-balon" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="18" fill="#fff"/><path d="M20 11l6.5 4.7-2.5 7.6h-8l-2.5-7.6z" fill="#0b1a12"/><g stroke="#0b1a12" stroke-width="1.6" fill="none"><path d="M20 11V3M26.5 15.7l7-3M24 23.3l5 6.5M16 23.3l-5 6.5M13.5 15.7l-7-3"/></g></svg><span class="mark xl in-mark" role="img" aria-label="Logo JV32"></span></div><h1 class="in-t" aria-hidden="true">${[...tit]
      .map((ch, i) => `<span style="animation-delay:${(1.45 + i * 0.045).toFixed(2)}s">${ch === " " ? "&nbsp;" : ch}</span>`)
      .join("")}&nbsp;<i style="animation-delay:1.95s">JV32</i></h1><p class="in-f">${F.map((x, i) => `<span style="animation-delay:${(2.15 + i * 0.22).toFixed(2)}s">${x}</span>`).join("<b>·</b>")}</p></div><div class="in-bar"><i></i></div><button type="button" class="in-skip">Saltar</button>`;
    document.body.appendChild(d);
    document.body.classList.add("intro-on");
    let fin = () => {
      if (!d.parentNode || d.classList.contains("fuera")) return;
      d.classList.add("fuera");
      document.body.classList.remove("intro-on");
      $("login").classList.add("login-in");
      setTimeout(() => d.remove(), 600);
      setTimeout(() => $("login").classList.remove("login-in"), 1400);
      if (despues) setTimeout(despues, 300);
    };
    d.addEventListener("click", fin);
    setTimeout(fin, corta ? 1300 : 3700);
    return true;
  }
  db.auth.onAuthStateChange((event, session) => {
    if (PUB || EQ || PF || AN) return;
    if (event === "PASSWORD_RECOVERY") recovering = true;
    if (session) sesGuarda(session);
    if (session && recovering) {
      $("login").classList.remove("hidden");
      $("app").classList.add("hidden");
      if (amode !== "newpass") setAm("newpass");
      return;
    }
    if (session) {
      let volvio = sesPerdida;
      sesPerdida = false;
      clearTimeout(sesTimer);
      sesTimer = null;
      sesAviso(false);
      let first =
        curUser !== session.user.id || !appCargada || (!volvio && $("app").classList.contains("hidden"));
      useUser(session.user);
      /* No esperar aquí: dentro de este aviso Supabase mantiene un bloqueo y cualquier consulta quedaría colgada */
      if (first) setTimeout(enterApp, 0);
      else if (volvio)
        setTimeout(() => {
          /* Vuelve la conexión: se guarda lo que se apuntó sin cobertura en el directo */
          let x = state.live && liveRows[state.live];
          if (x) liveSave(x, () => liveMatch(x, null, 0));
        }, 0);
    } else {
      let copia = sesCopia();
      if (!saliendo && copia && (!curUser || curUser === copia.uid)) {
        if (!curUser) curUser = copia.uid;
        sesSinConexion();
      } else {
        sesPerdida = false;
        sesAviso(false);
        sesGuarda(null);
        salirDeVerdad();
      }
    }
  });
  const APP_VERSION =
    (document.querySelector('meta[name="app-version"]') || {}).content || "0";
  let lastCheck = 0;
  function showUpdate(v, notas) {
    if ($("upd")) return;
    let d = document.createElement("div");
    d.id = "upd";
    d.setAttribute("role", "status");
    let sp = document.createElement("span");
    let t = document.createElement("b");
    t.textContent = "Hay una versión nueva de Mi Fútbol JV32.";
    sp.appendChild(t);
    if (notas) {
      let n = document.createElement("small");
      n.textContent = notas;
      sp.appendChild(n);
    }
    let bt = document.createElement("button");
    bt.type = "button";
    bt.textContent = "Actualizar";
    bt.onclick = async () => {
      if (!leaveDraft()) return;
      bt.disabled = true;
      bt.textContent = "Actualizando…";
      /* Borra las copias guardadas para que se descargue todo de nuevo */
      try {
        const ks = await caches.keys();
        await Promise.all(ks.map((k) => caches.delete(k)));
      } catch (e) {}
      try {
        const rs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(rs.map((r) => r.update().catch(() => {})));
      } catch (e) {}
      location.replace(location.pathname + "?v=" + encodeURIComponent(v));
    };
    d.append(sp, bt);
    document.body.appendChild(d);
  }
  async function checkUpdate(force) {
    try {
      if (!force && Date.now() - lastCheck < 300000) return;
      lastCheck = Date.now();
      let r = await fetch("version.json?_=" + Date.now(), {
        cache: "no-store",
      });
      if (!r.ok) return;
      let j = await r.json();
      if (j && j.version && j.version !== APP_VERSION)
        showUpdate(j.version, j.notas);
    } catch (e) {}
  }
  /* Al abrir la app ya actualizada (sin pasar por el botón «Actualizar») se enseña
     un momento «Actualizando…» para que se note que hay versión nueva.
     Quien la abre por primera vez no lo ve. */
  const VER_KEY = "mf_version_abierta";
  function actualizaRevisa() {
    let antes;
    try {
      antes =
        localStorage.getItem(VER_KEY) ||
        localStorage.getItem("mf_novedades_visto");
      localStorage.setItem(VER_KEY, APP_VERSION);
    } catch (e) {
      return;
    }
    if (!antes || antes === APP_VERSION) return;
    if (navigator.webdriver && !window.__probarActualiza) return;
    let d = document.createElement("div");
    d.id = "actu";
    d.setAttribute("role", "status");
    d.innerHTML = `<div class="actu-box"><b>Actualizando Mi Fútbol JV32…</b><div class="actu-bar"><i></i></div><small>Versión ${esc(antes)} → ${esc(APP_VERSION)}</small></div>`;
    document.body.appendChild(d);
    setTimeout(() => {
      d.querySelector("b").textContent = "¡App actualizada!";
      d.querySelector("small").textContent =
        "Ya tienes la versión " + APP_VERSION + ". Sigo mejorando la app cada semana.";
      d.classList.add("ok");
    }, 1800);
    setTimeout(() => {
      d.classList.add("fuera");
      setTimeout(() => d.remove(), 400);
    }, 3600);
    d.addEventListener("click", () => d.remove());
  }
  if (!introPlay(actualizaRevisa)) actualizaRevisa();
  setTimeout(() => checkUpdate(true), 2500);
  setInterval(() => checkUpdate(false), 600000);
  window.addEventListener("focus", () => checkUpdate(false));
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") checkUpdate(false);
  });
  db.auth.getSession();
  if (
    ("serviceWorker" in navigator && location.protocol === "https:") ||
    ("serviceWorker" in navigator && location.hostname === "localhost")
  ) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("sw.js").catch(() => {});
    });
  }
})();
