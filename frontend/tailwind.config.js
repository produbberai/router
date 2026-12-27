/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        ink: '#080b14',
        panel: '#101522',
        line: '#20283a',
        muted: '#8993a8',
        cyan: '#55e6ff',
        violet: '#9b7bff',
      },
      boxShadow: {
        glow: '0 0 28px rgba(85,230,255,.12)',
      },
    },
  },
  plugins: [],
}
