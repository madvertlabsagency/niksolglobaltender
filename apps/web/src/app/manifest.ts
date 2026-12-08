import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "NIKSOL Intelligence",
    short_name: "NIKSOL",
    description: "Tender and contract intelligence for NIKSOL Energy",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#050f18",
    theme_color: "#050f18",
    categories: ["business", "productivity"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "NIKSOL matches", url: "/opportunities", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Pakistan tenders", url: "/tenders?country=PK&status=upcoming,published,open,amended,closing_soon", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Application pipeline", url: "/opportunities/applications", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
