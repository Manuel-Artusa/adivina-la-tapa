// Se corre en Cloudflare Pages (antes Render) al publicar. Arma la carpeta "public/" con la página lista:
// completa las claves de Supabase, la dirección del sitio y el contador de visitas
// desde las variables del hosting (Cloudflare Pages: Settings → Variables and Secrets), así nada de eso queda en GitHub.
// Además genera una página por juego (con su título, descripción y texto para Google),
// sitemap.xml y robots.txt.
//
// Variables:
//   SUPA_URL     URL del proyecto de Supabase
//   SUPA_KEY     clave pública (anon / publishable). Nunca la secret / service_role
//   SITE_URL     dirección del sitio, ej. https://juegosrock.com.ar (para Google y para compartir)
//   GOOGLE_ID    ID de cliente de Google (…apps.googleusercontent.com), para el botón de Google en la página (opcional)
//   GOATCOUNTER  código de GoatCounter, ej. juegosrock (opcional, para contar visitas)
//   CLARITY_ID   id de proyecto de Microsoft Clarity (opcional): mapas de calor y grabaciones de sesiones
//   ADSENSE_ID   id de editor de Google AdSense (por defecto el de Juegos Rock, es público): anuncios automáticos + ads.txt
//   ADS_SLOT_ABAJO / ADS_SLOT_COSTADO  ids de las unidades de anuncio fijas (abajo de todo / al costado en compus)
//   WEB3FORMS_KEY  clave de acceso de web3forms.com (opcional): manda por mail una copia de cada mensaje del buzón
const fs = require("fs");
const path = require("path");

const url = (process.env.SUPA_URL || "").trim();
const key = (process.env.SUPA_KEY || "").trim();
const sitio = (process.env.SITE_URL || process.env.RENDER_EXTERNAL_URL || "https://juegosrock.com.ar").trim().replace(/\/+$/, "");
const googleId = (process.env.GOOGLE_ID || "").trim().replace(/[^a-z0-9.\-]/gi, "");
const goat = (process.env.GOATCOUNTER || "").trim().replace(/[^a-z0-9-]/gi, "");

if (!url || !key) console.warn("Aviso: faltan SUPA_URL o SUPA_KEY. El sitio se publica igual, pero sin top.");
if (!sitio) console.warn("Aviso: falta SITE_URL. La imagen al compartir y el sitemap pueden no andar bien.");

// Freno de seguridad: nunca publicar una clave secreta en la página
const esSecreta = /service_role|^sb_secret_/i.test(key) || (() => {
  try { return JSON.parse(Buffer.from(key.split(".")[1] || "", "base64").toString()).role === "service_role"; }
  catch { return false; }
})();
if (esSecreta) {
  console.error("ERROR: SUPA_KEY es una clave secreta (service_role / secret). Usá la clave pública: anon o publishable.");
  process.exit(1);
}

const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const seo = JSON.parse(fs.readFileSync("seo.json", "utf8"));
const hoy = new Date().toISOString().slice(0, 10);

fs.rmSync("public", { recursive: true, force: true });
fs.mkdirSync("public");

let base = fs.readFileSync("index.html", "utf8");
base = base.replace("__SUPA_URL__", url).replace("__SUPA_KEY__", key).replace("__GOOGLE_ID__", googleId);
// Web3Forms: copia por mail de los mensajes del buzón (opcional; la clave de acceso es pública por diseño)
base = base.replace("__W3F_KEY__", (process.env.WEB3FORMS_KEY || "").trim().replace(/[^a-z0-9-]/gi, ""));
base = base.split("__SITE_URL__").join(sitio);
// ¿De qué tema es?: el juego aparece (y suma al día) recién con 10 temas con frases en frases.json
let nFrases = 0;
try {
  const d = JSON.parse(fs.readFileSync("frases.json", "utf8"));
  // no cuentan los instrumentales (los que tienen como única frase "Instrumental")
  const instr = x => (Array.isArray(x.frases) ? x.frases : [x.frase]).every(f => String(f || "").toLowerCase().replace(/[^a-z]/g, "") === "instrumental");
  nFrases = (d.temas || d.frases || []).filter(x => x && x.tema && ((Array.isArray(x.frases) && x.frases.length) || x.frase) && !instr(x)).length;
} catch {}
const letraOn = nFrases >= 10;
base = base.replace("__LETRA_ON__", letraOn ? "1" : "0");
// Completá la letra (Los Piojos): aparece recién con 20 frases en frases-piojos.json
let nPiojos = 0;
try {
  const d = JSON.parse(fs.readFileSync("frases-piojos.json", "utf8"));
  nPiojos = (d.temas || []).reduce((n, x) => n + (x.frases || []).filter(f => /\[[^\]]+\]/.test(f)).length, 0);
} catch {}
const piojosOn = nPiojos >= 20;
base = base.replace("__PIOJOS_ON__", piojosOn ? "1" : "0");
if (!piojosOn) seo.piojos.noindex = true;
if (!letraOn) seo.letra.noindex = true;
// Microsoft Clarity (opcional): mapas de calor y grabaciones de sesiones, con los textos que escribe la gente tapados
const clarity = (process.env.CLARITY_ID || "zu0n8wezik").trim().replace(/[^a-z0-9]/gi, ""); // id del proyecto de Juegos Rock (es público: va en la página)
const analytics = (goat ? `<script data-goatcounter="https://${goat}.goatcounter.com/count" async src="https://gc.zgo.at/count.js"></script>` : "") +
  (clarity ? `\n<script>(function(c,l,a,r,i,t,y){c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y)})(window,document,"clarity","script","${clarity}");</script>` : "");
// Google AdSense (opcional): anuncios automáticos. El id de editor es público (va en la página y en ads.txt)
const adsNum = ((process.env.ADSENSE_ID || "pub-1462558179772825").match(/\d{10,20}/) || [""])[0];
const adsCli = adsNum ? "ca-pub-" + adsNum : "";
const adsense = adsCli ? `\n<meta name="google-adsense-account" content="${adsCli}">\n<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${adsCli}" crossorigin="anonymous"></script>` : "";
const SLOTS = { ADS_SLOT_ABAJO: "7645164950", ADS_SLOT_COSTADO: "6352264581" }; // unidades "Abajo" y "Costado" de Juegos Rock (son públicas)
const slot = v => ((process.env[v] || SLOTS[v] || "").match(/\d{6,}/) || [""])[0]; // ids de las unidades de anuncio (abajo de todo y al costado)
base = base.replace("__ADS_CLI__", adsCli).replace("__ADS_ABAJO__", slot("ADS_SLOT_ABAJO")).replace("__ADS_COSTADO__", slot("ADS_SLOT_COSTADO"));
// la protección de la página (CSP) tiene que dejar pasar a Google AdSense, si no los anuncios nunca cargan
if (adsCli) {
  const G = "https://*.googlesyndication.com https://*.doubleclick.net https://*.google.com https://*.google.com.ar https://*.googleadservices.com https://*.googletagservices.com https://*.gstatic.com https://*.adtrafficquality.google";
  base = base.replace("script-src 'self' 'unsafe-inline'", "script-src 'self' 'unsafe-inline' " + G)
    .replace("frame-src https://accounts.google.com/gsi/", "frame-src https://accounts.google.com/gsi/ " + G)
    .replace("connect-src 'self'", "connect-src 'self' " + G);
}
if (analytics || adsense) base = base.replace("<!--ANALYTICS-->", analytics + adsense);

// Texto visible por página (el mismo que arma la página al navegar)
function bloque(id) {
  const P = seo[id];
  let h = `<h2>${esc(P.h)}</h2>` + (P.texto || []).map(t => `<p>${esc(t)}</p>`).join("");
  if (P.faq) h += `<h3>Preguntas frecuentes</h3>` + P.faq.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join("");
  h += `<h3>Todos los juegos</h3><nav aria-label="Juegos">` +
    Object.entries(seo).filter(([k]) => !seo[k].noindex).map(([k, p]) => `<a href="${p.ruta}" data-ir="${k}">${k === "inicio" ? "Inicio" : esc(p.h.split(":")[0])}</a>`).join("") + `</nav>`;
  return h;
}

// Datos estructurados para Google
function jsonld(id) {
  const P = seo[id], urlPag = sitio + P.ruta, datos = [];
  if (id === "inicio") {
    datos.push({ "@context": "https://schema.org", "@type": "WebSite", name: "Juegos Rock", url: sitio + "/", inLanguage: "es-AR", description: P.descripcion });
    datos.push({ "@context": "https://schema.org", "@type": "Organization", name: "Juegos Rock", url: sitio + "/", logo: sitio + "/favicon-192.png",
      sameAs: ["https://www.instagram.com/juegosrock", "https://www.tiktok.com/@juegosrock", "https://www.threads.com/@juegosrock", "https://www.facebook.com/profile.php?id=61595449393905"] });
    datos.push({ "@context": "https://schema.org", "@type": "FAQPage",
      mainEntity: P.faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) });
    datos.push({ "@context": "https://schema.org", "@type": "ItemList", name: "Juegos de Juegos Rock",
      itemListElement: Object.entries(seo).filter(([k, p]) => !["inicio", "top"].includes(k) && !p.noindex)
        .map(([k, p], i) => ({ "@type": "ListItem", position: i + 1, name: p.h, url: sitio + p.ruta })) });
  } else {
    datos.push({ "@context": "https://schema.org", "@type": "WebApplication", name: P.h, url: urlPag, description: P.descripcion,
      applicationCategory: "GameApplication", operatingSystem: "Cualquiera (navegador web)", inLanguage: "es-AR",
      isAccessibleForFree: true, offers: { "@type": "Offer", price: "0", priceCurrency: "ARS" } });
    datos.push({ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [
      { "@type": "ListItem", position: 1, name: "Juegos Rock", item: sitio + "/" },
      { "@type": "ListItem", position: 2, name: P.h, item: urlPag }] });
  }
  return datos.map(d => `<script type="application/ld+json">${JSON.stringify(d)}</script>`).join("\n");
}

const datosNav = {};
for (const [k, p] of Object.entries(seo)) datosNav[k] = { titulo: p.titulo, descripcion: p.descripcion, h: p.h, texto: p.texto, faq: p.faq };

for (const [id, P] of Object.entries(seo)) {
  const urlPag = sitio + P.ruta;
  let html = base
    .replace(/<title>[^<]*<\/title>/, `<title>${esc(P.titulo)}</title>`)
    .replace(/(<meta name="description" content=")[^"]*(")/, `$1${esc(P.descripcion)}$2`)
    .replace(/(<meta property="og:title" content=")[^"]*(")/, `$1${esc(P.titulo)}$2`)
    .replace(/(<meta property="og:description" content=")[^"]*(")/, `$1${esc(P.descripcion)}$2`)
    .replace(/(<meta property="og:url" content=")[^"]*(")/, `$1${esc(urlPag)}$2`)
    .replace(/(<meta name="twitter:title" content=")[^"]*(")/, `$1${esc(P.titulo)}$2`)
    .replace(/(<meta name="twitter:description" content=")[^"]*(")/, `$1${esc(P.descripcion)}$2`)
    .replace(/(<link rel="canonical" href=")[^"]*(")/, `$1${esc(urlPag)}$2`)
    .replace("<!--SEO_TEXTO-->", bloque(id))
    .replace("<!--JSONLD-->",
      (P.noindex ? `<meta name="robots" content="noindex">\n` : "") +
      `<script>window.SEO_PAGINAS=${JSON.stringify(datosNav).replace(/</g, "\\u003c")}</script>\n` + jsonld(id));
  const dir = path.join("public", P.ruta);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "index.html"), html);
}

// Páginas por banda (/banda/<nombre>/) y el índice /bandas/: discografía, tapas, temas y un minijuego (ver bandas.js)
let paginasBandas = [];
try { paginasBandas = require("./bandas.js")({ base, sitio, hoy, goat, clarity, adsense }) } catch (e) { console.warn("Aviso: no se pudieron armar las páginas de bandas:", e.message) }

// Mapa del sitio y reglas para buscadores
const urls = Object.values(seo).filter(p => !p.noindex).map(p =>
  `  <url><loc>${sitio}${p.ruta}</loc><lastmod>${hoy}</lastmod><changefreq>daily</changefreq><priority>${p.ruta === "/" ? "1.0" : "0.8"}</priority></url>`)
  .concat(paginasBandas.map(b => `  <url><loc>${b.url}</loc><lastmod>${hoy}</lastmod><changefreq>weekly</changefreq><priority>${b.prioridad}</priority></url>`));
fs.writeFileSync("public/sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`);
if (adsNum) fs.writeFileSync("public/ads.txt", `google.com, pub-${adsNum}, DIRECT, f08c47fec0942fa0\n`);
fs.writeFileSync("public/robots.txt", `User-agent: *\nAllow: /\n\nSitemap: ${sitio}/sitemap.xml\n`);

// Cloudflare Pages: encabezados de seguridad (la protección de contenido, CSP, va adentro de la página) y página de "no existe"
// (sin 404.html, Cloudflare devolvería el inicio para cualquier dirección que no existe)
fs.writeFileSync("public/_headers", `/*
  X-Frame-Options: DENY
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()
  Strict-Transport-Security: max-age=31536000
/sw.js
  Cache-Control: no-cache
`);
fs.writeFileSync("public/404.html", `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Página no encontrada | Juegos Rock</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f1c232;color:#141210;font-family:Archivo,Arial,sans-serif;text-align:center;padding:24px}
h1{font-family:"Bowlby One",Impact,sans-serif;font-weight:400;font-size:2.4rem;margin:0 0 8px}a{display:inline-block;margin-top:18px;background:#d7262e;color:#fff;border:3px solid #141210;box-shadow:4px 4px 0 #141210;padding:12px 20px;font-weight:800;text-decoration:none}</style></head>
<body><main><h1>Esta página no existe</h1><p>Capaz el link estaba mal escrito. Los juegos siguen en el inicio.</p><a href="/">Ir a Juegos Rock</a></main></body></html>
`);

for (const f of ["favicon.ico", "favicon-96.png", "favicon-192.png", "og.png", "apple-touch-icon.png", "icon-192.png", "icon-512.png", "icon-maskable.png", "manifest.webmanifest", "sw.js", "discos.json", "datos.json", "piezas.json", "frases.json", "frases-piojos.json", "tema-dia.json", "coronita.png"]) {
  if (f === "discos.json" && fs.existsSync(f)) {
    // Más liviano para el celular: los links de los audios de 30 s (solo los usa "Adiviná el tema") van aparte,
    // un archivo por banda en audios/<banda>.json ({id del disco: [audio de cada tema]}); la página lo pide cuando lo necesita
    const d = JSON.parse(fs.readFileSync(f, "utf8")), audios = {};
    const slug = b => String(b).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim().replace(/ /g, "-");
    for (const [k, v] of Object.entries(d.discos || {})) {
      if (!v.temas || !v.temas.some(t => t[3])) continue;
      const s = slug(k.split("|")[0]);
      (audios[s] = audios[s] || {})[v.id] = v.temas.map(t => t[3] || "");
      v.temas = v.temas.map(t => t.slice(0, 3));
    }
    fs.mkdirSync("public/audios", { recursive: true });
    for (const [s, a] of Object.entries(audios)) fs.writeFileSync(`public/audios/${s}.json`, JSON.stringify(a));
    delete d.no_encontrados;
    fs.writeFileSync("public/" + f, JSON.stringify(d));
    continue;
  }
  if (fs.existsSync(f)) fs.copyFileSync(f, "public/" + f);
  else if (f === "discos.json") console.warn("Aviso: todavía no hay discos.json; el juego busca en iTunes en vivo.");
}

// Logos de las bandas (los baja la tarea "Armar discos.json"; los usa el Bingo rockero)
if (fs.existsSync("logos")) fs.cpSync("logos", "public/logos", { recursive: true });
// Temas de cada banda para el Ahorcado (los arma la misma tarea; así no depende de iTunes en el celular)
if (fs.existsSync("temas")) fs.cpSync("temas", "public/temas", { recursive: true });

// Archivos de verificación (TikTok, Google, etc.): todo lo de la carpeta "verificacion" va a la raíz del sitio
if (fs.existsSync("verificacion")) for (const f of fs.readdirSync("verificacion")) {
  if (fs.statSync(path.join("verificacion", f)).isFile()) fs.copyFileSync(path.join("verificacion", f), path.join("public", f));
}

// Páginas fijas (privacidad, términos y la vuelta del login de TikTok)
if (fs.existsSync("paginas")) for (const f of fs.readdirSync("paginas").filter(f => f.endsWith(".html"))) {
  const dir = path.join("public", f.replace(/\.html$/, ""));
  fs.mkdirSync(dir, { recursive: true });
  const pub = adsCli ? `<h2>Publicidad</h2>\n<p>Para sostener el sitio gratis mostramos anuncios de Google AdSense. Google y sus socios pueden usar cookies para mostrar anuncios según tus visitas a este y otros sitios. Podés desactivar los anuncios personalizados en <a href="https://adssettings.google.com">la configuración de anuncios de Google</a>. Más información en <a href="https://policies.google.com/technologies/ads?hl=es">cómo usa Google la información de los sitios que usan sus servicios</a>.</p>` : "";
  fs.writeFileSync(path.join(dir, "index.html"), fs.readFileSync(path.join("paginas", f), "utf8").replace("<!--PUBLICIDAD-->", pub));
}

console.log([
  `Listo: ${Object.keys(seo).length} páginas + ${paginasBandas.length} de bandas + sitemap.xml + robots.txt`,
  url && key ? "top activado" : "sin top",
  sitio ? "SITE_URL " + sitio : "sin SITE_URL",
  goat ? "contador de visitas activado" : "sin contador",
  clarity ? "Clarity activado" : "sin Clarity",
  adsNum ? "AdSense activado + ads.txt" : "sin AdSense",
  fs.existsSync("discos.json") ? "con discos.json" : "sin discos.json",
  `${nFrases} temas con frases (¿De qué tema es? ${letraOn ? "activado" : "oculto hasta tener 10"})`,
  `${nPiojos} frases de Los Piojos (Completá la letra ${piojosOn ? "activado" : "oculto hasta tener 20"})`,
].join(" · "));
