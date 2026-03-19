import type { Metadata } from 'next';
import { Inter, Playfair_Display } from 'next/font/google';
import './globals.css';
import { Header } from '@/components/Header';
import { ConvexClientProvider } from '@/components/ConvexClientProvider';

const inter = Inter({
  variable: '--font-inter',
  subsets: ['latin'],
});

const playfairDisplay = Playfair_Display({
  variable: '--font-playfair-display',
  subsets: ['latin'],
});

export const metadata: Metadata = {
  title: 'ENSMap — Explore Ethereum\'s Social Layer',
  description: 'Resolve ENS names to profile pages and visualize their social graph.',
  metadataBase: new URL('https://ensmap.vercel.app'),
  icons: {
    icon: '/ns.svg',
  },
  openGraph: {
    title: 'ENSMap — Explore Ethereum\'s Social Layer',
    description: 'Resolve ENS names to profile pages and visualize their social graph.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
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
      className={`${inter.variable} ${playfairDisplay.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col font-body">
        <ConvexClientProvider>
          <Header />
          <div style={{ height: 'var(--header-height)' }} />
          {children}
        </ConvexClientProvider>
      </body>
    </html>
  );
}
