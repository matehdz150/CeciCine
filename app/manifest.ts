import type { MetadataRoute } from "next";

/**
 * Manifest para instalar la app en el telefono.
 *
 * No es solo el icono en la pantalla de inicio: `display: standalone` quita la
 * barra de Safari, y esa barra era justo la que tapaba los controles del
 * player. Instalada, el problema desaparece de raiz en vez de esquivarse.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Ceci+",
    short_name: "Ceci+",
    description: "Películas y series",
    start_url: "/",
    display: "standalone",
    background_color: "#000000",
    theme_color: "#000000",
    // Vertical para navegar; el player pide horizontal por su cuenta al ver.
    orientation: "portrait",
    lang: "es",
    icons: [
      {
        src: "/ceci.jpeg",
        sizes: "512x512",
        type: "image/jpeg",
        purpose: "any",
      },
    ],
  };
}
