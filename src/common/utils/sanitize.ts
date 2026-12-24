import xss from 'xss';

/**
 * Allowlist HTML sanitizer (js-xss) for admin-authored rich text such as
 * blog bodies. Applied on write so stored content is safe to render via
 * dangerouslySetInnerHTML on the public site.
 */

const WHITE_LIST: { [tag: string]: string[] } = {
  h1: [], h2: [], h3: [], h4: [], h5: [], h6: [],
  p: [], a: ['href', 'title', 'target'],
  ul: [], ol: [], li: [], blockquote: [], pre: [], code: [],
  strong: [], em: [], b: [], i: [], u: [], s: [], sub: [], sup: [],
  br: [], hr: [],
  span: ['class'], div: ['class'], section: ['class'], article: ['class'],
  table: [], thead: [], tbody: [], tr: [], th: [], td: [],
  img: ['src', 'alt', 'title', 'width', 'height'],
  figure: [], figcaption: [],
};

export function sanitizeRichHtml(dirty: string): string {
  const clean = xss(dirty, {
    whiteList: WHITE_LIST,
    // Drop the *contents* of these tags too, not just the tags.
    stripIgnoreTagBody: ['script', 'style', 'iframe', 'object', 'embed', 'form'],
  });

  // Force rel="noopener noreferrer" on every anchor (js-xss has no attr hook
  // for adding new attributes).
  return clean.replace(/<a(?![^>]*\brel=)/gi, '<a rel="noopener noreferrer"');
}
