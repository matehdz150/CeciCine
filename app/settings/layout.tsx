"use client";

import { usePathname, useRouter } from "next/navigation";
import { ArrowLeft, Database, Info, Server } from "lucide-react";

const SETTINGS_NAV = [
  { href: "/settings/providers", label: "Proveedores", icon: Server },
  { href: "/settings/data", label: "Datos", icon: Database },
  { href: "/settings/about", label: "Acerca de", icon: Info },
];

export default function SettingsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();

  return (
    <div className="min-h-screen bg-[#000000] text-white">
      {/* Sidebar propio: la configuracion reemplaza al shell de la app. */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-60 flex-col border-r border-white/[0.06] bg-[#000000] md:flex">
        <div className="flex h-16 items-center px-5">
          <button
            onClick={() => router.push("/")}
            className="flex items-center gap-2 rounded-lg text-sm text-white/55 transition hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
          >
            <ArrowLeft size={17} />
            Volver a la app
          </button>
        </div>

        <p className="px-5 pt-2 pb-4 text-lg font-semibold">Configuración</p>

        <nav className="flex flex-col gap-1 px-3">
          {SETTINGS_NAV.map(({ href, label, icon: Icon }) => {
            const active = pathname === href;

            return (
              <button
                key={href}
                onClick={() => router.push(href)}
                aria-current={active ? "page" : undefined}
                className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-[15px] transition focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                  active
                    ? "bg-white/[0.08] font-medium text-white"
                    : "text-white/55 hover:bg-white/[0.04] hover:text-white"
                }`}
              >
                <Icon size={18} strokeWidth={active ? 2.2 : 1.8} />
                {label}
              </button>
            );
          })}
        </nav>
      </aside>

      <div className="md:pl-60">
        {/* En movil la navegacion se vuelve una fila de pills arriba. */}
        <div className="sticky top-0 z-30 border-b border-white/[0.06] bg-[#000000] md:hidden">
          <div className="flex h-14 items-center gap-2 px-4">
            <button
              onClick={() => router.push("/")}
              aria-label="Volver a la app"
              className="rounded-lg p-1.5 text-white/60 active:scale-95"
            >
              <ArrowLeft size={20} />
            </button>
            <span className="font-semibold">Configuración</span>
          </div>

          <div className="flex gap-2 overflow-x-auto px-4 pb-3">
            {SETTINGS_NAV.map(({ href, label }) => (
              <button
                key={href}
                onClick={() => router.push(href)}
                className={`shrink-0 rounded-full px-4 py-2 text-sm whitespace-nowrap transition ${
                  pathname === href
                    ? "bg-white font-medium text-black"
                    : "bg-white/[0.06] text-white/60"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <main className="px-4 py-6 sm:px-8">{children}</main>
      </div>
    </div>
  );
}
