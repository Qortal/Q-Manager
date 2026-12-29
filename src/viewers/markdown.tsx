import { createElement, Fragment, type ReactNode } from 'react';
import { Box } from '@mui/material';
import { alpha } from '@mui/material/styles';

/**
 * Markdown as a page: headings, lists, quotes, tables, code, bold, italic. It builds elements and
 * never HTML, so nothing in a file can run or load anything.
 */

const INLINE = /(`[^`]+`)|(\*\*[^*]+\*\*|__[^_]+__)|(\*[^*\s][^*]*\*|_[^_\s][^_]*_)|(!?\[[^\]]*\]\([^)\s]+\))/;

function inline(text: string): ReactNode {
  const hit = INLINE.exec(text);
  if (!hit) return text;
  const [found, code, bold, italic, link] = hit;
  let mid: ReactNode;
  if (code) mid = <code>{code.slice(1, -1)}</code>;
  else if (bold) mid = <strong>{inline(bold.slice(2, -2))}</strong>;
  else if (italic) mid = <em>{inline(italic.slice(1, -1))}</em>;
  else {
    const [, label, to] = /\[([^\]]*)\]\(([^)\s]+)\)/.exec(link) ?? ['', link, ''];
    // Only links inside Qortal can be followed. Others show where they lead.
    mid = to.startsWith('qortal://') ? <a href={to}>{label || to}</a> : label && label !== to ? `${label} (${to})` : to;
  }
  return (
    <>
      {text.slice(0, hit.index)}
      {mid}
      {inline(text.slice(hit.index + found.length))}
    </>
  );
}

const cells = (line: string): string[] => line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
const BULLET = /^\s*[-*+]\s+(?:\[([ xX])\]\s+)?(.*)$/;
const NUMBER = /^\s*\d+[.)]\s+(.*)$/;
const STARTS = /^(#{1,6}\s|\s*[-*+]\s|\s*\d+[.)]\s|>|```|\|)/;

function blocks(source: string): ReactNode[] {
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  const out: ReactNode[] = [];
  let i = 0;
  const take = (test: (line: string) => boolean): string[] => {
    const got: string[] = [];
    while (i < lines.length && test(lines[i])) got.push(lines[i++]);
    return got;
  };
  while (i < lines.length) {
    const line = lines[i];
    const heading = /^(#{1,6})\s+(.*?)\s*#*$/.exec(line);
    if (!line.trim()) i++;
    else if (heading) {
      out.push(createElement(`h${heading[1].length}`, null, inline(heading[2])));
      i++;
    } else if (line.startsWith('```')) {
      i++;
      const code = take((l) => !l.startsWith('```'));
      i++;
      out.push(<pre>{code.join('\n')}</pre>);
    } else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      out.push(<hr />);
      i++;
    } else if (line.startsWith('>')) out.push(<blockquote>{blocks(take((l) => l.startsWith('>')).map((l) => l.replace(/^>\s?/, '')).join('\n')).map((b, k) => <Fragment key={k}>{b}</Fragment>)}</blockquote>);
    else if (BULLET.test(line)) {
      out.push(
        <ul>
          {take((l) => BULLET.test(l)).map((l, k) => {
            const [, ticked, text] = BULLET.exec(l) ?? [];
            return (
              <li key={k} style={ticked === undefined ? undefined : { listStyle: 'none', marginInlineStart: '-1.2em' }}>
                {ticked === undefined ? null : ticked === ' ' ? '☐ ' : '☑ '}
                {inline(text)}
              </li>
            );
          })}
        </ul>,
      );
    } else if (NUMBER.test(line)) out.push(<ol>{take((l) => NUMBER.test(l)).map((l, k) => <li key={k}>{inline(NUMBER.exec(l)?.[1] ?? l)}</li>)}</ol>);
    else if (line.trim().startsWith('|') && /^\s*\|?[\s:|-]+\|?\s*$/.test(lines[i + 1] ?? '')) {
      const head = cells(line);
      i += 2;
      const rows = take((l) => l.trim().startsWith('|')).map(cells);
      out.push(
        <div className="table" tabIndex={0} role="group">
          <table>
            <thead>
              <tr>
                {head.map((c, k) => (
                  <th key={k}>{inline(c)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, r) => (
                <tr key={r}>
                  {head.map((_, k) => (
                    <td key={k}>{inline(row[k] ?? '')}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
    } else {
      // A line that looks like a block but is none is plain text, too: always at least one is taken.
      const text = [lines[i++], ...take((l) => !!l.trim() && !STARTS.test(l))];
      out.push(<p>{inline(text.join(' '))}</p>);
    }
  }
  return out;
}

export function Markdown({ text }: { text: string }) {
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
      {blocks(text).map((b, k) => (
        <Fragment key={k}>{b}</Fragment>
      ))}
    </Box>
  );
}
