export default function AboutSettings() {
  const rows = [
    { k: "Aplicación", v: "Ceci+" },
    { k: "Metadata", v: "TMDB" },
    { k: "Subtítulos", v: "OpenSubtitles vía Wyzie" },
    { k: "Almacenamiento", v: "DynamoDB (compartido, sin perfiles)" },
    { k: "Entrega", v: "CloudFront + EC2" },
    { k: "Caché de streams", v: "10 minutos" },
    { k: "Seguir viendo", v: "expira a los 90 días" },
  ];

  return (
    <div className="animate-fade-up mx-auto max-w-3xl">
      <h1 className="text-xl font-semibold sm:text-2xl">Acerca de</h1>
      <p className="mt-1 text-[13px] text-white/45">Cómo está armado esto.</p>

      <dl className="mt-6 divide-y divide-white/[0.06] overflow-hidden rounded-xl border border-white/[0.06] bg-white/[0.03]">
        {rows.map(({ k, v }) => (
          <div key={k} className="flex items-center justify-between gap-4 px-4 py-3">
            <dt className="text-[13px] text-white/45">{k}</dt>
            <dd className="text-right text-[13px] text-white/80">{v}</dd>
          </div>
        ))}
      </dl>

      <p className="mt-8 text-center text-[12px] text-white/25">Para Ceci 🤍</p>
    </div>
  );
}
