/**
 * Tres puntos rebotando: el unico indicador de carga de la app.
 *
 * Toma el color del texto del contenedor, asi que funciona igual dentro de un
 * boton, en una linea de texto o encima del video sin pasarle color.
 */

const DOT = {
  sm: "h-1 w-1",
  md: "h-1.5 w-1.5",
  lg: "h-2.5 w-2.5",
};

const GAP = {
  sm: "gap-1",
  md: "gap-1.5",
  lg: "gap-2",
};

export function LoadingDots({
  size = "md",
  label = "Cargando",
  className = "",
}: {
  size?: keyof typeof DOT;
  /** Lo que anuncia un lector de pantalla; los puntos solos no dicen nada. */
  label?: string;
  className?: string;
}) {
  return (
    <span
      role="status"
      aria-label={label}
      className={`inline-flex items-center ${GAP[size]} ${className}`}
    >
      <span className={`loading-dot rounded-full bg-current ${DOT[size]}`} />
      <span className={`loading-dot rounded-full bg-current ${DOT[size]}`} />
      <span className={`loading-dot rounded-full bg-current ${DOT[size]}`} />
    </span>
  );
}
