"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, X } from "lucide-react";
import type { Genre } from "@/lib/catalog";

export type Tab = { id: string; label: string };

/** Id de pestana que usan las paginas cuando hay un genero seleccionado. */
export const GENRE_TAB = "genre";

export function CategoryTabs({
  tabs,
  active,
  onChange,
  genres = [],
  activeGenre = null,
  onGenreChange,
}: {
  tabs: Tab[];
  active: string;
  onChange: (id: string) => void;
  genres?: Genre[];
  activeGenre?: number | null;
  onGenreChange?: (id: number | null) => void;
}) {
  return (
    <div className="border-b border-white/[0.08]">
      <div className="flex items-center gap-3 pb-4">
        {/* Scroll horizontal: en movil no caben todas las categorias. El
            selector de genero se queda fuera para que su menu no se recorte
            contra el overflow. */}
        <div
          role="tablist"
          // El `pr-2` deja aire al final: sin el, la ultima pildora quedaba
          // pegada al selector de genero y se cortaba a la mitad, con el borde
          // blanco tajado. Se ve en cualquier telefono.
          className="no-scrollbar -ml-4 flex min-w-0 flex-1 gap-2 overflow-x-auto pr-2 pl-4 sm:-ml-8 sm:pl-8"
        >
          {tabs.map((tab) => {
            const isActive = tab.id === active;

            return (
              <button
                key={tab.id}
                role="tab"
                aria-selected={isActive}
                onClick={() => onChange(tab.id)}
                className={`shrink-0 rounded-full px-5 py-2.5 text-sm whitespace-nowrap transition focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                  isActive
                    ? "bg-white font-medium text-black"
                    : "text-white/60 hover:bg-white/[0.06] hover:text-white"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {genres.length > 0 && onGenreChange && (
          <GenrePicker
            genres={genres}
            active={activeGenre}
            onChange={onGenreChange}
          />
        )}
      </div>
    </div>
  );
}

/**
 * Selector de genero.
 *
 * Como pestanas serian veintitantas mas, va en un menu: la tira de arriba se
 * queda corta y el genero elegido se muestra en la pildora como si fuera una
 * pestana mas.
 */
function GenrePicker({
  genres,
  active,
  onChange,
}: {
  genres: Genre[];
  active: number | null;
  onChange: (id: number | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  const selected = genres.find((g) => g.id === active) ?? null;

  // Cerrar al hacer click afuera o con Escape: sin esto el menu se queda
  // abierto tapando la primera fila de la cuadricula.
  useEffect(() => {
    if (!open) return;

    const onPointerDown = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };

    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);

    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={root} className="relative shrink-0">
      <div
        className={`flex items-center rounded-full transition ${
          selected ? "bg-white text-black" : "text-white/60 hover:bg-white/[0.06]"
        }`}
      >
        <button
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-haspopup="menu"
          className={`flex items-center gap-1.5 rounded-full py-2.5 text-sm whitespace-nowrap transition focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
            selected ? "pr-1.5 pl-5 font-medium" : "px-5 hover:text-white"
          }`}
        >
          {selected ? selected.name : "Género"}
          <ChevronDown
            size={15}
            className={`transition-transform duration-200 ${open ? "rotate-180" : ""}`}
          />
        </button>

        {/* Salir del genero sin tener que abrir el menu de nuevo. */}
        {selected && (
          <button
            onClick={() => {
              onChange(null);
              setOpen(false);
            }}
            aria-label={`Quitar el género ${selected.name}`}
            className="mr-1.5 rounded-full p-1 text-black/50 transition hover:bg-black/10 hover:text-black focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
          >
            <X size={14} />
          </button>
        )}
      </div>

      {open && (
        <div
          role="menu"
          className="animate-pop absolute top-full right-0 z-40 mt-2 max-h-[60vh] w-[min(22rem,calc(100vw-2rem))] overflow-y-auto rounded-2xl border border-white/10 bg-[#0a0a0a] p-2 shadow-2xl shadow-black/60"
        >
          <div className="grid grid-cols-2 gap-1">
            {genres.map((genre) => {
              const isActive = genre.id === active;

              return (
                <button
                  key={genre.id}
                  role="menuitem"
                  onClick={() => {
                    onChange(isActive ? null : genre.id);
                    setOpen(false);
                  }}
                  className={`rounded-xl px-3 py-2.5 text-left text-sm transition focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                    isActive
                      ? "bg-white/[0.14] font-medium text-white"
                      : "text-white/65 hover:bg-white/[0.07] hover:text-white"
                  }`}
                >
                  {genre.name}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
