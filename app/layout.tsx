import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import AppShell from "./components/AppShell";

export const metadata: Metadata = {
  title: "Ceci+",
  description: "Para ceci",
  icons: {
    icon: "/ceci.jpeg",
    shortcut: "/ceci.jpeg",
    apple: "/ceci.jpeg",
  },
};

/**
 * `viewport-fit: cover` es lo que habilita las variables env(safe-area-inset-*).
 * Sin el, en un iPhone con notch la app no puede saber donde termina la
 * pantalla util y los controles acaban debajo del indicador de inicio.
 */
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#000000",
};

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="es"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-[#000000] text-white">
        {/* El shell lee ?q= con useSearchParams, asi que necesita un limite de
            Suspense para no romper el prerender de las paginas estaticas. */}
        <Suspense fallback={<div className="min-h-screen bg-[#000000]" />}>
          <AppShell>{children}</AppShell>
        </Suspense>
      </body>
    </html>
  );
}