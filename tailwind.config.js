/** @type {import('tailwindcss').Config} */
export default {
  content: [
    './index.html',
    './src/**/*.{ts,tsx}',
    './admin/src/**/*.{ts,tsx}',
    './admin/index.html',
    // the old build is kept for reference until the final cleanup; never scan it
    '!./backup/**',
    '!./legacy/**',
  ],
  theme: {
    extend: {
      // every value comes from src/styles/tokens.css, the one style file
      colors: Object.fromEntries(['felt', 'felt-d', 'felt-l', 'pin', 'pin-d', 'pin-l', 'ink', 'muted', 'line', 'canvas', 'paper', 'tag', 'ok', 'bad']
        .map((name) => [name, `rgb(var(--${name}) / <alpha-value>)`])),
      boxShadow: { soft: 'var(--shadow-soft)' },
      borderRadius: {
        sm: 'var(--r-sm)',
        DEFAULT: 'var(--r)',
        md: 'var(--r)',
        lg: 'var(--r)',
        xl: 'var(--r-lg)',
        '2xl': 'var(--r-lg)',
        '3xl': 'var(--r-xl)',
        '4xl': 'var(--r-xl)',
        full: 'var(--r-xl)',
      },
      fontFamily: { sans: ['var(--sans)'], mono: ['var(--mono)'], display: ['var(--display)'] },
      keyframes: {
        'dropdown-in': {
          '0%': { opacity: '0', transform: 'scale(0.95)' },
          '100%': { opacity: '1', transform: 'scale(1)' },
        },
        'dropdown-out': {
          '0%': { opacity: '1', transform: 'scale(1)' },
          '100%': { opacity: '0', transform: 'scale(0.95)' },
        },
      },
      animation: {
        'dropdown-in': 'dropdown-in 120ms ease-out',
        'dropdown-out': 'dropdown-out 100ms ease-in forwards',
      },
    },
  },
  plugins: [],
};
