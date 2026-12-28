import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Markdown } from './markdown';

describe('Markdown', () => {
  it('shows headings, lists, tables and emphasis', () => {
    render(<Markdown text={'# Buns\n\nStir **well** and *slowly*.\n\n- flour\n- [x] sugar\n\n1. mix\n2. bake\n\n| Who | What |\n|---|---|\n| Lea | cake |\n'} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Buns' })).toBeVisible();
    expect(screen.getByText('well').tagName).toBe('STRONG');
    expect(screen.getByText('slowly').tagName).toBe('EM');
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['flour', '☑ sugar', 'mix', 'bake']);
    expect(within(screen.getByRole('table')).getByRole('cell', { name: 'cake' })).toBeVisible();
  });

  it('never makes HTML of what is in the file, and loads nothing', () => {
    const { container } = render(<Markdown text={'<img src=x onerror=alert(1)> <script>bad()</script>\n\n![photo](https://example.org/a.png) and [shop](https://example.org)\n\n[inside](qortal://APP/Q-Tube) [bad](javascript:alert(1))'} />);
    expect(container.querySelector('img, script, iframe')).toBeNull();
    expect(container.textContent).toContain('<img src=x onerror=alert(1)>');
    expect(container.textContent).toContain('shop (https://example.org)');
    expect([...container.querySelectorAll('a')].map((a) => a.getAttribute('href'))).toEqual(['qortal://APP/Q-Tube']);
  });

  it('comes to an end whatever is in it', () => {
    const { container } = render(<Markdown text={'| no table\n#no heading\n```\nopen code\n> '} />);
    expect(container.textContent).toContain('| no table');
    expect(container.textContent).toContain('open code');
  });
});
