import { ClerkProvider } from '@clerk/nextjs';
export default function RootLayout({ children }) { return <ClerkProvider><html><body>{children}</body></html></ClerkProvider>; }
