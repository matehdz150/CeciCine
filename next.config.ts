import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Copia solo lo necesario a .next/standalone para la imagen de Docker.
  output: "standalone",

  // Hay un package-lock.json suelto en la carpeta padre, asi que Next infiere
  // un workspace root arriba del proyecto y anida el standalone en
  // .next/standalone/video-backend/. Lo fijamos para que el output sea plano
  // y el Dockerfile no dependa de como este el disco del que compila.
  outputFileTracingRoot: process.cwd(),

  // getStreams() lee lib/playable.json en runtime con process.cwd(), asi que
  // el tracing automatico no lo detecta y no llegaria al build standalone.
  outputFileTracingIncludes: {
    "/api/channels": ["lib/playable.json"],
    "/api/iptv": ["lib/playable.json"],
  },

  // La configuracion abre en Proveedores, que es la seccion util.
  //
  // Antes esto era un redirect() dentro de la pagina, pero al hacerse durante
  // el streaming Next ya no puede cambiar el status: emitia un HTML con
  // <meta http-equiv="refresh" content="1;url=..."> y el usuario se comia un
  // segundo entero de pantalla negra. Aqui sale un 307 de verdad, antes de
  // renderizar nada.
  async redirects() {
    return [
      {
        source: "/settings",
        destination: "/settings/providers",
        permanent: false,
      },
    ];
  },
};

export default nextConfig;
