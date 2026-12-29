import '@fontsource-variable/manrope';
import './globals.css';
import type { Metadata } from 'next';
import { AppProvider } from '@/lib/app';

export const metadata: Metadata = { title: 'Salon Desk', description: "Men's salon management" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <AppProvider>{children}</AppProvider>
      </body>
    </html>
  );
}
