"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Film, Search, Tv, User } from "lucide-react";
import type { Suggestion } from "@/lib/catalog";
import { LoadingDots } from "./LoadingDots";

/** Suficiente para no pegarle a TMDB en cada tecla, corto para no sentirse lento. */
const DEBOUNCE_MS = 200;

/** Con una letra los resultados son ruido. */
const MIN_CHARS = 2;

const KIND_LABEL: Record<Suggestion["kind"], string> = {
  movie: "Película",
  tv: "Serie",
  person: "Persona",
};

const KIND_ICON = { movie: Film, tv: Tv, person: User };

export function SearchBox() {
  const router = useRouter();
  const searchParams = useSearchParams();

  // `query` es lo que se ve en el campo; `term` es lo que se busca. Van
  // separados porque al llegar a /search?q=... la URL rellena el campo, y eso
  // no debe volver a abrir el desplegable.
  const [query, setQuery] = useState("");
  const [term, setTerm] = useState("");

  const [items, setItems] = useState<Suggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(-1);

  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  // La URL es la fuente de verdad del buscador.
  useEffect(() => {
    setQuery(searchParams.get("q") || "");
    setTerm("");
    setOpen(false);
  }, [searchParams]);

  useEffect(() => {
    const q = term.trim();

    if (q.length < MIN_CHARS) {
      setItems([]);
      setLoading(false);
      return;
    }

    let cancelled = false;
    const controller = new AbortController();

    setLoading(true);

    const timer = setTimeout(() => {
      fetch(`/api/suggest?q=${encodeURIComponent(q)}`, {
        signal: controller.signal,
      })
        .then((r) => r.json())
        .then((data) => {
          if (cancelled) return;
          setItems(data.suggestions || []);
          setActive(-1);
        })
        .catch(() => {
          // Incluye el abort de la tecla siguiente: no es un error que mostrar.
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, DEBOUNCE_MS);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      controller.abort();
    };
  }, [term]);

  // Cerrar al hacer click afuera.
  useEffect(() => {
    if (!open) return;

    const onPointerDown = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };

    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [open]);

  // Atajos globales: "/" como en YouTube, Cmd+K como en todo lo demas.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement as HTMLElement | null;
      const typing =
        !!el &&
        (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable);

      const slash = e.key === "/" && !e.metaKey && !e.ctrlKey && !e.altKey;
      const cmdK = e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey);

      // Dentro de un campo, "/" es una diagonal y nada mas.
      if (slash && typing) return;
      if (!slash && !cmdK) return;

      e.preventDefault();
      input.current?.focus();
      input.current?.select();
    };

    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const close = useCallback(() => {
    setOpen(false);
    setTerm("");
    input.current?.blur();
  }, []);

  const go = useCallback(
    (href: string) => {
      close();
      router.push(href);
    },
    [close, router],
  );

  const submit = useCallback(() => {
    const trimmed = query.trim();
    close();
    router.push(trimmed ? `/search?q=${encodeURIComponent(trimmed)}` : "/");
  }, [close, query, router]);

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        if (!open && items.length > 0) {
          setOpen(true);
          return;
        }
        setActive((i) => Math.min(i + 1, items.length - 1));
        break;

      case "ArrowUp":
        e.preventDefault();
        // -1 devuelve el foco al texto escrito, para poder seguir editando.
        setActive((i) => Math.max(i - 1, -1));
        break;

      case "Enter":
        e.preventDefault();
        if (open && active >= 0 && items[active]) go(items[active].href);
        else submit();
        break;

      case "Escape":
        if (open) {
          e.preventDefault();
          setOpen(false);
        } else {
          input.current?.blur();
        }
        break;
    }
  };

  const showPanel = open && term.trim().length >= MIN_CHARS;

  return (
    <div ref={root} className="relative flex-1">
      <div className="flex h-11 items-center gap-2.5 rounded-full border border-white/[0.06] bg-white/[0.06] px-4 transition focus-within:border-white/20 focus-within:bg-white/[0.09]">
        <Search size={17} className="shrink-0 text-white/45" />

        <input
          ref={input}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setTerm(e.target.value);
            setOpen(true);
          }}
          onFocus={() => {
            if (items.length > 0) setOpen(true);
          }}
          onKeyDown={onKeyDown}
          placeholder="Buscar..."
          aria-label="Buscar"
          role="combobox"
          aria-expanded={showPanel}
          aria-controls="search-suggestions"
          aria-autocomplete="list"
          aria-activedescendant={
            active >= 0 ? `suggestion-${active}` : undefined
          }
          className="w-full bg-transparent text-sm text-white outline-none placeholder:text-white/40"
        />

        {/* La pista del atajo estorba una vez que ya estas escribiendo. */}
        {!query && (
          <kbd className="hidden shrink-0 rounded border border-white/10 px-1.5 py-0.5 text-[10px] text-white/30 sm:block">
            /
          </kbd>
        )}
      </div>

      {showPanel && (
        <div
          id="search-suggestions"
          role="listbox"
          className="animate-pop absolute top-full right-0 left-0 z-50 mt-2 overflow-hidden rounded-2xl border border-white/10 bg-[#0a0a0a] shadow-2xl shadow-black/60"
        >
          {items.length === 0 ? (
            <p className="px-4 py-6 text-center text-[13px] text-white/40">
              {loading ? <LoadingDots size="sm" label="Buscando" /> : "Sin coincidencias"}
            </p>
          ) : (
            <ul className="max-h-[min(26rem,60vh)] overflow-y-auto p-1.5">
              {items.map((item, i) => {
                const Icon = KIND_ICON[item.kind];
                const isPerson = item.kind === "person";
                const isActive = i === active;

                return (
                  <li key={`${item.kind}-${item.id}`}>
                    <button
                      id={`suggestion-${i}`}
                      role="option"
                      aria-selected={isActive}
                      onClick={() => go(item.href)}
                      onMouseEnter={() => setActive(i)}
                      className={`flex w-full items-center gap-3 rounded-xl p-2 text-left transition ${
                        isActive ? "bg-white/[0.09]" : "hover:bg-white/[0.05]"
                      }`}
                    >
                      <div
                        className={`shrink-0 overflow-hidden bg-[#141414] ${
                          isPerson
                            ? "h-10 w-10 rounded-full"
                            : "h-[54px] w-9 rounded-md"
                        }`}
                      >
                        {item.imagePath ? (
                          <img
                            src={`https://image.tmdb.org/t/p/w185${item.imagePath}`}
                            alt=""
                            loading="lazy"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center">
                            <Icon size={15} className="text-white/20" />
                          </div>
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13.5px] font-medium text-white">
                          {item.title}
                        </p>
                        <p className="mt-0.5 flex items-center gap-1.5 truncate text-[11.5px] text-white/45">
                          <Icon size={11} className="shrink-0" />
                          {KIND_LABEL[item.kind]}
                          {item.subtitle && ` · ${item.subtitle}`}
                        </p>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          <button
            onClick={submit}
            className="flex w-full items-center justify-between border-t border-white/[0.07] px-4 py-3 text-left text-[12.5px] text-white/55 transition hover:bg-white/[0.05] hover:text-white"
          >
            <span className="truncate">
              Ver todos los resultados de “{query.trim()}”
            </span>
            <kbd className="ml-3 shrink-0 rounded border border-white/10 px-1.5 py-0.5 text-[10px] text-white/30">
              Enter
            </kbd>
          </button>
        </div>
      )}
    </div>
  );
}
