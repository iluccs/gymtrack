/** @type {import('tailwindcss').Config} */
// GymTrack — tokens semânticos. As cores vêm das variáveis CSS de src/index.css
// (triplets RGB), então tema claro/escuro troca tudo sem classes `dark:`.
const v = (name) => `rgb(var(--c-${name}) / <alpha-value>)`;

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // semânticos
        canvas: v('bg'),
        surface: v('surface'),
        elevated: v('elevated'),
        line: v('line'),
        fg: v('text'),
        muted: v('muted'),
        subtle: v('subtle'),
        brand: { DEFAULT: v('brand'), text: v('brand-text'), on: v('on-brand') },
        success: v('success'),
        warning: v('warning'),
        danger: v('danger'),
        // aliases legados (mantidos para telas ainda não migradas)
        ink: {
          950: v('bg'),
          900: v('surface'),
          800: v('elevated'),
          700: v('line'),
          500: v('subtle'),
          400: v('muted'),
          100: v('text'),
        },
      },
      fontFamily: {
        sans: ['"Inter Variable"', 'Inter', '-apple-system', 'BlinkMacSystemFont', 'system-ui', 'sans-serif'],
        display: ['Sora', '"Inter Variable"', '-apple-system', 'BlinkMacSystemFont', 'system-ui', 'sans-serif'],
      },
      fontSize: {
        // escala tipográfica [tamanho, altura de linha]
        caption: ['12px', '16px'],
        footnote: ['13px', '18px'],
        body: ['15px', '22px'],
        callout: ['16px', '22px'],
        headline: ['17px', '24px'],
        title3: ['20px', '26px'],
        title2: ['22px', '28px'],
        title1: ['28px', '34px'],
        hero: ['40px', '44px'],
      },
      borderRadius: {
        field: '10px',
        btn: '12px',
        card: '16px',
        sheet: '24px',
      },
      minHeight: { tap: '44px' },
      minWidth: { tap: '44px' },
      transitionDuration: { fast: '120ms', base: '180ms', slow: '240ms' },
    },
  },
  plugins: [],
};
