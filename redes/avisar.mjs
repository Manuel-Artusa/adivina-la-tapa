// Avisos diarios: manda una notificación a cada navegador que la aceptó ("🎸 Ya están los desafíos de hoy").
// La primera vez genera las claves de envío (VAPID) y las guarda en Supabase (avisos_config); la página pide la pública.
// Borra las suscripciones que ya no existen (el navegador responde 404 o 410).
//   SUPA_URL=... SUPABASE_SERVICE_KEY=... node redes/avisar.mjs        (SOLO_CLAVES=1: solo crea las claves)
import webpush from "web-push";

const SUPA = (process.env.SUPA_URL || "").replace(/\/+$/, ""), SERVICIO = process.env.SUPABASE_SERVICE_KEY || "";
if (!SUPA || !SERVICIO) { console.error("Faltan SUPA_URL o SUPABASE_SERVICE_KEY"); process.exit(1) }
const H = { apikey: SERVICIO, Authorization: `Bearer ${SERVICIO}`, "Content-Type": "application/json" };
const api = async (ruta, op = {}) => { const r = await fetch(`${SUPA}/rest/v1/${ruta}`, { ...op, headers: { ...H, ...(op.headers || {}) } }); if (!r.ok) throw new Error(`${ruta}: ${r.status} ${await r.text()}`); const t = await r.text(); return t ? JSON.parse(t) : null };

const leer = async k => ((await api(`avisos_config?clave=eq.${k}&select=valor`))[0] || {}).valor;
let pub = await leer("vapid_publica"), priv = await leer("vapid_privada");
if (!pub || !priv) {
  const k = webpush.generateVAPIDKeys(); pub = k.publicKey; priv = k.privateKey;
  await api("avisos_config", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify([{ clave: "vapid_publica", valor: pub }, { clave: "vapid_privada", valor: priv }]) });
  console.log("🔑 Generé las claves de envío y las guardé en Supabase");
}
if (process.env.SOLO_CLAVES === "1") { console.log("Listo (solo claves)"); process.exit(0) }
webpush.setVapidDetails("https://juegosrock.com.ar", pub, priv);

const hoy = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }).format(new Date());
const n = Math.round((Date.parse(hoy) - Date.parse("2026-10-07")) / 864e5) + 1;
const domingo = new Date(hoy + "T12:00:00Z").getUTCDay() === 0;
const aviso = JSON.stringify({
  titulo: `🎸 Juegos Rock #${n}`,
  texto: domingo ? "Ya están los desafíos de hoy. Último día del torneo de la semana: ¡a sumar!" : "Ya están los desafíos de hoy. ¡Que no se corte la racha!",
  url: "/?utm_source=aviso&utm_campaign=diario", tag: `dia-${hoy}`,
});

let subs = [], desde = 0;
for (;;) { const p = await api(`push_suscripciones?select=endpoint,p256dh,auth&order=creado.asc&offset=${desde}&limit=1000`); subs = subs.concat(p); if (p.length < 1000) break; desde += 1000 }
let ok = 0, borradas = 0, fallas = 0;
for (let i = 0; i < subs.length; i += 20) {
  await Promise.all(subs.slice(i, i + 20).map(async s => {
    try { await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, aviso, { TTL: 8 * 3600, urgency: "normal", topic: "desafio-del-dia" }); ok++ }
    catch (e) {
      if (e.statusCode === 404 || e.statusCode === 410) { await api(`push_suscripciones?endpoint=eq.${encodeURIComponent(s.endpoint)}`, { method: "DELETE" }).catch(() => {}); borradas++ }
      else { fallas++; console.log("  falló:", e.statusCode || "", String(e.body || e.message).slice(0, 120)) }
    }
  }));
}
console.log(`📬 Avisos del #${n}: ${ok} enviados, ${borradas} suscripciones viejas borradas, ${fallas} fallas (de ${subs.length})`);
