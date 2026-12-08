import type { Metadata, Viewport } from "next";
import { Cinzel } from "next/font/google";
import type { ReactNode } from "react";
import "./globals.css";

/** Display face, downloaded at build time and served from this app (no runtime call to Google). */
const cinzel = Cinzel({
  subsets: ["latin"],
  weight: ["400", "700", "900"],
  variable: "--font-cinzel",
  display: "swap",
});

export const metadata: Metadata = {
  title: "SHADOWS — Everyone is hiding something.",
  description:
    "A multiplayer top-down stealth, deception and social deduction game. Enter Ashgrove Manor during the blackout, steal the relic, hunt the intruders, or haunt the halls. Up to 12 players.",
  applicationName: "SHADOWS",
  keywords: ["multiplayer game", "stealth", "social deduction", "browser game", "shadows"],
  appleWebApp: {
    capable: true,
    title: "SHADOWS",
    statusBarStyle: "black-translucent",
  },
  formatDetection: { telephone: false },
  openGraph: {
    title: "SHADOWS",
    description: "Everyone is hiding something. A multiplayer stealth & deception game.",
    type: "website",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: "#05060b",
};

/**
 * Runs before React hydrates:
 *  - keeps the browser's install prompt so the "Install SHADOWS" button can use it later
 *  - registers the service worker (production builds only)
 */
const BOOT_SCRIPT = `(function(){try{
window.addEventListener('beforeinstallprompt',function(e){e.preventDefault();window.__shadowsInstall=e;window.dispatchEvent(new Event('shadows-installable'));});
${
  process.env.NODE_ENV === "production"
    ? "if('serviceWorker' in navigator){window.addEventListener('load',function(){navigator.serviceWorker.register('/sw.js').catch(function(){});});}"
    : ""
}
}catch(e){}})();`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={cinzel.variable}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: BOOT_SCRIPT }} />
      </head>
      <body className="bg-ink text-[#c8cfdd] antialiased select-none">
        <div id="shadows-root">{children}</div>
      </body>
    </html>
  );
}
