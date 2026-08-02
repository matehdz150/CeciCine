"use client";

import { useMemo, useState } from "react";
import { User } from "lucide-react";
import type { Person, PersonCredit } from "@/lib/catalog";
import { MediaCard, type MediaCardData } from "@/app/components/MediaCard";
import { MediaGrid } from "@/app/components/MediaGrid";
import { CategoryTabs, type Tab } from "@/app/components/CategoryTabs";

/** Cuantos caracteres de biografia se muestran antes de "Leer más". */
const BIO_PREVIEW = 420;

const DEPARTMENT: Record<string, string> = {
  Acting: "Actuación",
  Directing: "Dirección",
  Writing: "Guion",
  Production: "Producción",
  Sound: "Sonido",
  Camera: "Fotografía",
  Editing: "Edición",
};

function formatDate(value?: string | null) {
  if (!value) return null;

  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return null;

  return new Intl.DateTimeFormat("es-MX", { dateStyle: "long" }).format(date);
}

/** Anios cumplidos, o los que tenia al morir. */
function yearsOld(birthday?: string | null, deathday?: string | null) {
  if (!birthday) return null;

  const start = new Date(`${birthday}T00:00:00`);
  const end = deathday ? new Date(`${deathday}T00:00:00`) : new Date();
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;

  let age = end.getFullYear() - start.getFullYear();
  const beforeBirthday =
    end.getMonth() < start.getMonth() ||
    (end.getMonth() === start.getMonth() && end.getDate() < start.getDate());
  if (beforeBirthday) age -= 1;

  return age >= 0 && age < 130 ? age : null;
}

function toCard(credit: PersonCredit): MediaCardData {
  // El papel es lo que la persona hizo ahi, y es mas util que repetir el anio
  // solo; van juntos cuando hay espacio.
  const subtitle = [credit.role, credit.year].filter(Boolean).join(" · ");

  return {
    href: credit.kind === "tv" ? `/series/${credit.id}` : `/watch/${credit.id}`,
    title: credit.title,
    subtitle: subtitle || undefined,
    backdropPath: credit.backdropPath,
    posterPath: credit.posterPath,
    rating: credit.rating,
  };
}

export default function PersonPageClient({
  person,
  credits,
}: {
  person: Person;
  credits: PersonCredit[];
}) {
  const [expanded, setExpanded] = useState(false);
  const [activeTab, setActiveTab] = useState("all");

  const movies = useMemo(
    () => credits.filter((c) => c.kind === "movie"),
    [credits],
  );
  const series = useMemo(() => credits.filter((c) => c.kind === "tv"), [credits]);

  // Solo se ofrece filtrar si hay de los dos tipos.
  const tabs: Tab[] = useMemo(() => {
    if (movies.length === 0 || series.length === 0) return [];

    return [
      { id: "all", label: `Todo (${credits.length})` },
      { id: "movie", label: `Películas (${movies.length})` },
      { id: "tv", label: `Series (${series.length})` },
    ];
  }, [credits.length, movies.length, series.length]);

  const shown =
    activeTab === "movie" ? movies : activeTab === "tv" ? series : credits;

  const born = formatDate(person.birthday);
  const died = formatDate(person.deathday);
  const age = yearsOld(person.birthday, person.deathday);

  const bio = person.biography?.trim() || "";
  const longBio = bio.length > BIO_PREVIEW;

  return (
    <div className="px-4 py-6 sm:px-8">
      <header className="flex flex-col gap-6 sm:flex-row sm:gap-8">
        <div className="mx-auto h-40 w-40 shrink-0 overflow-hidden rounded-full bg-[#0d0d0d] sm:mx-0 sm:h-48 sm:w-48">
          {person.profile_path ? (
            <img
              src={`https://image.tmdb.org/t/p/w342${person.profile_path}`}
              alt=""
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center">
              <User size={48} className="text-white/15" />
            </div>
          )}
        </div>

        <div className="min-w-0 flex-1 text-center sm:text-left">
          <h1 className="text-2xl font-semibold text-white sm:text-3xl">
            {person.name}
          </h1>

          <p className="mt-1.5 text-[13px] text-white/45">
            {[
              person.known_for_department
                ? DEPARTMENT[person.known_for_department] ||
                  person.known_for_department
                : null,
              credits.length > 0
                ? `${credits.length} ${credits.length === 1 ? "título" : "títulos"}`
                : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>

          {(born || person.place_of_birth) && (
            <p className="mt-3 text-[13px] leading-relaxed text-white/55">
              {born && (
                <>
                  Nació el {born}
                  {/* La edad actual solo tiene sentido si sigue viva. */}
                  {age !== null && !died && ` · ${age} años`}
                </>
              )}
              {person.place_of_birth && (
                <>
                  {born && " · "}
                  {person.place_of_birth}
                </>
              )}
              {died && (
                <>
                  <br />
                  Falleció el {died}
                  {age !== null && ` a los ${age} años`}
                </>
              )}
            </p>
          )}

          {bio && (
            <div className="mt-4">
              <p className="text-[14px] leading-relaxed whitespace-pre-line text-white/70">
                {expanded || !longBio ? bio : `${bio.slice(0, BIO_PREVIEW)}…`}
              </p>

              {longBio && (
                <button
                  onClick={() => setExpanded((v) => !v)}
                  className="mt-2 rounded text-[13px] font-medium text-amber-400 transition hover:text-amber-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                >
                  {expanded ? "Leer menos" : "Leer más"}
                </button>
              )}
            </div>
          )}
        </div>
      </header>

      <section className="mt-10">
        <h2 className="mb-4 text-lg font-semibold text-white sm:text-xl">
          Filmografía
        </h2>

        {credits.length === 0 ? (
          <p className="py-16 text-center text-sm text-white/40">
            No encontramos títulos de esta persona.
          </p>
        ) : (
          <>
            {tabs.length > 0 && (
              <div className="mb-7">
                <CategoryTabs
                  tabs={tabs}
                  active={activeTab}
                  onChange={setActiveTab}
                />
              </div>
            )}

            <MediaGrid resetKey={activeTab}>
              {shown.map((credit) => (
                <MediaCard
                  key={`${credit.kind}-${credit.id}`}
                  item={toCard(credit)}
                />
              ))}
            </MediaGrid>
          </>
        )}
      </section>
    </div>
  );
}
