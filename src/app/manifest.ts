import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "APEX GRID — Pronostics F1",
    short_name: "APEX GRID",
    description:
      "Pronostics Formule 1 entre amis. Ligues privées, cotes immuables, sans argent réel.",
    lang: "fr",
    dir: "ltr",
    start_url: "/gp",
    scope: "/",
    display: "standalone",
    display_override: ["standalone", "minimal-ui"],
    orientation: "any",
    background_color: "#0B0D12",
    theme_color: "#0B0D12",
    categories: ["sports", "entertainment"],
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
    shortcuts: [
      {
        name: "Week-end GP",
        short_name: "Week-end",
        description: "Séances, verrouillage et grille du week-end.",
        url: "/gp",
        icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }],
      },
      {
        name: "Ma Grille",
        short_name: "Grille",
        description: "Pronostiquer la prochaine séance.",
        url: "/grid",
        icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }],
      },
      {
        name: "Saison",
        short_name: "Saison",
        description: "Calendrier, classements pilotes et constructeurs.",
        url: "/calendar",
        icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }],
      },
      {
        name: "Ligues",
        short_name: "Ligues",
        description: "Classement et grilles des membres.",
        url: "/leagues",
        icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }],
      },
    ],
  };
}
