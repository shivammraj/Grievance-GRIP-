import type { Metadata } from "next";
import { Suspense } from "react";
import { Inter } from "next/font/google";
import "./globals.css";
import { AppShell } from "@/components/AppShell";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
});

export const metadata: Metadata = {
  title: "GRIP — MP CM Helpline 181 | Grievance Root-Cause Intelligence",
  description:
    "Govt. of Madhya Pradesh Urban Administration Pilot — Shadow-mode repeat complaint intelligence & root-cause prevention",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} h-full antialiased`} suppressHydrationWarning>
      <body className="min-h-full bg-[#F8FAFC] text-[#252525]" suppressHydrationWarning>
        <Suspense fallback={<div className="min-h-screen bg-[#F8FAFC]" />}>
          <AppShell>{children}</AppShell>
        </Suspense>
      </body>
    </html>
  );
}
