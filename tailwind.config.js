/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'Noto Sans Sinhala', 'Noto Sans Tamil', 'system-ui', '-apple-system', 'sans-serif'],
        display: ['Plus Jakarta Sans', 'Inter', 'Noto Sans Sinhala', 'Noto Sans Tamil', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        // Dynamic CSS-variable driven company brand color
        brand: {
          DEFAULT: 'rgb(var(--brand-rgb) / <alpha-value>)',
          50: 'rgb(var(--brand-rgb) / 0.08)',
          100: 'rgb(var(--brand-rgb) / 0.15)',
          200: 'rgb(var(--brand-rgb) / 0.25)',
          500: 'rgb(var(--brand-rgb) / <alpha-value>)',
          600: 'rgb(var(--brand-rgb) / <alpha-value>)',
        },
      },
      boxShadow: {
        'soft': '0 10px 30px -10px rgba(15, 23, 42, 0.1)',
        'floating': '0 20px 40px -15px rgba(15, 23, 42, 0.16)',
      },
      opacity: {
        12: '0.12',
        88: '0.88',
        92: '0.92',
      },
    },
  },
  plugins: [],
}
