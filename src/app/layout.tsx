import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import Script from "next/script";

import { ServiceWorkerManager } from "@/components/pwa/service-worker-manager";

import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const jetBrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.APP_URL || "http://localhost:3000"),
  title: {
    default: "APEX GRID",
    template: "%s · APEX GRID",
  },
  description:
    "Pronostics Formule 1 entre amis. Ligues privées, cotes immuables, sans argent réel.",
  applicationName: "APEX GRID",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/icon.svg", type: "image/svg+xml" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [
      {
        url: "/icons/apple-touch-icon.png",
        sizes: "180x180",
        type: "image/png",
      },
    ],
  },
  appleWebApp: {
    capable: true,
    title: "APEX GRID",
    statusBarStyle: "black-translucent",
  },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0B0D12",
  colorScheme: "dark",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="fr" className={`${inter.variable} ${jetBrainsMono.variable}`}>
      <body className="min-h-dvh bg-bgMain font-sans text-textMain antialiased">
        <Script id="apex-install-capture" strategy="beforeInteractive">
          {`window.addEventListener('beforeinstallprompt', function (event) { event.preventDefault(); window.__apexInstallPrompt = event; });`}
        </Script>
        {children}
        <ServiceWorkerManager />
      </body>
    </html>
  );
}
