import type { MetadataRoute } from "next";

/** Lets a phone put the ERP on its home screen and open it like an app. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Ascendia ERP",
    short_name: "Ascendia",
    description: "ERP PT Ascendia Agni Perkasa",
    lang: "id",
    // The first page depends on who signs in; "/" leads there.
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#ffffff",
    icons: [
      { src: "/app-icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/app-icon-512.png", sizes: "512x512", type: "image/png" },
      // Android cuts this one into a circle or a rounded square.
      { src: "/app-icon-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
