import { readFileSync, readdirSync, statSync } from 'fs';
import { join, relative } from 'path';

/**
 * The UI rules from docs/HOW_WE_BUILD_UI.md that a machine can check. If this fails, use the theme
 * roles (bg-surface, text-muted, text-danger...) and the pieces in components/ui instead.
 */
const root = join(__dirname, '..');
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : /\.tsx?$/.test(name) ? [path] : [];
  });
const sources = ['app', 'components'].flatMap((d) => files(join(root, d))).map((f) => ({ file: relative(root, f), text: readFileSync(f, 'utf8') }));

const PALETTE = /\b(?:bg|text|border|ring|outline|from|via|to|fill|stroke|divide|placeholder|shadow|decoration|accent|caret)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|white|black)(?:-\d{2,3})?\b/;
const RULES: [string, RegExp][] = [
  ['raw Tailwind palette colour (use a theme role: bg-surface, text-muted, text-danger...)', PALETTE],
  ['hex or rgb colour in code (colours live in app/globals.css)', /#[0-9a-fA-F]{3,8}\b|rgba?\(\s*\d/],
  ['browser dialog (use Sheet or ConfirmDialog from components/ui/sheet)', /\bwindow\.(?:confirm|alert|prompt)\(|(?<![\w.])(?:confirm|alert|prompt)\(/],
  ['inline style colour (use a class with a theme role)', /style=\{\{[^}]*(?:color|background)/],
];

describe('UI rules (docs/HOW_WE_BUILD_UI.md)', () => {
  it.each(RULES)('no %s', (_, pattern) => {
    const hits = sources.flatMap(({ file, text }) => text.split('\n').flatMap((line, i) => (pattern.test(line) ? [`${file}:${i + 1}  ${line.trim()}`] : [])));
    expect(hits).toEqual([]);
  });
  it('every page under app/dashboard starts with <Page> and a <PageHeader>, so all screens line up', () => {
    const pages = sources.filter(({ file }) => /^app\/dashboard\/.+\/page\.tsx$|^app\/dashboard\/page\.tsx$/.test(file.split('\\').join('/')));
    expect(pages.length).toBeGreaterThan(0);
    for (const { file, text } of pages) {
      expect(text, `${file} uses <Page>`).toMatch(/<Page[\s>]/);
      expect(text, `${file} has a <PageHeader> (or says it is an admins-only screen)`).toMatch(/<PageHeader|<EmptyState/);
    }
  });
});
