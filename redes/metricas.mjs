// Métricas de Instagram: qué publicaciones funcionaron mejor (alcance, vistas, interacciones), para elegir qué promocionar.
// Lee el token de Instagram de Supabase (tabla redes, clave ig_token) o del secreto IG_TOKEN. Nunca lo muestra.
//   SUPA_URL=... SUPABASE_SERVICE_KEY=... node redes/metricas.mjs
const SUPA = (process.env.SUPA_URL || "").replace(/\/+$/, ""), SERVICIO = process.env.SUPABASE_SERVICE_KEY || "";
const IG = "https://graph.instagram.com/v25.0";
async function token() {
  if (SUPA && SERVICIO) { const r = await fetch(`${SUPA}/rest/v1/redes?clave=eq.ig_token&select=valor`, { headers: { apikey: SERVICIO, Authorization: `Bearer ${SERVICIO}` } });
    if (r.ok) { const v = ((await r.json())[0] || {}).valor; if (v) return v } }
  if (process.env.IG_TOKEN) return process.env.IG_TOKEN;
  throw new Error("No hay token de Instagram");
}
const T = await token();
const get = async (ruta, params = {}) => { const r = await fetch(`${IG}/${ruta}?${new URLSearchParams({ ...params, access_token: T })}`); const j = await r.json().catch(() => ({})); if (!r.ok || j.error) throw new Error((j.error && j.error.message) || r.status); return j };

const yo = await get("me", { fields: "username,followers_count,media_count" });
let media = [], url = null, pag = await get("me/media", { fields: "id,caption,media_type,media_product_type,timestamp,like_count,comments_count,permalink", limit: "50" });
for (;;) { media = media.concat(pag.data || []); if (media.length >= Number(process.env.CUANTAS || 150) || !pag.paging || !pag.paging.next) break; pag = await (await fetch(pag.paging.next)).json() }

const METRICAS = ["reach", "views", "saved", "shares", "total_interactions"];
async function insights(m) {
  const out = {};
  try { const j = await get(`${m.id}/insights`, { metric: METRICAS.join(",") }); for (const x of j.data || []) out[x.name] = x.values ? x.values[0].value : x.total_value?.value }
  catch (e) { for (const met of METRICAS) { try { const j = await get(`${m.id}/insights`, { metric: met }); for (const x of j.data || []) out[x.name] = x.values ? x.values[0].value : x.total_value?.value } catch (e2) {} } }
  return out;
}
const filas = [];
for (let i = 0; i < media.length; i += 8) {
  const lote = media.slice(i, i + 8);
  const res = await Promise.all(lote.map(insights));
  lote.forEach((m, k) => filas.push({ ...m, ...res[k] }));
}
const tipo = m => m.media_product_type === "REELS" ? "reel" : m.media_type === "CAROUSEL_ALBUM" ? "carrusel" : m.media_product_type === "STORY" ? "historia" : "foto";
const titulo = m => (m.caption || "").split("\n")[0].replace(/\s+/g, " ").slice(0, 70);
const n = v => v == null ? "—" : String(v);
const linea = m => `${m.timestamp.slice(0, 10)} | ${tipo(m).padEnd(8)} | alcance ${n(m.reach).padStart(5)} | vistas ${n(m.views).padStart(6)} | ❤ ${n(m.like_count).padStart(4)} | 💬 ${n(m.comments_count).padStart(3)} | 🔖 ${n(m.saved).padStart(3)} | ↗ ${n(m.shares).padStart(3)} | ${titulo(m)}`;

console.log(`@${yo.username} · ${yo.followers_count} seguidores · ${yo.media_count} publicaciones · analizadas ${filas.length} (desde ${filas.at(-1)?.timestamp.slice(0, 10)})\n`);
const por = k => filas.filter(m => m[k] != null).sort((a, b) => b[k] - a[k]);
console.log("== Top 15 por alcance (cuentas distintas que la vieron) =="); por("reach").slice(0, 15).forEach(m => console.log(linea(m)));
console.log("\n== Top 10 reels por vistas =="); por("views").filter(m => tipo(m) === "reel").slice(0, 10).forEach(m => console.log(linea(m)));
console.log("\n== Top 10 por interacción (me gusta + comentarios + guardados + compartidos) =="); filas.slice().sort((a, b) => (b.total_interactions ?? 0) - (a.total_interactions ?? 0)).slice(0, 10).forEach(m => console.log(linea(m)));
// promedio por formato y por juego (lo que va antes de ":" o "|" en la primera línea)
const grupo = f => { const g = {}; for (const m of filas) { const k = f(m); (g[k] = g[k] || []).push(m) } return Object.entries(g).map(([k, l]) => [k, l.length, Math.round(l.reduce((a, m) => a + (m.reach || 0), 0) / l.length), Math.round(l.reduce((a, m) => a + (m.total_interactions || 0), 0) / l.length)]).sort((a, b) => b[2] - a[2]) };
console.log("\n== Promedio por formato ==");
grupo(tipo).forEach(([k, c, r, i]) => console.log(`${k.padEnd(10)} ${String(c).padStart(3)} publicaciones · alcance promedio ${r} · interacciones promedio ${i}`));
console.log("\n== Promedio por tema (reels y posts) ==");
grupo(m => titulo(m).split(/[|:]/)[0].replace(/^[^\p{L}¿¡#]+/u, "").trim().slice(0, 32) || "(sin texto)").filter(x => x[1] >= 2).slice(0, 20)
  .forEach(([k, c, r, i]) => console.log(`${k.padEnd(34)} ${String(c).padStart(3)} · alcance prom. ${String(r).padStart(5)} · interacc. prom. ${i}`));
