import { sanitizeRichHtml } from '../../../../src/common/utils/sanitize';

describe('sanitizeRichHtml', () => {
  it('strips script tags and their content', () => {
    const out = sanitizeRichHtml('<p>hi</p><script>alert(1)</script>');
    expect(out).not.toContain('script');
    expect(out).not.toContain('alert');
    expect(out).toContain('<p>hi</p>');
  });

  it('removes javascript: URIs from links and images', () => {
    const out = sanitizeRichHtml(
      '<a href="javascript:alert(1)">x</a><img src="javascript:alert(2)">',
    );
    expect(out).not.toContain('javascript:');
  });

  it('adds rel="noopener noreferrer" to links', () => {
    const out = sanitizeRichHtml('<a href="https://example.com">x</a>');
    expect(out).toContain('rel="noopener noreferrer"');
  });

  it('allows safe formatting tags', () => {
    const out = sanitizeRichHtml(
      '<h2>Title</h2><p><strong>bold</strong> <em>italic</em></p><ul><li>one</li></ul>',
    );
    expect(out).toContain('<h2>Title</h2>');
    expect(out).toContain('<strong>bold</strong>');
    expect(out).toContain('<li>one</li>');
  });

  it('strips event handler attributes and iframes', () => {
    const out = sanitizeRichHtml(
      '<p onclick="alert(1)">x</p><iframe src="https://evil.example"></iframe>',
    );
    expect(out).not.toContain('onclick');
    expect(out).not.toContain('iframe');
  });
});
