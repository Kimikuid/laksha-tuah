/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#0f172a',
        // Identitas pink-marun / emas (sejak 2026-12-03). Dulu oranye brand.
        brand: {
          50: '#faf0f3',
          100: '#f3dce3',
          200: '#e3b7c6',
          300: '#c47a93',
          400: '#a63a5c',
          500: '#7c1d3e',
          600: '#5e142e',
          700: '#4a0f24',
          800: '#380b1c',
          900: '#2a0815',
        },
        gold: {
          50: '#fbf6e9',
          100: '#f5eacb',
          200: '#ead9a8',
          300: '#dcc07a',
          400: '#cda44d',
          500: '#bd8a24',
          600: '#9c6e1a',
          700: '#7a5514',
        },
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        display: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        soft: '0 10px 40px -12px rgba(94,20,46,0.25)',
      },
    },
  },
  plugins: [],
}
