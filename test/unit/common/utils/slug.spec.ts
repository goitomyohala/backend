import { slugify } from '../../../../src/common/utils/slug';

describe('slugify', () => {
  it('lowercases and hyphenates', () => {
    expect(slugify('Hello World')).toBe('hello-world');
  });

  it('strips diacritics', () => {
    expect(slugify('Café Résumé')).toBe('cafe-resume');
  });

  it('removes special characters', () => {
    expect(slugify('Web & Mobile: Dev!')).toBe('web-mobile-dev');
  });

  it('trims leading/trailing hyphens', () => {
    expect(slugify('  --Test--  ')).toBe('test');
  });

  it('caps length at 120 chars', () => {
    expect(slugify('a'.repeat(200))).toHaveLength(120);
  });
});
