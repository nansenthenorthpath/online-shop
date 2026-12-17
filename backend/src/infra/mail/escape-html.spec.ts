import { escapeHtml } from './escape-html';

describe('escapeHtml (HTML injection into emails)', () => {
  it.each([
    ['Kyiv', 'Kyiv'],
    ['Хрещатик, 1', 'Хрещатик, 1'],
    ['<script>alert(1)</script>', '&lt;script&gt;alert(1)&lt;/script&gt;'],
    ['<img src=x onerror=alert(1)>', '&lt;img src=x onerror=alert(1)&gt;'],
    [
      '"><a href="https://evil.test">pay</a>',
      '&quot;&gt;&lt;a href=&quot;https://evil.test&quot;&gt;pay&lt;/a&gt;',
    ],
    ["O'Neil & Co", 'O&#39;Neil &amp; Co'],
    ['&lt;', '&amp;lt;'],
  ])('%s', (raw, expected) => {
    expect(escapeHtml(raw)).toBe(expected);
  });
});
