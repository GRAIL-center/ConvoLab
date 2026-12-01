import { describe, expect, it } from 'vitest';
import { parseSiteBanner } from './parseSiteBanner';

describe('parseSiteBanner', () => {
  it('keeps script and javascript URLs as text', () => {
    const input = 'Hello <script>alert(1)</script> <a href="javascript:alert(1)">click</a>';
    expect(parseSiteBanner(input)).toEqual([{ kind: 'text', at: 0, text: input }]);
  });

  it('turns https anchors and markdown links into links and leaves the rest as text', () => {
    const input =
      'See <a href="https://convolab.us/study" onclick="alert(1)">the study</a> and [docs](https://example.com/docs).';
    const parts = parseSiteBanner(input);

    expect(parts.map((part) => (part.kind === 'link' ? part.label : part.text))).toEqual([
      'See ',
      'the study',
      ' and ',
      'docs',
      '.',
    ]);
    expect(parts.filter((part) => part.kind === 'link').map((part) => part.href)).toEqual([
      'https://convolab.us/study',
      'https://example.com/docs',
    ]);
    expect(parts.map((part) => part.at)).toEqual([
      0,
      input.indexOf('<a '),
      input.indexOf(' and '),
      input.indexOf('[docs]'),
      input.length - 1,
    ]);
  });

  it('does not link http or protocol-relative targets', () => {
    const input = '<a href="http://evil.example">x</a> [y](//evil.example) [z](https://ok.example)';
    const links = parseSiteBanner(input).filter((part) => part.kind === 'link');
    expect(links).toEqual([
      {
        kind: 'link',
        at: input.indexOf('[z]'),
        href: 'https://ok.example',
        label: 'z',
      },
    ]);
  });
});
