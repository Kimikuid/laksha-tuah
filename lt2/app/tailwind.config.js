/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        // Identitas Laksha live (theme.css @theme): marun utama = brand-700
        // #7c1d3e, BUKAN brand-500. Skala ini HARUS yang live — file layar
        // live memakai bg-brand-700/bg-brand-800/bg-brand-50 dst.
        ink: '#2b2326',
        brand: {
          50: '#faf3f4',
          100: '#f5e2e7',
          200: '#ebc6d0',
          300: '#dda0b2',
          400: '#c4718d',
          500: '#a63a5c',
          600: '#8f2547',
          700: '#7c1d3e',
          800: '#5e142e',
          900: '#471022',
        },
        gold: {
          50: '#fbf7ea',
          100: '#f6edcb',
          200: '#ead9a8',
          300: '#dec887',
          400: '#cca53f',
          500: '#bd8a24',
          600: '#a1761f',
          700: '#85611b',
          800: '#6e5013',
          900: '#57400f',
        },
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'sans-serif'],
        display: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'sans-serif'],
      },
      boxShadow: {
        soft: '0 12px 34px -16px rgba(94, 20, 46, 0.18)',
      },
    },
  },
  plugins: [],
}
