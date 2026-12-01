export default function RootLayout({ children }) {
  return <html><head><script dangerouslySetInnerHTML={{ __html: "fbq('init', '1234567890'); fbq('track', 'PageView');" }} /></head><body>{children}</body></html>;
}
