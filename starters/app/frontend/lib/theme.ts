/**
 * Light / dark mode. The colours are in app/globals.css (`html.dark`); this only switches the class
 * and remembers the choice per browser. No choice yet = follow the system setting.
 */
export type Theme = 'light' | 'dark';
export const THEME_KEY = 'app-theme';

export function currentTheme(): Theme {
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
}

export function applyTheme(theme: Theme): void {
  document.documentElement.classList.toggle('dark', theme === 'dark');
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // private mode: the choice is just not remembered
  }
}

/** Runs in <head> before the page paints, so a dark-mode user never sees a white flash. */
export const themeScript = `try{var t=localStorage.getItem('${THEME_KEY}');if(t==='dark'||(!t&&matchMedia('(prefers-color-scheme: dark)').matches))document.documentElement.classList.add('dark')}catch(e){}`;
