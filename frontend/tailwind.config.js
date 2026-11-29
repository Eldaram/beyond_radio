/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{vue,js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        beyond: {
          100: '#E2F6F5',
          300: '#7DD3D1',
          400: '#5BC0BE',
          700: '#3A506B',
          900: '#1C2541',
          950: '#0B132B'
        }
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'sans-serif']
      }
    }
  },
  plugins: []
};
