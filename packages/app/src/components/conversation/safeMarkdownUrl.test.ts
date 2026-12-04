import { describe, expect, it } from 'vitest';
import { safeMarkdownUrl } from './safeMarkdownUrl';

describe('safeMarkdownUrl', () => {
  it('keeps https, http, mailto, and relative links', () => {
    expect(safeMarkdownUrl('https://convolab.us/study')).toBe('https://convolab.us/study');
    expect(safeMarkdownUrl('http://example.com')).toBe('http://example.com');
    expect(safeMarkdownUrl('mailto:hello@convolab.us')).toBe('mailto:hello@convolab.us');
    expect(safeMarkdownUrl('/practice')).toBe('/practice');
    expect(safeMarkdownUrl('#coach')).toBe('#coach');
  });

  it('drops javascript, data, and protocol-relative URLs', () => {
    expect(safeMarkdownUrl('javascript:alert(1)')).toBe('');
    expect(safeMarkdownUrl('JavaScript:alert(document.cookie)')).toBe('');
    expect(safeMarkdownUrl('data:text/html,<script>alert(1)</script>')).toBe('');
    expect(safeMarkdownUrl('//evil.example')).toBe('');
    expect(safeMarkdownUrl('vbscript:msgbox(1)')).toBe('');
  });
});
