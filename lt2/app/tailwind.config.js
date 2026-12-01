/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#0f172a',
        brand: {
          50: '#fff8ed',
          100: '#ffedcf',
          200: '#ffd896',
          300: '#ffbc58',
          400: '#fb9a26',
          500: '#ee7d0c',
          600: '#c75f07',
          700: '#9e470a',
          800: '#7f3a0e',
          900: '#6a310f',
        },
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        display: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        soft: '0 10px 40px -12px rgba(15,23,42,0.18)',
      },
    },
  },
  plugins: [],
}
