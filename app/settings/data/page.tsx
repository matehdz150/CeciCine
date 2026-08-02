"use client";

import { useCallback, useEffect, useState } from "react";
import { Bookmark, PlayCircle, Trash2 } from "lucide-react";
import { fetchContinueWatching, removeContinueWatching } from "@/lib/continueWatchingClient";
import { fetchMyList, removeFromMyList } from "@/lib/myListClient";
import { LoadingDots } from "@/app/components/LoadingDots";

export default function DataSettings() {
  const [continueCount, setContinueCount] = useState<number | null>(null);
  const [listCount, setListCount] = useState<number | null>(null);
  const [clearing, setClearing] = useState<null | "continue" | "list">(null);

  const load = useCallback(async () => {
    const [c, l] = await Promise.all([fetchContinueWatching(), fetchMyList()]);
    setContinueCount(c.length);
    setListCount(l.length);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const clear = async (kind: "continue" | "list") => {
    const label = kind === "continue" ? "Seguir viendo" : "Mi lista";
    if (!confirm(`¿Vaciar ${label}? No se puede deshacer.`)) return;

    setClearing(kind);

    try {
      if (kind === "continue") {
        const items = await fetchContinueWatching();
        // Sin borrado masivo en el API: se van uno por uno.
        await Promise.all(items.map((i) => removeContinueWatching(i.mediaId)));
      } else {
        const items = await fetchMyList();
        await Promise.all(items.map((i) => removeFromMyList(i.mediaId)));
      }

      await load();
    } finally {
      setClearing(null);
    }
  };

  const cards = [
    {
      kind: "continue" as const,
      icon: PlayCircle,
      title: "Seguir viendo",
      count: continueCount,
      note: "Se borra solo a los 90 días.",
    },
    {
      kind: "list" as const,
      icon: Bookmark,
      title: "Mi lista",
      count: listCount,
      note: "No caduca: se queda hasta que la quites.",
    },
  ];

  return (
    <div className="animate-fade-up mx-auto max-w-3xl">
      <h1 className="text-xl font-semibold sm:text-2xl">Datos</h1>
      <p className="mt-1 text-[13px] text-white/45">
        Todo se guarda en DynamoDB y es compartido: no hay perfiles separados.
      </p>

      <div className="mt-6 space-y-3">
        {cards.map(({ kind, icon: Icon, title, count, note }) => (
          <div
            key={kind}
            className="flex items-center gap-4 rounded-xl border border-white/[0.06] bg-white/[0.03] p-4"
          >
            <Icon size={22} className="shrink-0 text-white/40" />

            <div className="min-w-0 flex-1">
              <p className="font-medium">{title}</p>
              <p className="text-[12px] text-white/45">
                {count === null
                  ? <LoadingDots size="sm" />
                  : `${count} ${count === 1 ? "título" : "títulos"} · ${note}`}
              </p>
            </div>

            <button
              onClick={() => clear(kind)}
              disabled={!count || clearing !== null}
              className="flex shrink-0 items-center gap-2 rounded-full border border-white/10 px-3.5 py-2 text-[13px] text-white/70 transition hover:border-red-400/30 hover:bg-red-400/10 hover:text-red-300 disabled:opacity-30"
            >
              {clearing === kind ? (
                <LoadingDots size="sm" label="Vaciando" />
              ) : (
                <Trash2 size={14} />
              )}
              Vaciar
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
