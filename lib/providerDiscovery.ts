/**
 * Descubrimiento de proveedores desde vidsrc.win.
 *
 * Su SPA lleva la lista de fuentes incrustada en el bundle de JS. El nombre del
 * bundle trae un hash que cambia en cada despliegue suyo, asi que hay que
 * resolverlo desde el HTML en vez de apuntar a una URL fija.
 */

const SOURCE_NAME = "vidsrc.win";
const HOME = "https://vidsrc.win/";

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

export type DiscoveredProvider = {
  name: string;
  base: string;
  movieTemplate: string;
  tvTemplate: string;
  source: string;
};

/**
 * Sus plantillas usan ${i} para la base y ${f} para el id.
 *
 * OJO: ${r} significa cosas distintas segun la funcion. En la de series es la
 * temporada, pero en la de peliculas es una constante suya con parametros
 * extra. Tratarlos igual metia un "1" pegado al id (imdb=272051) y rompia al
 * proveedor sin que se notara.
 */
function normalizeTemplate(raw: string, kind: "movie" | "tv") {
  let out = raw.replaceAll("${i}", "{base}");

  // Algunos piden id de IMDB (tt1375666), no de TMDB.
  const wantsImdb = /imdb=\$\{f\}/.test(out) || /imdb_id=\$\{f\}/.test(out);
  out = out.replaceAll("${f}", wantsImdb ? "{imdb}" : "{id}");

  if (kind === "tv") {
    out = out.replaceAll("${o+1}", "{episode}");
    out = out.replaceAll("${r}", "{season}").replaceAll("${o}", "{episode}");
  } else {
    // En peliculas no hay temporada ni episodio: lo que quede sobra.
    out = out.replaceAll("${r}", "").replaceAll("${o}", "");
  }

  // Traen el poster de OTRA pelicula hardcodeado en la plantilla; mandarlo
  // seria simplemente incorrecto.
  out = out.replace(/[?&]poster=[^&]*/g, "");

  return out;
}

async function fetchText(url: string, referer?: string) {
  const res = await fetch(url, {
    headers: { "User-Agent": UA, ...(referer ? { Referer: referer } : {}) },
    signal: AbortSignal.timeout(20000),
  });

  if (!res.ok) throw new Error(`${url} -> HTTP ${res.status}`);

  return res.text();
}

export async function discoverProviders(): Promise<DiscoveredProvider[]> {
  const html = await fetchText(HOME);

  // El bundle principal es el unico /assets/index-*.js; los demas scripts de
  // la pagina son redes de anuncios y no nos interesan.
  const match = html.match(/\/assets\/index-[A-Za-z0-9_-]+\.js/);
  if (!match) throw new Error("no se encontro el bundle en el HTML");

  const bundle = await fetchText(new URL(match[0], HOME).href, HOME);

  // Lista de fuentes: {name:"...",url:"..."}
  const sources: { name: string; base: string }[] = [];
  const seen = new Set<string>();

  for (const m of bundle.matchAll(/\{name:"([^"]+)",url:"(https?:\/\/[^"]+)"\}/g)) {
    const [, name, base] = m;
    if (seen.has(name)) continue;
    seen.add(name);
    sources.push({ name, base });
  }

  if (sources.length === 0) throw new Error("bundle sin fuentes reconocibles");

  // Plantillas por proveedor: case"Nombre":return`...`
  const movieTemplates = new Map<string, string>();
  const tvTemplates = new Map<string, string>();

  for (const m of bundle.matchAll(/case"([^"]+)":return`([^`]+)`/g)) {
    const [, name, tmpl] = m;
    const isTv = /\/tv\/|season|\/serie|\$\{o\}/.test(tmpl);
    const target = isTv ? tvTemplates : movieTemplates;

    // Nos quedamos con la primera de cada tipo: las siguientes suelen ser
    // variantes internas suyas.
    if (!target.has(name)) target.set(name, normalizeTemplate(tmpl, isTv ? "tv" : "movie"));
  }

  // Los que no traen caso propio usan el formato estandar, que es el mismo que
  // veniamos usando a mano.
  const DEFAULT_MOVIE = "{base}/movie/{id}";
  const DEFAULT_TV = "{base}/tv/{id}/{season}/{episode}";

  return sources.map((s) => ({
    name: s.name,
    base: s.base,
    movieTemplate: movieTemplates.get(s.name) ?? DEFAULT_MOVIE,
    tvTemplate: tvTemplates.get(s.name) ?? DEFAULT_TV,
    source: SOURCE_NAME,
  }));
}
