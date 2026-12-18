import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import localFont from "next/font/local";
import "./globals.css";
import { SiteHeader } from "@/components/site-header";
import { themeInit } from "@/lib/theme";
import { cn } from "@/lib/utils";

// Pretendard (SIL OFL 1.1) covers Korean and Latin in one variable font.
const pretendard = localFont({
  src: "../node_modules/pretendard/dist/web/variable/woff2/PretendardVariable.woff2",
  variable: "--font-sans",
  weight: "45 920",
  display: "swap",
});

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "아직은 내 귀로",
  description: "AI가 다 통역해 주기 전까지, 유튜브 영상을 한 문장씩 받아쓰며 영어 귀를 여는 앱",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="ko"
      suppressHydrationWarning
      className={cn("h-full", "antialiased", geistSans.variable, geistMono.variable, "font-sans", pretendard.variable)}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInit }} />
      </head>
      <body className="flex min-h-full flex-col bg-[radial-gradient(70rem_28rem_at_50%_-8rem,color-mix(in_oklab,var(--primary)_10%,transparent),transparent)] bg-no-repeat">
        <SiteHeader />
        {children}
      </body>
    </html>
  );
}
