"use client";

import { AlertCircle, RotateCw, SearchX, type LucideIcon } from "lucide-react";

/**
 * Estados vacios y de error.
 *
 * Van separados a proposito: cuando /api/home fallaba, la app decia "No hay
 * titulos en esta categoria", que es mentira — no estaba vacio, se habia roto.
 * Confundir las dos cosas deja al usuario sin saber si esperar o reintentar.
 */

export function ErrorState({
  message = "No pudimos cargar el contenido.",
  onRetry,
}: {
  message?: string;
  onRetry?: () => void;
}) {
  return (
    <div className="animate-fade-in flex flex-col items-center gap-3 py-24 text-center">
      <AlertCircle size={30} className="text-amber-400/70" />
      <p className="text-sm text-white/70">{message}</p>
      <p className="max-w-xs text-xs text-white/35">
        Puede ser un problema momentáneo de conexión.
      </p>

      {onRetry && (
        <button
          onClick={onRetry}
          className="mt-3 flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-black transition hover:bg-white/90"
        >
          <RotateCw size={15} />
          Reintentar
        </button>
      )}
    </div>
  );
}

export function EmptyState({
  icon: Icon = SearchX,
  title,
  hint,
  action,
}: {
  icon?: LucideIcon;
  title: string;
  hint?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="animate-fade-in flex flex-col items-center gap-3 py-24 text-center">
      <Icon size={30} className="text-white/20" />
      <p className="text-sm text-white/60">{title}</p>
      {hint && <p className="max-w-xs text-xs text-white/35">{hint}</p>}
      {action}
    </div>
  );
}
