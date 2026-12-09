/**
 * Colours are ROLES, not paint: every page and component uses these names only (a test refuses
 * `bg-zinc-100`, `text-red-600`, hex codes...). The values live in app/globals.css as CSS variables,
 * one set for light (default) and one for `html.dark`, so dark mode and a new brand colour are a
 * change in one file. Rules: frontend/docs/HOW_WE_BUILD_UI.md.
 */
const role = (name) => `rgb(var(--${name}) / <alpha-value>)`;

/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        page: role('page'), // the background behind everything
        surface: role('surface'), // cards, panels, sidebar, dialogs
        sunken: role('sunken'), // inputs, chips, ghost buttons, table header
        line: role('line'), // borders and dividers
        ink: role('ink'), // main text
        muted: role('muted'), // secondary text
        faint: role('faint'), // hints, placeholders, labels in caps
        accent: { DEFAULT: role('accent'), strong: role('accent-strong'), ink: role('accent-ink') }, // brand; accent-ink = text on accent
        danger: role('danger'),
        success: role('success'),
        warning: role('warning'),
        info: role('info'),
        scrim: role('scrim'), // the dark layer behind a drawer or dialog, dark in both modes
      },
      fontFamily: {
        sans: ['var(--font-sans)', 'system-ui', 'sans-serif'],
        display: ['var(--font-display)', 'Impact', 'sans-serif'], // page titles and big numbers
        mono: ['var(--font-mono)', 'ui-monospace', 'monospace'], // eyebrows, ids, codes
      },
      borderRadius: { xl: '0.875rem', '2xl': '1.25rem', '3xl': '1.75rem' },
    },
  },
  plugins: [],
};
