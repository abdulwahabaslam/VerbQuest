const channel = (name) => `rgb(var(--${name}) / <alpha-value>)`;

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        paper: channel('paper'),
        surface: channel('surface'),
        raised: channel('raised'),
        ink: channel('ink'),
        muted: channel('muted'),
        line: channel('line'),
        signal: channel('signal'),
        accent: channel('accent'),
        good: channel('good'),
        warn: channel('warn'),
      },
      fontFamily: {
        display: ['"Iowan Old Style"', '"Palatino Linotype"', 'Palatino', '"Book Antiqua"', 'Georgia', 'serif'],
        sans: ['system-ui', '-apple-system', '"Segoe UI"', 'Roboto', '"Noto Sans"', '"Noto Nastaliq Urdu"', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
