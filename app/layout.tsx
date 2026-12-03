import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Cormorant_Garamond, Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"], weight: ["400", "500", "600"] });
const mono = JetBrains_Mono({ variable: "--font-jetbrains-mono", subsets: ["latin"], weight: ["500", "600"] });
// Solo para el nombre del proyecto y el logo del chrome (task 033 §6, decisión
// 2) — el cliente va a reconocer su propio tablero ahí. Las cifras se quedan
// en mono en cualquier caso: `ui_theme.md:49` rechaza el serif en dígitos.
const display = Cormorant_Garamond({
  variable: "--font-cormorant",
  subsets: ["latin"],
  weight: ["300", "400", "500", "600"],
});

export const metadata: Metadata = { title: "Plataforma Riberalta", description: "Gestión de portafolio inmobiliario." };

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const valor = (await cookies()).get("modo")?.value;
  const modo = valor === "light" ? "light" : "dark";
  return <html lang="es-MX" data-mode={modo} className={`${inter.variable} ${mono.variable} ${display.variable}`}><body className="min-h-screen bg-background font-sans text-foreground">{children}</body></html>;
}
