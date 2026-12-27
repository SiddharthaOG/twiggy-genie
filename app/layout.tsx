import type { Metadata } from "next";
import { Fraunces, Inter } from "next/font/google";
import { AmbientBackdrop } from "@/components/ui/ambient-backdrop";
import { BackgroundProvider } from "@/components/ui/background-provider";
import { BrandPreloader } from "@/components/ui/brand-preloader";
import { CustomCursor } from "@/components/ui/custom-cursor";
import "./globals.css";

const uiFont = Inter({
  subsets: ["latin"],
  variable: "--font-tw-ui",
  display: "swap"
});

const displayFont = Fraunces({
  subsets: ["latin"],
  variable: "--font-tw-display",
  display: "swap"
});

export const metadata: Metadata = {
  title: "Twiggy Genie — food, without the friction",
  description: "An AI food concierge powered by MCP. Search, preview, confirm and track safely."
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className={`${uiFont.variable} ${displayFont.variable}`}>
        <BackgroundProvider>
          <AmbientBackdrop />
          <BrandPreloader />
          <CustomCursor />
          {children}
        </BackgroundProvider>
      </body>
    </html>
  );
}
