import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{ts,tsx}', './tests/**/*.{ts,tsx}', './e2e/**/*.{ts,tsx}'],
  corePlugins: {
    // The preserved AgriTech brand stylesheet supplies the reset and base
    // typography. Preflight would override that brand layer.
    preflight: false,
  },
  theme: {
    extend: {
      colors: {
        paddy: {
          gold: '#71AC1A',
          green: '#093B18',
          cream: '#FBFAF4',
          husk: '#EEF2E7',
          leaf: '#71AC1A',
          shoot: '#D8E9B6',
          soil: '#646D5D',
          terracotta: '#B8613D',
          ink: '#17231A',
        },
      },
      fontFamily: {
        sans: ['var(--font-inter)', 'Inter', 'system-ui', 'sans-serif'],
        display: ['var(--font-bricolage)', 'Bricolage Grotesque', 'sans-serif'],
      },
      boxShadow: {
        card: '0 18px 40px -28px rgba(9, 59, 24, 0.35)',
        lift: '0 24px 60px -30px rgba(23, 35, 26, 0.35)',
      },
      borderRadius: {
        card: '28px',
        image: '24px',
      },
      keyframes: {
        'fade-up': {
          '0%': { opacity: '0', transform: 'translateY(18px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        marquee: {
          '0%': { transform: 'translateX(0)' },
          '100%': { transform: 'translateX(-50%)' },
        },
        float: {
          '0%, 100%': { transform: 'translateY(0)' },
          '50%': { transform: 'translateY(-8px)' },
        },
      },
      animation: {
        'fade-up': 'fade-up 600ms ease-out both',
        marquee: 'marquee 32s linear infinite',
        float: 'float 6s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};

export default config;
