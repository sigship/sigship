import type { Metadata } from 'next';
export const metadata: Metadata = {
  title: 'v0 App',
  description: 'Created with v0',
  generator: 'v0.app',
};
export default function RootLayout({ children }) { return <html><body>{children}</body></html>; }
