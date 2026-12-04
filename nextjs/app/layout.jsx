import './globals.css';

export const metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'),
  title: 'AlphaCN — Components and Skill Studio',
  description: 'Explore a shared UI component catalog and sync favorites, ideas, and reusable coding-agent skills across devices.',
  other: { 'og:title': 'AlphaCN — Components and Skill Studio' },
  icons: {
    icon: [
      { url: '/favicon-32.png', sizes: '32x32', type: 'image/png' },
      { url: '/icon-192.png', sizes: '192x192', type: 'image/png' },
    ],
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180' }],
  },
  openGraph: {
    images: [{ url: '/og-image.png', width: 1200, height: 630, alt: 'AlphaCN' }],
  },
  twitter: { card: 'summary_large_image', images: ['/og-image.png'] },
};

// Applied before hydration so a dark-mode reload never flashes light paper.
const THEME_SCRIPT = "try{if(window.localStorage.getItem('marketTheme')==='dark'){document.documentElement.classList.add('dark-mode')}}catch(e){}";

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <head>
        <meta name="theme-color" content="#f3f4f1" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@62..125,400..700&family=IBM+Plex+Mono:wght@400;500&display=swap"
        />
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
