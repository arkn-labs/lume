import { DM_Sans, Geist_Mono } from "next/font/google";

/** The voice of the public pages and of the access screens: DM Sans, the workspace's own face. */
export const sans = DM_Sans({ subsets: ["latin"] });

/** The app's figures face, for the product shown on the landing, where `type-lora` sets mono in Lora. */
export const appMono = Geist_Mono({ subsets: ["latin"], preload: false, display: "swap" });
