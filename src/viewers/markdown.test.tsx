import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PAGE_MAX_PARTS } from './limits';
import { MarkdownPage, pageOf } from './markdown';

const draw = (text: string) => render(<MarkdownPage parts={pageOf(text) ?? []} />);

describe('Markdown', () => {
  it('shows headings, lists, tables and emphasis', () => {
    draw('# Buns\n\nStir **well** and *slowly*.\n\n- flour\n- [x] sugar\n\n1. mix\n2. bake\n\n| Who | What |\n|---|---|\n| Lea | cake |\n');
    expect(screen.getByRole('heading', { level: 1, name: 'Buns' })).toBeVisible();
    expect(screen.getByText('well').tagName).toBe('STRONG');
    expect(screen.getByText('slowly').tagName).toBe('EM');
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['flour', '☑ sugar', 'mix', 'bake']);
    expect(within(screen.getByRole('table')).getByRole('cell', { name: 'cake' })).toBeVisible();
  });

  it('never makes HTML of what is in the file, and loads nothing', () => {
    const { container } = draw('<img src=x onerror=alert(1)> <script>bad()</script>\n\n![photo](https://example.org/a.png) and [shop](https://example.org)\n\n[inside](qortal://APP/Q-Tube) [bad](javascript:alert(1))');
    expect(container.querySelector('img, script, iframe')).toBeNull();
    expect(container.textContent).toContain('<img src=x onerror=alert(1)>');
    expect(container.textContent).toContain('shop (https://example.org)');
    expect([...container.querySelectorAll('a')].map((a) => a.getAttribute('href'))).toEqual(['qortal://APP/Q-Tube']);
  });

  it('comes to an end whatever is in it', () => {
    const { container } = draw('| no table\n#no heading\n```\nopen code\n> ');
    expect(container.textContent).toContain('| no table');
    expect(container.textContent).toContain('open code');
  });

  it('leaves names with underscores alone, and what belongs to a heading', () => {
    const { container } = draw('# C#\n\n## Tents ##\n\nread_me_first.md, größe_in_m and __init__ and _slowly_\n\n| a line\n   \n');
    expect(screen.getAllByRole('heading').map((h) => h.textContent)).toEqual(['C#', 'Tents']);
    expect([...container.querySelectorAll('strong, em')].map((e) => e.textContent)).toEqual(['init', 'slowly']);
    expect(container.querySelector('table')).toBeNull();
  });

  it.each([
    ['a table of nothing', (n: number) => `|\n${' '.repeat(n)}x`],
    ['a line for a table', (n: number) => `|\n${'-'.repeat(n)}x`],
    ['a heading of spaces', (n: number) => `# a${' '.repeat(n)}b`],
    ['a heading of marks', (n: number) => `# a ${'#'.repeat(n)}b`],
    ['a line for a rule', (n: number) => `${'- '.repeat(n / 2)}x`],
    ['a list of spaces', (n: number) => `- ${' '.repeat(n)}a\u2028b`],
    ['brackets', (n: number) => '['.repeat(n)],
    ['open links', (n: number) => '[a]('.repeat(n / 4)],
    ['deep quotes', (n: number) => '>'.repeat(n)],
    ['stars', (n: number) => '*a '.repeat(n / 3)],
    ['underscores', (n: number) => '__a '.repeat(n / 4)],
  ])('no file stops the app: %s', (_, text) => {
    // A megabyte is the most that is read. What looks at the same text again and again needs minutes for it.
    const long = text(1_000_000);
    const parts = pageOf(long);
    if (parts) render(<MarkdownPage parts={parts} />);
  });

  it('gives up on a page with too many parts, before it takes all the memory', () => {
    expect(pageOf('a\n\n'.repeat(PAGE_MAX_PARTS))).toHaveLength(PAGE_MAX_PARTS);
    expect(pageOf('a\n\n'.repeat(PAGE_MAX_PARTS + 1))).toBeNull();
    expect(pageOf('`a`'.repeat(PAGE_MAX_PARTS))).toBeNull();
    // A thousand columns, and 400,000 rows of them.
    expect(pageOf(`${'|a'.repeat(1000)}\n|-|\n${'|\n'.repeat(400_000)}`)).toBeNull();
  });
});
