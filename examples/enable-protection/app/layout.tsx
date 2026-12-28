import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Deny list + Upstash Ratelimit",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
