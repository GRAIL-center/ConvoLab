import { describe, expect, it } from 'vitest';
import { placeholderCopy } from '../practice/placeholderCopy';
import {
  CONTACT_EMAIL,
  PRIVACY_POLICY_LAST_UPDATED,
  policyPlainText,
  privacyPolicy,
} from './policyText';

describe('privacy policy page copy', () => {
  const text = policyPlainText();

  it('carries a real publication date', () => {
    // Fails on purpose until the date is set: set PRIVACY_POLICY_LAST_UPDATED
    // to the day this version goes live, e.g. '14 December 2026'.
    expect(PRIVACY_POLICY_LAST_UPDATED).toMatch(
      /^\d{1,2} (January|February|March|April|May|June|July|August|September|October|November|December) 20\d\d$/
    );
  });

  it('keeps the section the Play Data safety form links to (#your-choices)', () => {
    expect(privacyPolicy.map((s) => s.id)).toContain('your-choices');
  });

  it('has unique section ids', () => {
    const ids = privacyPolicy.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('uses the same contact address as the rest of the site', () => {
    expect(CONTACT_EMAIL).toBe(placeholderCopy.contactEmail);
    expect(CONTACT_EMAIL).toBe('hsistek@fas.harvard.edu');
  });

  it('describes the pre-pilot app: no voice mode, no research box', () => {
    // Voice (#255) and the optional research box (#254) are not live. When they
    // are, publish the updated policy and drop this check.
    expect(text).not.toMatch(/voice|recording|research box/i);
  });

  it('uses no em or en dashes', () => {
    expect(text).not.toMatch(/[–—]/);
  });

  it('links only to https pages', () => {
    for (const section of privacyPolicy) {
      for (const block of section.blocks) {
        const segments =
          block.kind === 'p' ? block.content : block.kind === 'list' ? block.items.flat() : [];
        for (const s of segments) {
          if (typeof s === 'object' && 'href' in s) expect(s.href).toMatch(/^https:\/\//);
        }
      }
    }
  });
});
