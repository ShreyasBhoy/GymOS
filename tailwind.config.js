/** GymOS Premium Dark Design System */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        bg: '#101214',
        surface: '#15191C',
        raised: '#1B2024',
        line: '#2A3035',
        ink: '#F5F7F6',
        muted: '#929B9D',

        accent: 'rgb(var(--accent) / <alpha-value>)',

        ok: '#34D399',
        warn: '#FBBF24',
        bad: '#F87171',
        info: '#60A5FA',
      },

      fontFamily: {
        sans: ['"Inter Variable"', 'system-ui', 'sans-serif'],
        display: [
          '"Space Grotesk Variable"',
          '"Inter Variable"',
          'system-ui',
          'sans-serif',
        ],
      },

      boxShadow: {
        card: '0 1px 0 rgb(255 255 255 / 0.025) inset, 0 8px 30px -14px rgb(0 0 0 / 0.7)',
        elevated: '0 12px 40px -16px rgb(0 0 0 / 0.8)',
      },

      borderRadius: {
        xl: '14px',
        '2xl': '18px',
      },
    },
  },
  plugins: [],
}