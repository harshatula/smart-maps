import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        sans: ['var(--font-dm-sans)', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['var(--font-dm-mono)', 'ui-monospace', 'monospace'],
      },
      colors: {
        canvas: '#0b0e13',
        surface: {
          DEFAULT: '#121720',
          raised: '#181f2b',
          hover: '#1f2836',
        },
        line: {
          DEFAULT: 'rgba(255, 255, 255, 0.09)',
          strong: 'rgba(255, 255, 255, 0.16)',
        },
        ink: {
          DEFAULT: '#eef2f7',
          muted: '#94a0b2',
          subtle: '#647082',
        },
        route: {
          DEFAULT: '#4da6ff',
          hover: '#73b9ff',
          soft: 'rgba(77, 166, 255, 0.14)',
        },
      },
      boxShadow: {
        floating: '0 8px 28px rgba(0, 0, 0, 0.45), 0 0 0 1px rgba(255, 255, 255, 0.09)',
        popover: '0 14px 36px rgba(0, 0, 0, 0.52), 0 0 0 1px rgba(255, 255, 255, 0.11)',
        sheet: '0 -10px 32px rgba(0, 0, 0, 0.48), 0 -1px 0 rgba(255, 255, 255, 0.09)',
      },
      keyframes: {
        shimmer: {
          '0%': { transform: 'translateX(-100%)' },
          '100%': { transform: 'translateX(100%)' },
        },
      },
      animation: {
        shimmer: 'shimmer 1.5s infinite linear',
      },
    },
  },
  plugins: [],
};

export default config;
