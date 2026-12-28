/** @type {import('tailwindcss').Config} */
module.exports = {
  // Only apply hover: styles on devices that actually hover (iOS Safari keeps
  // :hover stuck on the last-tapped element otherwise).
  future: {
    hoverOnlyWhenSupported: true,
  },
  content: [
    './app/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      fontFamily: {
        display: ['var(--font-display)'],
        body: ['var(--font-body)'],
        mono: ['var(--font-mono)'],
      },
      colors: {
        // Themed tokens — driven by :root custom properties (see globals.css).
        accent: 'rgb(var(--accent-rgb) / <alpha-value>)',
        'accent-ink': 'var(--accent-ink)',
        app: 'var(--bg)',
        surface: 'var(--surface)',
        surface2: 'var(--surface-2)',
        // Legacy palette kept so untouched components keep compiling.
        ink: {
          950: '#06060A',
          900: '#0C0C12',
          800: '#13131C',
          700: '#1C1C28',
          600: '#4a5568',
        },
        gold: {
          300: '#F5D88A',
          400: '#ECC84A',
          500: '#D4A017',
          600: '#B8860B',
        },
        silver: {
          400: '#c8c8d8',
          500: '#a8a8c0',
          600: '#8888a8',
        },
        crimson: {
          400: '#E85D7A',
          500: '#D44060',
        },
      },
      animation: {
        'fade-up': 'fadeUp 0.5s ease forwards',
        'shimmer': 'shimmer 2s linear infinite',
        'pulse-slow': 'pulse 3s ease-in-out infinite',
      },
      keyframes: {
        fadeUp: {
          from: { opacity: '0', transform: 'translateY(12px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
        shimmer: {
          '0%': { backgroundPosition: '-200% 0' },
          '100%': { backgroundPosition: '200% 0' },
        },
      },
    },
  },
  plugins: [],
}
