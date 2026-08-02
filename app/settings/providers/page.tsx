"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, RefreshCw, Server, XCircle } from "lucide-react";
import { LoadingDots } from "@/app/components/LoadingDots";

type ProviderRow = {
  name: string;
  base: string;
  enabled: boolean;
  source: string;
  okCount: number;
  failCount: number;
  attempts: number;
  successRate: number | null;
  consecutiveFails: number;
  avgMs?: number;
  lastCdn?: string;
  isMaster?: boolean;
  lastOkAt?: number;
  lastCheckedAt?: number;
  score: number;
};

function timeAgo(ts?: number) {
  if (!ts) return "nunca";

  const mins = Math.floor((Date.now() - ts) / 60000);
  if (mins < 1) return "hace un momento";
  if (mins < 60) return `hace ${mins} min`;

  const hours = Math.floor(mins / 60);
  if (hours < 24) return `hace ${hours} h`;

  return `hace ${Math.floor(hours / 24)} d`;
}

export default function ProvidersSettings() {
  const [items, setItems] = useState<ProviderRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<null | "discover" | "verify">(null);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/providers", { cache: "no-store" });
      const data = await res.json();
      setItems(data.items || []);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const toggle = async (name: string, enabled: boolean) => {
    // Optimista: la fila responde al instante.
    setItems((prev) =>
      prev.map((p) => (p.name === name ? { ...p, enabled } : p)),
    );

    await fetch("/api/providers", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, enabled }),
    });
  };

  const run = async (kind: "discover" | "verify") => {
    setBusy(kind);
    setMessage(null);

    try {
      const url =
        kind === "discover"
          ? "/api/providers/discover"
          : "/api/providers/verify?limit=8";

      const res = await fetch(url, { method: "POST" });
      const data = await res.json();

      if (!data.success) {
        setMessage(data.error || "No se pudo completar.");
      } else if (kind === "discover") {
        setMessage(
          `Se encontraron ${data.found} fuentes. Nuevas: ${data.addedCount || 0}.`,
        );
      } else {
        setMessage(`Probados ${data.checked}, funcionan ${data.working}.`);
      }

      await load();
    } catch {
      setMessage("Falló la operación.");
    } finally {
      setBusy(null);
    }
  };

  const working = items.filter((p) => p.enabled && p.okCount > 0).length;

  return (
    <div className="animate-fade-up mx-auto max-w-5xl">
      <h1 className="text-xl font-semibold sm:text-2xl">Proveedores</h1>
      <p className="mt-1 text-[13px] text-white/45">
        De dónde salen los streams. El orden se recalcula solo con lo que
        aprende de cada reproducción.
      </p>

      {/* Resumen */}
      <div className="mt-6 grid grid-cols-3 gap-3">
        {[
          { label: "En catálogo", value: items.length },
          { label: "Funcionando", value: working },
          { label: "Deshabilitados", value: items.filter((p) => !p.enabled).length },
        ].map((s) => (
          <div
            key={s.label}
            className="rounded-xl border border-white/[0.06] bg-white/[0.03] p-4"
          >
            <p className="text-2xl font-semibold">{s.value}</p>
            <p className="mt-0.5 text-[12px] text-white/45">{s.label}</p>
          </div>
        ))}
      </div>

      {/* Acciones */}
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <button
          onClick={() => run("discover")}
          disabled={busy !== null}
          className="flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.06] px-4 py-2.5 text-sm transition hover:bg-white/10 disabled:opacity-50"
        >
          {busy === "discover" ? (
            <LoadingDots size="sm" label="Buscando fuentes" />
          ) : (
            <RefreshCw size={15} />
          )}
          Buscar fuentes nuevas
        </button>

        <button
          onClick={() => run("verify")}
          disabled={busy !== null}
          className="flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.06] px-4 py-2.5 text-sm transition hover:bg-white/10 disabled:opacity-50"
        >
          {busy === "verify" ? (
            <LoadingDots size="sm" label="Verificando" />
          ) : (
            <Server size={15} />
          )}
          Verificar 8
        </button>

        {busy === "verify" && (
          <span className="text-[12px] text-white/40">
            Cada uno tarda hasta 45 s...
          </span>
        )}
      </div>

      {message && (
        <p className="mt-3 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-[13px] text-white/70">
          {message}
        </p>
      )}

      {/* Tabla */}
      <div className="mt-6 overflow-x-auto">
        {loading ? (
          <div className="space-y-2">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-14 animate-pulse rounded-lg bg-white/[0.04]" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-xl border border-white/[0.06] bg-white/[0.03] py-16 text-center">
            <Server size={26} className="mx-auto text-white/20" />
            <p className="mt-3 text-sm text-white/60">
              No hay proveedores todavía
            </p>
            <p className="mt-1 text-xs text-white/35">
              Toca “Buscar fuentes nuevas” para poblar el catálogo.
            </p>
          </div>
        ) : (
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="text-[12px] text-white/40">
              <tr className="border-b border-white/[0.08]">
                <th className="pb-2 font-normal">Proveedor</th>
                <th className="pb-2 font-normal">Estado</th>
                <th className="pb-2 font-normal">Éxito</th>
                <th className="pb-2 font-normal">Latencia</th>
                <th className="pb-2 font-normal">CDN</th>
                <th className="pb-2 font-normal">Revisado</th>
                <th className="pb-2 font-normal">Activo</th>
              </tr>
            </thead>
            <tbody>
              {items.map((p) => {
                const never = p.attempts === 0;
                const good = (p.successRate ?? 0) > 0;

                return (
                  <tr
                    key={p.name}
                    className={`border-b border-white/[0.04] ${p.enabled ? "" : "opacity-40"}`}
                  >
                    <td className="py-3">
                      <p className="font-medium text-white">{p.name}</p>
                      <p className="text-[11px] text-white/35">
                        {p.base.replace(/^https?:\/\//, "")}
                      </p>
                    </td>

                    <td className="py-3">
                      {never ? (
                        <span className="text-[12px] text-white/35">sin probar</span>
                      ) : good ? (
                        <span className="flex items-center gap-1.5 text-[12px] text-emerald-400">
                          <CheckCircle2 size={13} />
                          sirve
                        </span>
                      ) : (
                        <span className="flex items-center gap-1.5 text-[12px] text-red-400/80">
                          <XCircle size={13} />
                          no sirve
                        </span>
                      )}
                      {p.isMaster && (
                        <span className="mt-0.5 block text-[10px] text-amber-300/70">
                          calidad adaptativa
                        </span>
                      )}
                    </td>

                    <td className="py-3 text-white/70">
                      {never
                        ? "—"
                        : `${Math.round((p.successRate ?? 0) * 100)}%`}
                      <span className="ml-1 text-[11px] text-white/30">
                        ({p.okCount}/{p.attempts})
                      </span>
                    </td>

                    <td className="py-3 text-white/70">
                      {p.avgMs ? `${(p.avgMs / 1000).toFixed(1)} s` : "—"}
                    </td>

                    <td className="max-w-[190px] truncate py-3 text-[12px] text-white/50">
                      {p.lastCdn || "—"}
                    </td>

                    <td className="py-3 text-[12px] text-white/40">
                      {timeAgo(p.lastCheckedAt)}
                    </td>

                    <td className="py-3">
                      <button
                        onClick={() => toggle(p.name, !p.enabled)}
                        role="switch"
                        aria-checked={p.enabled}
                        aria-label={`${p.enabled ? "Deshabilitar" : "Habilitar"} ${p.name}`}
                        className={`h-5 w-9 rounded-full p-0.5 transition ${
                          p.enabled ? "bg-amber-400" : "bg-white/15"
                        }`}
                      >
                        <span
                          className={`block h-4 w-4 rounded-full bg-white transition ${
                            p.enabled ? "translate-x-4" : ""
                          }`}
                        />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
