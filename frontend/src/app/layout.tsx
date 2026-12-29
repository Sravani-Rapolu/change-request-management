import type { Metadata } from "next";
import "@/styles/globals.css";
import Loader from "@/shared/components/Loader";
import ClientWrapper from "@/shared/components/ClientWrapper";
import mcpIcon from "@/shared/assets/mcp.png";

// Use system fonts instead of Google Fonts to avoid network dependency
const fontSans = {
  variable: "--font-geist-sans",
  className: "font-sans"
};

const fontMono = {
  variable: "--font-geist-mono", 
  className: "font-mono"
};

export const metadata: Metadata = {
  title: "Disconnect Operations - Enterprise Platform",
  description: "AGUI & Agentic AI–based enterprise dashboard for managing telecom circuit disconnect operations",
  icons: {
    icon: mcpIcon.src,
    shortcut: mcpIcon.src,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${fontSans.variable} ${fontMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-sky-50">
        <Loader />
        <ClientWrapper>
          {children}
        </ClientWrapper>
      </body>
    </html>
  );
}
