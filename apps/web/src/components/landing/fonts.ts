import { Geist, Geist_Mono } from "next/font/google";

/** The voice of the landing and of the access screens: a clean grotesque, ink on white and white on the sky. */
export const sans = Geist({ subsets: ["latin"] });

/** The app's figures face, for the product shown on the landing, where `type-lora` sets mono in Lora. */
export const appMono = Geist_Mono({ subsets: ["latin"], preload: false, display: "swap" });
