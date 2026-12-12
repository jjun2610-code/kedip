/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        // Tema utama: biru muda (50-300 latar/aksen, 600-700 tombol & navigasi aktif, 900 navy untuk judul)
        brand: { 50: '#f0f8ff', 100: '#dff0ff', 200: '#bde0fe', 300: '#8ecbfb', 400: '#56b0f6', 500: '#2d93ec', 600: '#1b78d4', 700: '#1565b8', 800: '#154f8f', 900: '#12355f' },
        surface: '#eef6ff',
      },
      boxShadow: { soft: '0 1px 2px rgba(18,53,95,.05), 0 4px 14px rgba(45,147,236,.08)' },
    },
  },
  plugins: [],
}
