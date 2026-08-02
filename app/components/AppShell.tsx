"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Film,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Tv,
} from "lucide-react";
import { SearchBox } from "./SearchBox";

// Canales quedo fuera a proposito: la app se enfoca en peliculas y series.
// La ruta /channels sigue existiendo, solo no se navega desde aqui.
const NAV = [
  { href: "/", label: "Películas", icon: Film },
  { href: "/series", label: "Series", icon: Tv },
  { href: "/my-list", label: "Mi lista", icon: Bookmark },
];

const COLLAPSED_KEY = "ceci:sidebarCollapsed";

/** Ficha de pelicula, de serie o player: pantallas de "ya elegiste algo". */
function isDetailRoute(pathname: string) {
  return pathname.startsWith("/watch/") || /^\/series\/[^/]+$/.test(pathname);
}

function useIsActive() {
  const pathname = usePathname();

  return (href: string) => {
    // La busqueda es transversal: no resalta ninguna seccion.
    if (pathname.startsWith("/search")) return false;

    if (href === "/") {
      // Las peliculas viven en / y en /watch/[id], pero no en /watch/tv/...
      return (
        pathname === "/" ||
        (pathname.startsWith("/watch/") && !pathname.startsWith("/watch/tv"))
      );
    }

    if (href === "/series") {
      return pathname.startsWith("/series") || pathname.startsWith("/watch/tv");
    }

    return pathname.startsWith(href);
  };
}

function Sidebar({
  collapsed,
  onToggle,
}: {
  collapsed: boolean;
  onToggle: () => void;
}) {
  const router = useRouter();
  const isActive = useIsActive();

  return (
    <aside
      className={`fixed inset-y-0 left-0 z-40 hidden flex-col border-r border-white/[0.06] bg-[#000000] transition-[width] duration-300 ease-out md:flex ${
        collapsed ? "w-[72px]" : "w-64"
      }`}
    >
      <div
        className={`flex h-16 items-center ${
          collapsed ? "justify-center px-2" : "justify-between px-6"
        }`}
      >
        {!collapsed && (
          <button
            onClick={() => router.push("/")}
            aria-label="Ir al inicio"
            className="rounded-lg text-xl font-semibold tracking-tight text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
          >
            Ceci<span className="text-amber-400">+</span>
          </button>
        )}

        <button
          onClick={onToggle}
          aria-label={collapsed ? "Abrir menú lateral" : "Cerrar menú lateral"}
          aria-expanded={!collapsed}
          title={collapsed ? "Abrir menú" : "Cerrar menú"}
          className="rounded-lg p-2 text-white/45 transition hover:bg-white/[0.06] hover:text-white active:scale-95"
        >
          {collapsed ? <PanelLeftOpen size={19} /> : <PanelLeftClose size={19} />}
        </button>
      </div>

      <nav className={`animate-slide-left flex flex-col gap-1 py-4 ${collapsed ? "px-2" : "px-3"}`}>
        {NAV.map(({ href, label, icon: Icon }) => {
          const active = isActive(href);

          return (
            <button
              key={href}
              onClick={() => router.push(href)}
              aria-current={active ? "page" : undefined}
              // Colapsado el texto desaparece: el tooltip nativo lo sustituye.
              title={collapsed ? label : undefined}
              aria-label={collapsed ? label : undefined}
              className={`flex items-center rounded-lg text-[15px] transition focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                collapsed ? "justify-center px-0 py-3" : "gap-3.5 px-3 py-2.5"
              } ${
                active
                  ? "bg-white/[0.08] font-medium text-white"
                  : "text-white/55 hover:bg-white/[0.04] hover:text-white"
              }`}
            >
              <Icon size={19} strokeWidth={active ? 2.2 : 1.8} />
              {!collapsed && label}
            </button>
          );
        })}
      </nav>

      {!collapsed && (
        <p className="mt-auto px-6 py-5 text-[11px] text-white/20">Para Ceci 🤍</p>
      )}
    </aside>
  );
}

function TopBar() {
  const router = useRouter();

  return (
    <div className="sticky top-0 z-30 bg-[#000000]">
      <div className="flex h-16 items-center gap-3 px-4 sm:px-8">
        {/* En movil el logo va aqui: no hay sidebar donde ponerlo. */}
        <button
          onClick={() => router.push("/")}
          aria-label="Ir al inicio"
          className="shrink-0 text-lg font-semibold tracking-tight text-white md:hidden"
        >
          Ceci<span className="text-amber-400">+</span>
        </button>

        <div className="hidden shrink-0 items-center gap-1 md:flex">
          <button
            onClick={() => router.back()}
            aria-label="Atrás"
            className="rounded-full p-1.5 text-white/60 transition hover:bg-white/5 hover:text-white active:scale-95"
          >
            <ChevronLeft size={22} />
          </button>
          <button
            onClick={() => router.forward()}
            aria-label="Adelante"
            className="rounded-full p-1.5 text-white/60 transition hover:bg-white/5 hover:text-white active:scale-95"
          >
            <ChevronRight size={22} />
          </button>
        </div>

        {/* Buscador y, discreto a su derecha, el acceso a configuracion. */}
        <div className="ml-auto flex w-full max-w-md items-center gap-1.5">
          {/* El buscador lee la URL, y sin este limite eso obligaba a toda la
              pagina a renderizarse en el cliente: /my-list y /settings salian
              en blanco hasta que cargaba el JS. El respaldo tiene la misma
              forma que el campo para que no haya salto. */}
          <Suspense
            fallback={
              <div className="h-11 flex-1 rounded-full border border-white/[0.06] bg-white/[0.06]" />
            }
          >
            <SearchBox />
          </Suspense>

          <button
            onClick={() => router.push("/settings")}
            aria-label="Configuración"
            title="Configuración"
            className="shrink-0 rounded-full p-2.5 text-white/40 transition hover:bg-white/[0.06] hover:text-white/90 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 active:scale-95"
          >
            <Settings size={19} strokeWidth={1.8} />
          </button>
        </div>
      </div>
    </div>
  );
}

function BottomNav() {
  const router = useRouter();
  const isActive = useIsActive();

  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-white/[0.06] bg-[#000000]/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl md:hidden">
      <div className="flex">
        {NAV.map(({ href, label, icon: Icon }) => {
          const active = isActive(href);

          return (
            <button
              key={href}
              onClick={() => router.push(href)}
              aria-current={active ? "page" : undefined}
              className={`flex flex-1 flex-col items-center gap-1 py-2.5 text-[11px] transition ${
                active ? "text-white" : "text-white/45"
              }`}
            >
              <Icon size={21} strokeWidth={active ? 2.2 : 1.8} />
              {label}
            </button>
          );
        })}
      </div>
    </nav>
  );
}

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);

  // Preferencia del usuario. Se lee tras montar para no romper la hidratacion.
  useEffect(() => {
    try {
      if (localStorage.getItem(COLLAPSED_KEY) === "1") setCollapsed(true);
    } catch {
      // Storage bloqueado: se queda abierto, no pasa nada.
    }
  }, []);

  // Al abrir una pelicula, serie o episodio el sidebar se cierra solo para
  // dejarle toda la pantalla al contenido. No se guarda: es circunstancial,
  // no una preferencia.
  useEffect(() => {
    if (isDetailRoute(pathname)) setCollapsed(true);
  }, [pathname]);

  const toggle = useCallback(() => {
    setCollapsed((prev) => {
      const next = !prev;

      try {
        localStorage.setItem(COLLAPSED_KEY, next ? "1" : "0");
      } catch {
        // idem
      }

      return next;
    });
  }, []);

  // El player de episodios ocupa la pantalla completa: ahi el shell estorba.
  // Estas rutas traen su propio marco: el shell de la app estorbaria. La
  // landing ademas se muestra a quien todavia no ha entrado, asi que un
  // sidebar de navegacion no le diria nada.
  if (
    pathname.startsWith("/watch/tv") ||
    pathname.startsWith("/settings") ||
    pathname.startsWith("/landing")
  ) {
    return <>{children}</>;
  }

  return (
    <>
      <Sidebar collapsed={collapsed} onToggle={toggle} />

      <div
        className={`transition-[padding] duration-300 ease-out ${
          collapsed ? "md:pl-[72px]" : "md:pl-64"
        }`}
      >
        <TopBar />
        {/* pb-20 en movil para que la barra inferior no tape el contenido. */}
        <main className="pb-20 md:pb-0">{children}</main>
      </div>

      <BottomNav />
    </>
  );
}
