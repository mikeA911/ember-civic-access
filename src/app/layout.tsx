import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'Ember Civic Access',
  description: 'An AI front desk for a public non-emergency line, built on Ember.',
  robots: { index: false, follow: false },
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  )
}
