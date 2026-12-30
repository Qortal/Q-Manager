/**
 * The rule for the size of everything that can be tapped, for e2e/screens.mjs. Runs in the page:
 *
 *   const small = await page.evaluate(smallTargets, vp.mobile ? 44 : 40);
 *
 * Every visible control a pointer can hit counts, not only <button>: links, inputs, selects and
 * the interactive ARIA roles (button, link, tab, combobox, checkbox, radio, switch, menuitem*,
 * option, slider, spinbutton, treeitem). The rule is 44 px on phones and 40 px with a
 * mouse, stricter than WCAG 2.2's 24 px (2.5.8).
 *
 * What is measured is the area a pointer hits: an input's outlined field (MUI's InputBase root,
 * which focuses its input on a click anywhere), or the round button around a checkbox's, radio's
 * or switch's hidden input. Not counted: controls that aren't shown (display none, visibility
 * hidden, opacity 0 on it or a parent, pointer-events none, aria-hidden or inert, or 2 px or less
 * across: visually hidden "skip" text), a link inside a sentence (WCAG's inline exception), and a
 * treeitem that takes no focus: the tree is then one tab stop, its rows are labels, and what acts
 * (a fold row, "Show more") is a button of its own, which is counted (the JSON tree).
 *
 * Returns one "label WxH" line per small target.
 */
export function smallTargets(min) {
  const SELECTOR = [
    'button',
    'a[href]',
    'input:not([type=hidden])',
    'select',
    'textarea',
    'summary',
    ...['button', 'link', 'tab', 'combobox', 'checkbox', 'radio', 'switch', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'option', 'slider', 'spinbutton', 'treeitem'].map(
      (r) => `[role=${r}]`,
    ),
  ].join(', ');
  const label = (el) =>
    (el.getAttribute('aria-label') || el.textContent || el.getAttribute('title') || el.getAttribute('name') || el.tagName.toLowerCase())
      .toString()
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 40);
  const shown = (el) => {
    if (el.closest('[aria-hidden="true"], [inert]')) return false;
    for (let n = el; n && n !== document.documentElement; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') return false;
    }
    return getComputedStyle(el).pointerEvents !== 'none';
  };
  const inSentence = (el) => {
    if (el.tagName !== 'A' || getComputedStyle(el).display !== 'inline') return false;
    const own = (el.textContent || '').trim().length;
    const around = (el.parentElement?.textContent || '').trim().length;
    return around > own;
  };
  const measured = new Set();
  const out = [];
  for (const el of document.querySelectorAll(SELECTOR)) {
    const native = el.tagName === 'INPUT' || el.tagName === 'TEXTAREA';
    const hit = (native && el.closest('.MuiInputBase-root, .MuiButtonBase-root')) || el;
    if (measured.has(hit)) continue;
    measured.add(hit);
    if (!shown(el) || inSentence(el)) continue;
    if (el.getAttribute('role') === 'treeitem' && !el.hasAttribute('tabindex')) continue;
    const r = hit.getBoundingClientRect();
    if (r.width <= 2 || r.height <= 2) continue;
    if (r.width < min - 0.5 || r.height < min - 0.5) out.push(`${label(el)} ${Math.round(r.width)}x${Math.round(r.height)}`);
  }
  return out;
}
