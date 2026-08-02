"use client";

import { PersonCard } from "./PersonCard";

export type CastMember = {
  id: number;
  name: string;
  character?: string;
  profile_path?: string | null;
};

export function CastRow({ cast }: { cast?: CastMember[] }) {
  // Sin foto la tarjeta se ve rota; los que si tienen van primero y cortamos
  // a 14, que es donde deja de aportar.
  const people = (cast || [])
    .filter((p) => p.name)
    .sort((a, b) => Number(Boolean(b.profile_path)) - Number(Boolean(a.profile_path)))
    .slice(0, 14);

  if (people.length === 0) return null;

  return (
    <section className="mt-10">
      <h2 className="mb-4 text-lg font-semibold text-white sm:text-xl">Reparto</h2>

      <div className="no-scrollbar stagger -mx-4 flex gap-4 overflow-x-auto px-4 pb-2 sm:-mx-6 sm:px-6">
        {people.map((person) => (
          <PersonCard
            key={person.id}
            id={person.id}
            name={person.name}
            subtitle={person.character}
            profilePath={person.profile_path}
          />
        ))}
      </div>
    </section>
  );
}
