import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "KOLAO Football Tournament Cup 2026",
  description: "Official schedule, results, and standings for the KOLAO Group Football Tournament Cup 2026."
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body suppressHydrationWarning>{children}</body></html>;
}
