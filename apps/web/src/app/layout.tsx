import type { Metadata, Viewport } from "next";
import { DM_Sans, Geist_Mono, Lora } from "next/font/google";
import { getTraceData } from "@sentry/core";
import "./globals.css";
import { cn } from "@/lib/utils";
import { ThemeProvider } from "@/components/theme-provider";
import { PwaProvider } from "@/components/pwa-provider";
import { agentHistoryScript } from "@/lib/agent-history";
import { BootScript } from "@/components/boot-script";

// DM Sans is the interface and the chat; Lora sets titles and documents.
const dmSans = DM_Sans({ subsets: ["latin"], style: ["normal", "italic"], preload: false, display: "swap", variable: "--font-dm-sans" });
const mono = Geist_Mono({ subsets: ["latin"], preload: false, display: "swap", variable: "--font-geist-mono" });
const lora = Lora({ subsets: ["latin"], style: ["normal", "italic"], preload: false, display: "swap", variable: "--font-lora" });

const metadata: Metadata = {
  title: { default: "Justisia", template: "%s | Justisia" },
  description: "O espaço de trabalho do seu escritório.",
  robots: { index: false, follow: false },
  applicationName: "Justisia",
  appleWebApp: { capable: true, statusBarStyle: "default", title: "Justisia" },
  icons: { apple: "/icons/apple-touch-icon.png" },
};

// Next.js injects trace metadata automatically; vinext needs the explicit bridge.
export function generateMetadata(): Metadata {
  return process.env.K5_RUNTIME === 'cloudflare'
    ? { ...metadata, other: { ...getTraceData() } }
    : metadata;
}

// `resizes-content` keeps the docked composer above the on-screen keyboard.
export const viewport: Viewport = { viewportFit: "cover", interactiveWidget: "resizes-content", themeColor: "#FCFDFE" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  // Google requires this tag in the initial head; vinext can stream route metadata into the body.
  return <html lang="pt-BR" suppressHydrationWarning className={cn(dmSans.variable, mono.variable, lora.variable, "font-sans")}><head><meta name="google-site-verification" content="Umr2r9jGskbTkLGQ_gjOAdXTr80xWnyk8_4TIO9iWnE" /><BootScript code={agentHistoryScript} /></head><body><ThemeProvider><PwaProvider>{children}</PwaProvider></ThemeProvider></body></html>;
}
