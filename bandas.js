// Páginas por banda para Google: /banda/<nombre>/ con la discografía (tapas, años y temas), un minijuego
// "¿De qué disco es esta tapa?" con esa banda y links a otras bandas. Más el índice /bandas/.
// Lo llama build.js al publicar. Los datos salen del catálogo del juego (DISCOS en index.html) y de discos.json.
const fs = require("fs");
const path = require("path");

const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const slug = b => String(b).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim().replace(/ /g, "-");
const json = x => JSON.stringify(x).replace(/</g, "\\u003c");

// Saca un literal ([...] o {...}) de index.html por el nombre de la constante, respetando strings y comentarios
function literal(src, nombre) {
  const m = src.match(new RegExp(`const\\s+${nombre}\\s*=\\s*`)); if (!m) return null;
  let i = m.index + m[0].length; const ini = i, abre = src[i], cierra = abre === "[" ? "]" : "}"; let nivel = 0;
  for (; i < src.length; i++) {
    const c = src[i];
    if (c === '"' || c === "'" || c === "`") { const q = c; i++; while (i < src.length && src[i] !== q) { if (src[i] === "\\") i++; i++ } continue }
    if (c === "/" && src[i + 1] === "/") { while (i < src.length && src[i] !== "\n") i++; continue }
    if (c === "/" && src[i + 1] === "*") { i = src.indexOf("*/", i + 2) + 1; continue }
    if (c === abre) nivel++;
    else if (c === cierra && --nivel === 0) return (new Function(`return ${src.slice(ini, i + 1)}`))();
  }
  return null;
}

// "Tema (Remasterizado 2019)" → "Tema"
const limpiar = t => String(t).replace(/\s*[\(\[][^\)\]]*(remaster|remasteriz|en vivo|live|versi[oó]n|bonus|demo|edit|mono|stereo|reedici)[^\)\]]*[\)\]]/gi, "")
  .replace(/\s+-\s+(remaster|remasteriz|en vivo|live|versi[oó]n).*$/i, "").trim();
const tapaChica = u => String(u || "").replace(/\/\d+x\d+bb\.(jpg|png)$/, "/300x300bb.$1");

// cómo más se los busca
const ALIAS = { "Patricio Rey y sus Redonditos de Ricota": "Los Redondos", "Los Fabulosos Cadillacs": "Los Cadillacs", "Andrés Calamaro": "Calamaro", "Luis Alberto Spinetta": "El Flaco Spinetta" };
const PAIS = { AR: ["argentina", "argentino"], UY: ["uruguaya", "uruguayo"] };

module.exports = function armarBandas({ base, sitio, hoy, goat, clarity, adsense = "" }) {
  const src = fs.readFileSync("index.html", "utf8");
  const DISCOS = literal(src, "DISCOS") || [], MANUAL = literal(src, "BANDAS_MANUAL") || {}, FIX = literal(src, "BANDAS_FIX") || {};
  let cat = { discos: {}, bandas: {} }; try { cat = JSON.parse(fs.readFileSync("discos.json", "utf8")) } catch (e) {}

  // bandas de rock nacional (y uruguayas) con sus discos vigentes hoy, con tapa
  const por = {};
  for (const d of DISCOS) {
    const [banda, disco, anio, tipo, desde, hasta] = d;
    if (!disco || tipo !== "nac" || (desde && hoy < desde) || (hasta && hoy >= hasta)) continue;
    const v = cat.discos[banda + "|" + disco]; if (!v || !v.url) continue;
    const temas = (v.temas || []).map(t => limpiar(t[0])).filter(Boolean);
    (por[banda] = por[banda] || []).push({ disco, anio: +anio, tapa: tapaChica(v.url), temas: [...new Set(temas)] });
  }
  const bandas = Object.keys(por).filter(b => por[b].length >= 2).sort((a, b) => a.localeCompare(b, "es"));
  for (const b of bandas) por[b].sort((x, y) => x.anio - y.anio || x.disco.localeCompare(y.disco, "es"));
  const datos = b => ({ ...(cat.bandas[b] || {}), ...(MANUAL[b] || {}), ...((FIX[b] || {}).datos || {}) });
  // solistas: MusicBrainz trae el año de nacimiento; si no hay uno corregido a mano (BANDAS_FIX/BANDAS_MANUAL), va el de su primer disco
const inicioDe = b => { const d = datos(b), corregido = ((FIX[b] || {}).datos || {}).inicio || (MANUAL[b] || {}).inicio;
    const solista = d.tipo === "solista" || d.tipo === "Person"; return +(solista && !corregido ? por[b][0].anio : d.inicio) || por[b][0].anio };
  const logo = b => fs.existsSync(path.join("logos", slug(b) + ".png")) ? `/logos/${slug(b)}.png` : null;

  const head = (titulo, desc, url, img, extra = "") => `<!doctype html>
<html lang="es-AR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(titulo)}</title><meta name="description" content="${esc(desc)}"><link rel="canonical" href="${esc(url)}">
<meta property="og:title" content="${esc(titulo)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:type" content="website">
<meta property="og:url" content="${esc(url)}"><meta property="og:image" content="${esc(img || sitio + "/og.png")}"><meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/favicon.ico"><link rel="icon" type="image/png" sizes="192x192" href="/favicon-192.png"><link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Bowlby+One&family=Archivo:wght@400;600;800&family=JetBrains+Mono:wght@500&display=swap">
${goat ? `<script data-goatcounter="https://${goat}.goatcounter.com/count" async src="https://gc.zgo.at/count.js"></script>` : ""}
${clarity ? `<script>(function(c,l,a,r,i,t,y){c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y)})(window,document,"clarity","script","${clarity}");clarity("set","pantalla","bandas");</script>` : ""}${adsense}
<style>
:root{--papel:#f1c232;--tinta:#141210;--rojo:#d7262e;--crema:#fff6dc;--sombra:#8a6d12;--ok:#1f7a3a;--display:"Bowlby One",Impact,"Arial Black",sans-serif;--body:"Archivo","Helvetica Neue",Arial,sans-serif;--mono:"JetBrains Mono",ui-monospace,Menlo,monospace}
*{box-sizing:border-box}html,body{margin:0}
body{background:var(--papel);color:var(--tinta);font:16px/1.5 var(--body);background-image:radial-gradient(rgba(20,18,16,.07) 1px,transparent 1.2px);background-size:6px 6px}
main{max-width:900px;margin:0 auto;padding:20px 16px 60px;display:flex;flex-direction:column;gap:22px}
a{color:var(--rojo)}
.marca{font:400 1.6rem/0.9 var(--display);text-decoration:none;color:var(--tinta)}.marca span{color:var(--rojo);display:block}
.migas{font:500 .8rem var(--mono);color:var(--sombra)}.migas a{color:var(--sombra)}
h1{font:400 clamp(2rem,7vw,3rem)/1 var(--display);margin:0}
h2{font:400 1.5rem/1.1 var(--display);margin:0 0 12px}
.intro{font-size:1.08rem;max-width:720px;margin:0}
.caja{background:var(--crema);border:3px solid var(--tinta);box-shadow:6px 6px 0 var(--tinta);padding:18px}
.btn{display:inline-block;font:400 1.05rem var(--display);padding:10px 20px;background:var(--rojo);color:var(--crema);border:3px solid var(--tinta);box-shadow:4px 4px 0 var(--tinta);text-decoration:none;cursor:pointer}
.btn.sec{background:var(--crema);color:var(--tinta)}
.discos{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:16px;padding:0;margin:0;list-style:none}
.disco{background:var(--crema);border:3px solid var(--tinta);box-shadow:4px 4px 0 var(--tinta);display:flex;flex-direction:column}
.disco img{width:100%;height:auto;aspect-ratio:1;object-fit:cover;display:block;border-bottom:3px solid var(--tinta);background:#ddd}
.disco h3{font:800 .98rem/1.2 var(--body);margin:8px 10px 0}.disco .anio{font:500 .8rem var(--mono);color:var(--rojo);margin:2px 10px 8px}
.disco details{margin:0 10px 10px;font-size:.85rem}.disco summary{cursor:pointer;font-weight:600}.disco ol{margin:6px 0 0;padding-left:20px}
.juego{display:grid;grid-template-columns:minmax(0,260px) 1fr;gap:18px;align-items:start}
.juego .tapa{width:100%;aspect-ratio:1;border:3px solid var(--tinta);overflow:hidden;background:#222}
.juego .tapa img{width:100%;height:100%;object-fit:cover;display:block;filter:blur(18px);transform:scale(1.08);opacity:0}
.juego .tapa img.lista{opacity:1}
.juego .tapa img.ver{filter:none;transform:none;transition:filter .5s,transform .5s}
.ops{display:grid;gap:8px}.ops button{font:600 1rem var(--body);text-align:left;padding:10px 12px;background:#fff;border:3px solid var(--tinta);box-shadow:3px 3px 0 var(--tinta);cursor:pointer;color:var(--tinta)}
.ops button.bien{background:#cfe9d4;border-color:var(--ok)}.ops button.mal{background:#f8d0d0;border-color:var(--rojo)}
.marcador{font:500 .85rem var(--mono);margin:0 0 8px}.msg{font-weight:800;min-height:1.4em;margin:8px 0}
.otras{display:flex;flex-wrap:wrap;gap:8px}.otras a{background:var(--crema);border:2px solid var(--tinta);padding:6px 10px;text-decoration:none;color:var(--tinta);font-weight:600}
.lista{columns:3 220px;gap:18px;padding:0;list-style:none;margin:0}.lista li{break-inside:avoid;margin:0 0 8px}.lista a{font-weight:800;color:var(--tinta)}.lista small{display:block;color:var(--sombra);font:500 .75rem var(--mono)}
.jugar{display:flex;flex-wrap:wrap;gap:12px;align-items:center}
footer{font-size:.8rem;color:var(--sombra);text-align:center}
@media (max-width:640px){.juego{grid-template-columns:1fr}.juego .tapa{max-width:280px;margin:0 auto}.discos{grid-template-columns:repeat(2,1fr);gap:12px}}
</style>${extra}</head><body><main>
<a class="marca" href="/">Juegos<span>Rock</span></a>`;
  const pie = `<footer>Juegos Rock · juegos de rock nacional gratis, con un desafío nuevo cada día. Tapas y temas vía la API pública de iTunes.</footer></main></body></html>`;
  const jugar = `<section class="caja"><h2>Jugá a los juegos de rock nacional</h2><p>Todos los días hay desafíos nuevos, iguales para todos, con ranking: adiviná la tapa pixelada, el tema en 1 segundo, ordená la discografía y más.</p>
<div class="jugar"><a class="btn" href="/">Jugar gratis</a><a class="btn sec" href="/ordena-la-discografia/">Ordená la discografía</a><a class="btn sec" href="/tapa-del-dia/">Tapa del día</a></div></section>`;

  let n = 0;
  for (const b of bandas) {
    const ds = por[b], D = datos(b), s = slug(b), url = `${sitio}/banda/${s}/`, ini = inicioDe(b);
    const [paisF, paisM] = PAIS[D.pais] || PAIS.AR, solista = D.tipo === "solista" || D.tipo === "Person";
    const hasta = D.sigue === false && D.hasta ? String(D.hasta).slice(0, 4) : null;
    const primero = ds[0], ultimo = ds[ds.length - 1], nTemas = ds.reduce((a, d) => a + d.temas.length, 0);
    const al = ALIAS[b] ? ` (${ALIAS[b]})` : "", quien = solista ? `${b}${al} es solista de rock ${paisM}` : `${b}${al} es una banda de rock ${paisF}`;
    const tiempo = hasta ? `que hizo su camino entre ${ini} y ${hasta}` : `que arrancó en ${ini}`;
    const intro = `${quien} ${tiempo}. Acá están sus ${ds.length} discos de estudio, desde «${primero.disco}» (${primero.anio}) hasta «${ultimo.disco}» (${ultimo.anio})` +
      (nTemas ? `, con la lista de temas de cada uno` : "") + `. Y abajo, un juego para ver cuántas tapas de ${b} reconocés.`;
    const titulo = `${ALIAS[b] && ALIAS[b].length < b.length ? ALIAS[b] : b}: discografía, tapas y temas${ALIAS[b] && ALIAS[b].length < b.length ? ` (${b})` : ""} | Juegos Rock`;
    const desc = `Discografía de ${b}${al}: ${ds.length} discos de estudio con tapa, año y temas, de ${primero.anio} a ${ultimo.anio}. Jugá a adivinar sus tapas y otros juegos de rock nacional.`;
    // otras bandas: las que arrancaron más cerca en el tiempo
    const otras = bandas.filter(x => x !== b).sort((x, y) => Math.abs(inicioDe(x) - ini) - Math.abs(inicioDe(y) - ini) || x.localeCompare(y, "es")).slice(0, 10);
    const ld = [
      { "@context": "https://schema.org", "@type": "MusicGroup", name: b, url, genre: "Rock", foundingDate: String(ini), ...(logo(b) ? { logo: sitio + logo(b) } : {}),
        foundingLocation: { "@type": "Country", name: D.pais === "UY" ? "Uruguay" : "Argentina" },
        album: ds.map(d => ({ "@type": "MusicAlbum", name: d.disco, datePublished: String(d.anio), image: d.tapa, byArtist: { "@type": "MusicGroup", name: b }, ...(d.temas.length ? { numTracks: d.temas.length } : {}) })) },
      { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [
        { "@type": "ListItem", position: 1, name: "Juegos Rock", item: sitio + "/" },
        { "@type": "ListItem", position: 2, name: "Bandas", item: sitio + "/bandas/" },
        { "@type": "ListItem", position: 3, name: b, item: url }] }];
    const juego = ds.length >= 3 ? `<section class="caja" id="juego"><h2>¿De qué disco de ${esc(b)} es esta tapa?</h2>
<div class="juego"><div class="tapa"><img id="j-img" alt="Tapa borrosa de un disco de ${esc(b)}"></div>
<div><p class="marcador" id="j-marcador">Aciertos: 0 de 0</p><div class="ops" id="j-ops"></div><p class="msg" id="j-msg" aria-live="polite"></p><button class="btn" id="j-sig" type="button" hidden>Otra tapa</button></div></div></section>
<script>(function(){const D=${json(ds.map(d => [d.disco, d.anio, d.tapa]))};let ok=0,tot=0,ult=-1;const $=i=>document.getElementById(i);
const mez=a=>{a=a.slice();for(let i=a.length-1;i>0;i--){const j=Math.random()*(i+1)|0;[a[i],a[j]]=[a[j],a[i]]}return a};
function nueva(){let i;do{i=Math.random()*D.length|0}while(D.length>1&&i===ult);ult=i;const d=D[i],img=$("j-img");img.className="";img.onload=()=>img.classList.add("lista");img.src=d[2];if(img.complete&&img.naturalWidth)img.classList.add("lista");
const ops=mez([d,...mez(D.filter(x=>x!==d)).slice(0,3)]);$("j-msg").textContent="";$("j-sig").hidden=true;
$("j-ops").innerHTML="";ops.forEach(o=>{const b=document.createElement("button");b.type="button";b.textContent=o[0];b.onclick=()=>{tot++;const bien=o===d;if(bien)ok++;
[...$("j-ops").children].forEach((x,k)=>{x.disabled=true;if(ops[k]===d)x.className="bien";else if(x===b)x.className="mal"});img.classList.add("ver");
$("j-msg").textContent=bien?"¡Bien! Es «"+d[0]+"» ("+d[1]+").":"Era «"+d[0]+"» ("+d[1]+").";$("j-marcador").textContent="Aciertos: "+ok+" de "+tot;$("j-sig").hidden=false};$("j-ops").appendChild(b)})}
$("j-sig").onclick=nueva;nueva()})();</script>` : "";
    const html = head(titulo, desc, url, ds[ds.length - 1].tapa, `\n<script type="application/ld+json">${json(ld[0])}</script>\n<script type="application/ld+json">${json(ld[1])}</script>`) + `
<nav class="migas" aria-label="Estás en"><a href="/">Juegos Rock</a> › <a href="/bandas/">Bandas</a> › ${esc(b)}</nav>
<header><h1>${esc(b)}: discografía</h1></header>
<p class="intro">${esc(intro)}</p>
${juego}
<section><h2>Discos de ${esc(b)}</h2><ol class="discos">${ds.map(d => `<li class="disco"><img src="${esc(d.tapa)}" alt="Tapa de ${esc(d.disco)}, de ${esc(b)} (${d.anio})" width="300" height="300" loading="lazy">
<h3>${esc(d.disco)}</h3><p class="anio">${d.anio}</p>${d.temas.length ? `<details><summary>${d.temas.length} temas</summary><ol>${d.temas.map(t => `<li>${esc(t)}</li>`).join("")}</ol></details>` : ""}</li>`).join("\n")}</ol></section>
${jugar}
<section><h2>Más bandas de rock</h2><div class="otras">${otras.map(x => `<a href="/banda/${slug(x)}/">${esc(x)}</a>`).join("")}<a href="/bandas/">Ver todas →</a></div></section>
` + pie;
    const dir = path.join("public", "banda", s); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, "index.html"), html); n++;
  }

  // índice de todas las bandas
  const urlI = `${sitio}/bandas/`;
  const ldI = { "@context": "https://schema.org", "@type": "ItemList", name: "Bandas de rock nacional", itemListElement: bandas.map((b, i) => ({ "@type": "ListItem", position: i + 1, name: b, url: `${sitio}/banda/${slug(b)}/` })) };
  const indice = head("Discografías de rock nacional: todas las bandas | Juegos Rock",
    `Las discografías de ${bandas.length} bandas y solistas de rock nacional, con tapas, años y temas de cada disco. Y juegos para ver cuánto sabés.`, urlI, null,
    `\n<script type="application/ld+json">${json(ldI)}</script>`) + `
<nav class="migas" aria-label="Estás en"><a href="/">Juegos Rock</a> › Bandas</nav>
<header><h1>Discografías de rock nacional</h1></header>
<p class="intro">${bandas.length} bandas y solistas de rock argentino y uruguayo, con todos sus discos de estudio: tapa, año y lista de temas. Elegí una y probá cuántas tapas reconocés.</p>
<ul class="lista">${bandas.map(b => `<li><a href="/banda/${slug(b)}/">${esc(b)}</a><small>${inicioDe(b)} · ${por[b].length} discos</small></li>`).join("")}</ul>
${jugar}
` + pie;
  fs.mkdirSync(path.join("public", "bandas"), { recursive: true }); fs.writeFileSync(path.join("public", "bandas", "index.html"), indice);
  return [urlI, ...bandas.map(b => `${sitio}/banda/${slug(b)}/`)].map((u, i) => ({ url: u, prioridad: i ? "0.6" : "0.7" }));
};
