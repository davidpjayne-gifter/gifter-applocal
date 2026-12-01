import type { Metadata, Viewport } from "next";
import "./globals.css";

import AuthSessionSync from "@/app/components/AuthSessionSync";
import AppChrome from "@/app/components/AppChrome";
import ToastProvider from "@/app/components/ui/ToastProvider";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F2F2F7" },
    { media: "(prefers-color-scheme: dark)", color: "#000000" },
  ],
};

export const metadata: Metadata = {
  metadataBase: new URL("https://gifter.skeletonkeysolution.com"),
  applicationName: "GIFTer",
  title: {
    default: "GIFTer",
    template: "%s | GIFTer",
  },
  description: "Track gifts, budgets and status - so you can be done GIFTing.",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "GIFTer",
  },
  formatDetection: {
    telephone: false,
  },
  icons: {
    icon: [
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  openGraph: {
    type: "website",
    url: "https://gifter.skeletonkeysolution.com",
    title: "GIFTer",
    siteName: "GIFTer",
    description: "Track gifts, budgets and status - so you can be done GIFTing.",
  },
  twitter: {
    card: "summary_large_image",
    title: "GIFTer",
    description: "Track gifts, budgets and status - so you can be done GIFTing.",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">
        <ToastProvider>
          <AuthSessionSync />
          <AppChrome>{children}</AppChrome>
        </ToastProvider>
      </body>
    </html>
  );
}
