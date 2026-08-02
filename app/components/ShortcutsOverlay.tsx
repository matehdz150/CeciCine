"use client";

import { X } from "lucide-react";

const GROUPS: { title: string; items: [string, string][] }[] = [
  {
    title: "Reproducción",
    items: [
      ["Espacio  ·  K", "Reproducir / pausar"],
      ["←  ·  J", "Retroceder 10 s"],
      ["→  ·  L", "Avanzar 10 s"],
      ["0 – 9", "Saltar al 0 % – 90 %"],
      ["<  ·  >", "Velocidad"],
    ],
  },
  {
    title: "Audio y video",
    items: [
      ["↑  ·  ↓", "Subir / bajar volumen"],
      ["M", "Silenciar"],
      ["F", "Pantalla completa"],
      ["C", "Subtítulos"],
      ["P", "Picture in picture"],
    ],
  },
  {
    title: "General",
    items: [
      ["Esc", "Salir del reproductor"],
      ["?", "Mostrar esta ayuda"],
    ],
  },
];

export function ShortcutsOverlay({ onClose }: { onClose: () => void }) {
  return (
    <div
      className="animate-fade-in absolute inset-0 z-30 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Atajos de teclado"
    >
      <div
        className="animate-pop w-full max-w-2xl rounded-2xl border border-white/10 bg-[#0a0a0a] p-6 shadow-2xl shadow-black/60"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-5 flex items-center justify-between">
          <h2 className="text-base font-semibold text-white">
            Atajos de teclado
          </h2>
          <button
            onClick={onClose}
            aria-label="Cerrar ayuda"
            className="rounded-full p-1.5 text-white/50 transition hover:bg-white/10 hover:text-white"
          >
            <X size={18} />
          </button>
        </div>

        <div className="grid gap-6 sm:grid-cols-3">
          {GROUPS.map((group) => (
            <div key={group.title}>
              <p className="mb-2.5 text-[11px] tracking-wide text-white/35 uppercase">
                {group.title}
              </p>
              <dl className="space-y-2">
                {group.items.map(([keys, label]) => (
                  <div key={keys}>
                    <dt className="font-mono text-[12px] text-amber-300/90">
                      {keys}
                    </dt>
                    <dd className="text-[12px] text-white/60">{label}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
