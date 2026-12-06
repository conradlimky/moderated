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
      colors: {
        canvas: 'rgb(var(--canvas) / <alpha-value>)',
        paper: 'rgb(var(--paper) / <alpha-value>)',
        ink: 'rgb(var(--ink) / <alpha-value>)',
        muted: 'rgb(var(--muted) / <alpha-value>)',
        line: 'rgb(var(--line) / <alpha-value>)',
        accent: 'rgb(var(--accent) / <alpha-value>)',
        felt: '#2143c0',
        pin: '#ff5b1a',
      },
      boxShadow: {
        soft: '0 2px 0 rgba(0,0,0,.12), 0 16px 30px -18px rgba(16,19,29,.45)',
      },
      borderRadius: {
        sm: '2px',
        DEFAULT: '3px',
        md: '3px',
        lg: '3px',
        xl: '4px',
        '2xl': '4px',
        '3xl': '6px',
        '4xl': '6px',
      },
      fontFamily: {
        sans: ["'IBM Plex Sans Condensed'", 'system-ui', 'sans-serif'],
        mono: ["'IBM Plex Mono'", 'ui-monospace', 'monospace'],
      },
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
