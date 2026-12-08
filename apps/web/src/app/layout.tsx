import type { Metadata, Viewport } from "next";
import "flag-icons/css/flag-icons.min.css";
import "./globals.css";
import { Providers } from "@/components/shell/providers";
import { SetupRequired } from "@/components/shell/setup-required";
import { configProblems } from "@/lib/env";

// Every page depends on the signed-in user and live data.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { default: "NIKSOL INTELLIGENCE", template: "%s · NIKSOL INTELLIGENCE" },
  description: "Global Tender & Contract Acquisition System",
  robots: { index: false, follow: false },
  applicationName: "NIKSOL Intelligence",
  appleWebApp: { capable: true, title: "NIKSOL", statusBarStyle: "black-translucent" },
  icons: { apple: "/icons/apple-touch-icon.png" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#050f18" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const problems = configProblems();
  if (problems.length) {
    return (
      <html lang="en"><body><SetupRequired problems={problems} /></body></html>
    );
  }
  return (
    <html lang="en" suppressHydrationWarning>
      <body><Providers>{children}</Providers></body>
    </html>
  );
}
