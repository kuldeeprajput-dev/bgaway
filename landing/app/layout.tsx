import type { Metadata } from "next";
import Script from "next/script";
import type { ReactNode } from "react";
import { SiteFooter, SiteHeader } from "../components/site-shell";
import { homeDescription, homeTitle, pageMetadata, siteUrl } from "../lib/seo";
import { restoreTheme } from "../lib/theme";
import "./globals.css";

export const metadata: Metadata = {
  ...pageMetadata({ title: homeTitle, description: homeDescription, path: "/" }),
  metadataBase: new URL(siteUrl),
  title: { default: homeTitle, template: "%s · bgaway" },
  applicationName: "bgaway",
  icons: { icon: "/images/bgaway-web-mark.svg" },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <Script id="bgaway-theme" strategy="beforeInteractive">{restoreTheme}</Script>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Geist:wght@100..900&display=swap" />
      </head>
      <body>
        <a href="#content" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-30 focus:bg-paper focus:p-3">Skip to content</a>
        <SiteHeader />
        <main id="content">{children}</main>
        <SiteFooter />
      </body>
    </html>
  );
}
