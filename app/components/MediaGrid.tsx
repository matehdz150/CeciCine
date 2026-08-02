"use client";

import { useRef } from "react";
import { MEDIA_GRID } from "./MediaCard";

/**
 * Cuadricula con navegacion por flechas.
 *
 * El numero de columnas cambia con el ancho (2 en movil, hasta 5 en escritorio),
 * asi que no se puede fijar en el codigo: se deduce comparando la posicion
 * horizontal de las tarjetas — las de la primera fila comparten `left`.
 */
export function MediaGrid({
  children,
  resetKey,
}: {
  children: React.ReactNode;
  /** Al cambiar, la cuadricula se remonta y repite la entrada escalonada. */
  resetKey?: string | number;
}) {
  const ref = useRef<HTMLDivElement>(null);

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(e.key)) {
      return;
    }

    const grid = ref.current;
    if (!grid) return;

    const cards = Array.from(
      // `[data-card]` y no "button": las tarjetas ahora son ligas, y cada una
      // puede traer ademas su boton de quitar, que no debe contar como celda.
      grid.querySelectorAll<HTMLElement>("[data-card]"),
    ).filter((el) => el.offsetParent !== null);

    if (cards.length === 0) return;

    const current = cards.findIndex((el) => el === document.activeElement || el.contains(document.activeElement));
    if (current === -1) return;

    // Columnas reales: cuantas tarjetas comparten la misma coordenada vertical
    // que la primera.
    const firstTop = cards[0].getBoundingClientRect().top;
    let columns = cards.findIndex(
      (el) => el.getBoundingClientRect().top > firstTop + 1,
    );
    if (columns <= 0) columns = cards.length;

    let next = current;

    switch (e.key) {
      case "ArrowRight":
        next = Math.min(current + 1, cards.length - 1);
        break;
      case "ArrowLeft":
        next = Math.max(current - 1, 0);
        break;
      case "ArrowDown":
        next = Math.min(current + columns, cards.length - 1);
        break;
      case "ArrowUp":
        next = Math.max(current - columns, 0);
        break;
      case "Home":
        next = 0;
        break;
      case "End":
        next = cards.length - 1;
        break;
    }

    if (next === current) return;

    e.preventDefault();
    cards[next].focus();
    // Sin esto, el foco se va a una tarjeta fuera de pantalla y parece que no
    // paso nada.
    cards[next].scrollIntoView({ block: "nearest", behavior: "smooth" });
  };

  return (
    <div key={resetKey} ref={ref} className={MEDIA_GRID} onKeyDown={onKeyDown}>
      {children}
    </div>
  );
}
