import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./lib/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        rift: {
          gold: "#C89B3C",
          "gold-light": "#F0E6D2",
          dark: "#0A0A0F",
          panel: "#111118",
          border: "#2A2A3A",
          blue: "#1E4080",
          "blue-light": "#4A90D9",
        },
      },
      animation: {
        'fade-in': 'fadeIn 0.3s ease-out',
        'slide-up': 'slideUp 0.4s cubic-bezier(0.16, 1, 0.3, 1)',
        'pulse-glow': 'pulseGlow 2s cubic-bezier(0.4, 0, 0.6, 1) infinite',
      },
      keyframes: {
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        slideUp: {
          '0%': { transform: 'translateY(10px)', opacity: '0' },
          '100%': { transform: 'translateY(0)', opacity: '1' },
        },
        pulseGlow: {
          '0%, 100%': { opacity: '1', boxShadow: '0 0 10px rgba(200, 155, 60, 0.2)' },
          '50%': { opacity: '.8', boxShadow: '0 0 20px rgba(200, 155, 60, 0.5)' },
        },
      },
    },
  },
  plugins: [],
};

export default config;
