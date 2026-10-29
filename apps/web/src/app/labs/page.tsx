import type { Metadata, Viewport } from "next";
import { LabsSunset } from "@/components/labs/labs-sunset";
import { LABS_ORIGIN } from "@/lib/labs-host";

const title = "Lume Labs";
const description = "O laboratório do Lume.";

export const metadata: Metadata = {
  title: { absolute: title },
  description,
  alternates: { canonical: `${LABS_ORIGIN}/` },
  robots: { index: true, follow: true },
  openGraph: { type: "website", locale: "pt_BR", url: `${LABS_ORIGIN}/`, siteName: title, title, description },
};

export const viewport: Viewport = { themeColor: "#0e0a06", colorScheme: "dark" };

export default function Labs() {
  return (
    <main className="type-lora relative font-serif isolate flex flex-col overflow-hidden bg-[#0e0a06] text-[#f6f1e7] md:min-h-svh">
      {/* Sized so the two words span the viewport edge to edge, as one line. */}
      <h1 className="relative z-10 px-[2vw] pt-[1.6vw] text-center text-[17.2vw] leading-[.86] font-bold whitespace-nowrap uppercase">Lume Labs</h1>
      {/* A phone stacks the scene under the title, wider than the screen so the sun keeps its size;
          from md it fills the width and rises behind the title. */}
      <LabsSunset className="relative -z-10 -mt-[6%] block w-[max(100%,760px)] max-w-none shrink-0 self-center md:absolute md:bottom-0 md:left-0 md:mt-0 md:w-full" />
    </main>
  );
}
