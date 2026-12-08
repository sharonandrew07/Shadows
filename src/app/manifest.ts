import type { MetadataRoute } from "next";

/** Web app manifest: makes SHADOWS installable as a fullscreen app. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "SHADOWS — Everyone is hiding something",
    short_name: "SHADOWS",
    description:
      "A multiplayer top-down stealth, deception and social deduction game for up to 12 players, set in Ashgrove Manor.",
    start_url: "/",
    scope: "/",
    display: "fullscreen",
    display_override: ["fullscreen", "standalone"],
    orientation: "any",
    background_color: "#05060b",
    theme_color: "#05060b",
    categories: ["games", "entertainment"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Quick match", short_name: "Play", url: "/play" },
      { name: "Solo training", short_name: "Training", url: "/play?mode=training" },
    ],
  };
}
