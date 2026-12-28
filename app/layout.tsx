import type { Metadata, Viewport } from 'next'
import { Bebas_Neue, Outfit, JetBrains_Mono } from 'next/font/google'
import Script from 'next/script'
import './globals.css'
import ErrorBoundary from '@/components/ErrorBoundary'
import ServiceWorkerRegister from '@/components/ServiceWorkerRegister'
import { buildSplashScreens, DEFAULT_THEME_COLOR } from '@/lib/pwa'

// Self-hosted at build time (no render-blocking @import waterfall, works offline).
const fontDisplay = Bebas_Neue({
  weight: '400',
  subsets: ['latin'],
  variable: '--font-display',
  display: 'swap',
})

const fontBody = Outfit({
  subsets: ['latin'],
  variable: '--font-body',
  display: 'swap',
})

const fontMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-mono',
  display: 'swap',
})

export const metadata: Metadata = {
  title: 'Perry Hub',
  description: "By Kuro — May our journey end when we isekai'd by truck-kun",
  applicationName: 'Perry Hub',
  manifest: '/manifest.webmanifest',
  formatDetection: { telephone: false, email: false, address: false },
  appleWebApp: {
    capable: true,
    title: 'Perry Hub',
    // Opaque black status bar (NOT 'black-translucent'). On iOS Home Screen web
    // apps, 'black-translucent' with viewport-fit=cover makes the web view one
    // status-bar height shorter than the screen and leaves an unreachable dead
    // band below the bottom tab bar (WebKit bugs 301994 / 313800). With an
    // opaque bar the status bar is drawn by the system in matching black and
    // the page fills the rest of the screen edge-to-edge, including the home
    // indicator area.
    statusBarStyle: 'black',
    // Launch images for every common iPhone / iPad size, so opening the Home
    // Screen app shows the dark brand screen instead of a white flash.
    startupImage: buildSplashScreens().map(({ url, media }) => ({ url, media })),
  },
  icons: {
    icon: [
      { url: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: DEFAULT_THEME_COLOR,
  colorScheme: 'dark',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${fontDisplay.variable} ${fontBody.variable} ${fontMono.variable}`}
    >
      <body>
        <ErrorBoundary>
          {children}
        </ErrorBoundary>
        <ServiceWorkerRegister />
        <Script
          defer
          src="https://umami-chi-murex.vercel.app/script.js"
          data-website-id="d4b9fa9c-ff93-435b-b42c-89e2b48f39a0"
          strategy="afterInteractive"
        />
      </body>
    </html>
  )
}
