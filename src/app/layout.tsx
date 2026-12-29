import '@fontsource-variable/manrope';
import './globals.css';
import type { Metadata } from 'next';
import { AppProvider } from '@/lib/app';

export const metadata: Metadata = { title: 'Salon Desk', description: "Men's salon management" };

// Read API_URL when the page is requested, not when it is built.
export const dynamic = 'force-dynamic';

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <AppProvider demo={!process.env.API_URL}>{children}</AppProvider>
      </body>
    </html>
  );
}
