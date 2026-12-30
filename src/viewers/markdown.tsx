import { createElement, Fragment, type ReactNode } from 'react';
import { Box } from '@mui/material';
import { alpha } from '@mui/material/styles';
import { PAGE_MAX_PARTS } from './limits';

/**
 * Markdown as a page: headings, lists, quotes, tables, code, bold, italic. It builds elements and
 * never HTML, so nothing in a file can run or load anything. The file can be anybody's: no pattern here
 * looks at the same text again and again, whatever is in it.
 */

const INLINE = /(`[^`]+`)|(\*\*[^*]+\*\*|(?<![\p{L}\p{N}_])__[^_]+__(?![\p{L}\p{N}_]))|(\*[^*\s][^*]*\*|(?<![\p{L}\p{N}_])_[^_\s][^_]*_(?![\p{L}\p{N}_]))|(!?\[[^[\]]*\]\([^)\s[]{1,1000}\))/gu;
const LINK = /\[([^\]]*)\]\(([^)\s]+)\)/;
const BULLET = /^\s*[-*+]\s+(?:\[([ xX])\]\s+)?(.*)$/;
const NUMBER = /^\s*\d+[.)]\s+(.*)$/;
const STARTS = /^(#{1,6}\s|\s*[-*+]\s|\s*\d+[.)]\s|>|```|\|)/;
/** A quote in a quote in a quote: deeper ones are text. */
const DEEPEST = 10;

const TOO_MANY = new Error('too many parts');

/** The parts of a page, or null when there are too many of them. */
export function pageOf(source: string): ReactNode[] | null {
  let parts = 0;
  /** Every element goes through here. */
  const one = (part: ReactNode): ReactNode => {
    parts += 1;
    if (parts > PAGE_MAX_PARTS) throw TOO_MANY;
    return part;
  };
  const each = (all: readonly ReactNode[]): ReactNode => all.map((part, k) => <Fragment key={k}>{part}</Fragment>);

  function inline(text: string): ReactNode {
    const out: ReactNode[] = [];
    let at = 0;
    for (const hit of text.matchAll(INLINE)) {
      const [found, code, bold, italic, link] = hit;
      if (hit.index > at) out.push(text.slice(at, hit.index));
      at = hit.index + found.length;
      if (code) out.push(one(<code>{code.slice(1, -1)}</code>));
      else if (bold) out.push(one(<strong>{inline(bold.slice(2, -2))}</strong>));
      else if (italic) out.push(one(<em>{inline(italic.slice(1, -1))}</em>));
      else {
        const [, label, to] = LINK.exec(link) ?? ['', link, ''];
        // Only links inside Qortal can be followed. Others show where they lead.
        out.push(one(to.startsWith('qortal://') ? <a href={to}>{label || to}</a> : label && label !== to ? `${label} (${to})` : to));
      }
    }
    return at ? each([...out, text.slice(at)]) : text;
  }

  const cells = (line: string): string[] => line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());

  function blocks(text: string, deep: number): ReactNode[] {
    const lines = text.split('\n');
    const out: ReactNode[] = [];
    let i = 0;
    const take = (test: (line: string) => boolean): string[] => {
      const got: string[] = [];
      while (i < lines.length && test(lines[i])) got.push(lines[i++]);
      return got;
    };
    while (i < lines.length) {
      const line = lines[i];
      const heading = /^(#{1,6})\s(.*)$/.exec(line);
      const under = (lines[i + 1] ?? '').trim();
      if (!line.trim()) i++;
      else if (heading) {
        out.push(one(createElement(`h${heading[1].length}`, null, inline(heading[2].trim().replace(/\s#+$/, '')))));
        i++;
      } else if (line.startsWith('```')) {
        i++;
        const code = take((l) => !l.startsWith('```'));
        i++;
        out.push(one(<pre>{code.join('\n')}</pre>));
      } else if (/^([-*_])(\s*\1){2,}$/.test(line.trim())) {
        out.push(one(<hr />));
        i++;
      } else if (line.startsWith('>') && deep < DEEPEST) {
        const quote = take((l) => l.startsWith('>')).map((l) => l.replace(/^>\s?/, ''));
        out.push(one(<blockquote>{each(blocks(quote.join('\n'), deep + 1))}</blockquote>));
      } else if (BULLET.test(line)) {
        const items = take((l) => BULLET.test(l)).map((l) => {
          const [, ticked, text] = BULLET.exec(l) ?? [];
          return one(
            <li style={ticked === undefined ? undefined : { listStyle: 'none', marginInlineStart: '-1.2em' }}>
              {ticked === undefined ? null : ticked === ' ' ? '☐ ' : '☑ '}
              {inline(text)}
            </li>,
          );
        });
        out.push(<ul>{each(items)}</ul>);
      } else if (NUMBER.test(line)) {
        const items = take((l) => NUMBER.test(l)).map((l) => one(<li>{inline(NUMBER.exec(l)?.[1] ?? l)}</li>));
        out.push(<ol>{each(items)}</ol>);
      } else if (line.trim().startsWith('|') && under.includes('-') && /^[\s:|-]+$/.test(under)) {
        const head = cells(line);
        i += 2;
        const rows = take((l) => l.trim().startsWith('|')).map(cells);
        out.push(
          <div className="table" tabIndex={0} role="group">
            <table>
              <thead>
                <tr>{each(head.map((c) => one(<th>{inline(c)}</th>)))}</tr>
              </thead>
              <tbody>{each(rows.map((row) => one(<tr>{each(head.map((_, k) => one(<td>{inline(row[k] ?? '')}</td>)))}</tr>)))}</tbody>
            </table>
          </div>,
        );
      } else {
        // A line that looks like a block but is none is plain text, too: always at least one is taken.
        const text = [lines[i++], ...take((l) => !!l.trim() && !STARTS.test(l))];
        out.push(one(<p>{inline(text.join(' '))}</p>));
      }
    }
    return out;
  }

  try {
    return blocks(source.replace(/\r\n?|[\u2028\u2029]/g, '\n'), 0);
  } catch (e) {
    if (e === TOO_MANY) return null;
    throw e;
  }
}

/** What `pageOf` has made, drawn. */
export function MarkdownPage({ parts }: { parts: readonly ReactNode[] }) {
  return (
    // It is laid out the way its first word is written, not the way Hub is.
    <Box
      dir="auto"
      style={{ textAlign: 'start' }}
      sx={{
        maxWidth: 760,
        mx: 'auto',
        px: { xs: 2, sm: 4 },
        py: 3,
        fontSize: 16,
        lineHeight: 1.6,
        overflowWrap: 'anywhere',
        '& h1, & h2, & h3, & h4, & h5, & h6': { lineHeight: 1.3, mt: 3, mb: 1, fontSize: '1em', fontWeight: 700 },
        '& h1': { fontSize: '1.7em' },
        '& h2': { fontSize: '1.3em' },
        '& h3': { fontSize: '1.1em' },
        '& > :first-of-type': { mt: 0 },
        '& p, & ul, & ol, & pre, & blockquote, & .table': { my: 1.5 },
        // Each paragraph reads in its own direction.
        '& h1, & h2, & h3, & h4, & h5, & h6, & p, & li, & pre, & th, & td': { unicodeBidi: 'plaintext' },
        '& ul, & ol': { paddingInlineStart: 3 },
        '& li': { my: 0.5 },
        '& a': { color: 'primary.main' },
        '& code, & pre': { fontFamily: 'ui-monospace, Consolas, monospace', fontSize: '0.9em', bgcolor: 'action.hover', borderRadius: 1 },
        '& code': { px: 0.5 },
        '& pre': { p: 1.5, overflowX: 'auto' },
        '& blockquote': { mx: 0, paddingInlineStart: 2, borderInlineStart: (theme) => `4px solid ${theme.palette.primary.main}`, color: 'text.secondary' },
        '& .table': { overflowX: 'auto' },
        '& table': { borderCollapse: 'collapse' },
        // A narrow column keeps its words whole: a wide table scrolls sideways instead.
        '& th, & td': { border: 1, borderColor: (theme) => alpha(theme.palette.text.secondary, 0.35), px: 1.5, py: 0.75, textAlign: 'start', overflowWrap: 'break-word' },
        '& th': { bgcolor: 'action.hover', fontWeight: 650 },
        '& hr': { border: 0, borderTop: 1, borderColor: 'divider', my: 3 },
      }}
    >
      {parts.map((part, k) => (
        <Fragment key={k}>{part}</Fragment>
      ))}
    </Box>
  );
}
