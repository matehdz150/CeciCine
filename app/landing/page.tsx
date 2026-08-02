import Link from "next/link";
import type { Metadata } from "next";
import { Bookmark, Captions, Gauge, Play, Search } from "lucide-react";
import { EMPTY_HOME, getHomeLists } from "@/lib/catalog";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Ceci+",
  description: "Películas y series, sin vueltas.",
};

/** Lo que de verdad diferencia a la app, en una linea cada uno. */
const FEATURES = [
  {
    icon: Play,
    title: "Empieza al instante",
    body: "Mientras lees la sinopsis, la película ya se está preparando. Le das a reproducir y arranca.",
  },
  {
    icon: Captions,
    title: "Subtítulos que cuadran",
    body: "Se descartan los que son de otro corte, y si uno falla se cambia solo al siguiente.",
  },
  {
    icon: Search,
    title: "Todo en un buscador",
    body: "Películas, series y personas mientras escribes. Con «/» desde cualquier pantalla.",
  },
  {
    icon: Bookmark,
    title: "Tu lista, en todos lados",
    body: "Lo que guardas y lo que estabas viendo te sigue de la compu al teléfono.",
  },
];

export default async function LandingPage() {
  // Carteles reales del catalogo. Sale gratis: es el mismo cache que usa el
  // inicio, asi que la landing no agrega ni una llamada a TMDB.
  const lists = await getHomeLists().catch(() => EMPTY_HOME);

  const posters = [...lists.trending, ...lists.popular]
    .filter((m) => m.poster_path)
    .slice(0, 14);

  return (
    <div className="min-h-screen bg-[#000000] text-white">
      {/* ============================ HERO ============================ */}
      <section className="relative overflow-hidden px-6 pt-24 pb-16 sm:pt-32">
        {/* Resplandor ambar detras del titulo: el unico color de la pagina. */}
        <div
          aria-hidden
          className="pointer-events-none absolute top-0 left-1/2 h-[420px] w-[820px] max-w-[140vw] -translate-x-1/2 -translate-y-1/2 rounded-full bg-amber-400/[0.07] blur-[120px]"
        />

        <div className="relative mx-auto max-w-3xl text-center">
          <p className="animate-fade-up text-[13px] tracking-[0.2em] text-white/35 uppercase">
            Para Ceci
          </p>

          <h1
            className="animate-fade-up mt-5 text-5xl font-semibold tracking-tight sm:text-7xl"
            style={{ animationDelay: "60ms" }}
          >
            Ceci<span className="text-amber-400">+</span>
          </h1>

          <p
            className="animate-fade-up mx-auto mt-6 max-w-xl text-lg leading-relaxed text-white/55 sm:text-xl"
            style={{ animationDelay: "120ms" }}
          >
            Películas y series, sin vueltas. Sin cuentas, sin anuncios, sin
            buscar en cinco lados.
          </p>

          <div
            className="animate-fade-up mt-10 flex flex-wrap items-center justify-center gap-3"
            style={{ animationDelay: "180ms" }}
          >
            <Link
              href="/"
              className="flex items-center gap-2 rounded-full bg-white px-7 py-3.5 text-[15px] font-semibold text-black transition hover:bg-white/90 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 active:scale-95"
            >
              <Play size={17} fill="currentColor" />
              Entrar
            </Link>

            <Link
              href="/series"
              className="rounded-full border border-white/10 px-7 py-3.5 text-[15px] text-white/75 transition hover:bg-white/[0.06] hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 active:scale-95"
            >
              Ver series
            </Link>
          </div>
        </div>
      </section>

      {/* ========================= CARTELES ========================== */}
      {posters.length > 0 && (
        <section
          aria-hidden
          className="animate-fade-in relative py-6"
          style={{ animationDelay: "260ms" }}
        >
          {/* La mascara difumina los extremos: el carril no "empieza" ni
              "termina", solo pasa por ahi. */}
          <div className="[mask-image:linear-gradient(to_right,transparent,black_12%,black_88%,transparent)]">
            <div className="animate-marquee flex w-max gap-4">
              {/* Duplicado a proposito: el ciclo se cierra sin salto. */}
              {[...posters, ...posters].map((movie, i) => (
                <div
                  key={`${movie.id}-${i}`}
                  className="h-[168px] w-[112px] shrink-0 overflow-hidden rounded-xl bg-[#0d0d0d] sm:h-[210px] sm:w-[140px]"
                >
                  <img
                    src={`https://image.tmdb.org/t/p/w342${movie.poster_path}`}
                    alt=""
                    loading="lazy"
                    className="h-full w-full object-cover opacity-65"
                  />
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ======================== CARACTERISTICAS ===================== */}
      <section className="px-6 py-20 sm:py-28">
        <div className="stagger mx-auto grid max-w-4xl gap-x-10 gap-y-12 sm:grid-cols-2">
          {FEATURES.map(({ icon: Icon, title, body }) => (
            <div key={title}>
              <Icon size={20} className="text-amber-400" strokeWidth={1.8} />
              <h2 className="mt-4 text-[17px] font-medium">{title}</h2>
              <p className="mt-2 text-[15px] leading-relaxed text-white/50">
                {body}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* =========================== CIERRE ========================== */}
      <section className="border-t border-white/[0.06] px-6 py-20 text-center">
        <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
          ¿Vemos algo?
        </h2>

        <Link
          href="/"
          className="mt-7 inline-flex items-center gap-2 rounded-full bg-white px-7 py-3.5 text-[15px] font-semibold text-black transition hover:bg-white/90 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 active:scale-95"
        >
          <Gauge size={17} />
          Empezar
        </Link>

        <p className="mt-14 text-[12px] text-white/20">Para Ceci 🤍</p>
      </section>
    </div>
  );
}
