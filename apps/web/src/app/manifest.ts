import type { MetadataRoute } from "next";
import { APP_HOME_PATH } from "@/lib/access-paths";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Justisia — Seu escritório",
    short_name: "Justisia",
    description: "O espaço de trabalho do seu escritório.",
    lang: "pt-BR",
    start_url: APP_HOME_PATH,
    scope: "/",
    display: "standalone",
    // The installed app opens on the landing's paper, with the sky in the system bar.
    background_color: "#FCFDFE",
    theme_color: "#0063B8",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Justisia", url: "/app/agents" },
      { name: "Cofre", url: "/app/vault" },
      { name: "Calendário", url: "/app/calendar" },
      { name: "Escritório", url: "/app/office" },
    ],
  };
}
