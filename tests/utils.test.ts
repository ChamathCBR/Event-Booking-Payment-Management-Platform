import { describe, it, expect } from 'vitest';
import { escapeHtml, getOrdinalSuffix, formatAge } from '../lib/utils';

describe('escapeHtml', () => {
  it('escapes ampersands', () => {
    expect(escapeHtml('Tom & Jerry')).toBe('Tom &amp; Jerry');
  });

  it('escapes angle brackets', () => {
    expect(escapeHtml('<script>alert("xss")</script>')).toBe('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;');
  });

  it('escapes double quotes', () => {
    expect(escapeHtml('say "hello"')).toBe('say &quot;hello&quot;');
  });

  it('passes through safe strings unchanged', () => {
    expect(escapeHtml('Hello World')).toBe('Hello World');
  });

  it('handles empty string', () => {
    expect(escapeHtml('')).toBe('');
  });
});

describe('getOrdinalSuffix', () => {
  it('returns st for 1, 21, 31', () => {
    expect(getOrdinalSuffix(1)).toBe('1st');
    expect(getOrdinalSuffix(21)).toBe('21st');
    expect(getOrdinalSuffix(31)).toBe('31st');
  });

  it('returns nd for 2, 22, 32', () => {
    expect(getOrdinalSuffix(2)).toBe('2nd');
    expect(getOrdinalSuffix(22)).toBe('22nd');
  });

  it('returns rd for 3, 23, 33', () => {
    expect(getOrdinalSuffix(3)).toBe('3rd');
    expect(getOrdinalSuffix(23)).toBe('23rd');
  });

  it('returns th for 11, 12, 13 (special cases)', () => {
    expect(getOrdinalSuffix(11)).toBe('11th');
    expect(getOrdinalSuffix(12)).toBe('12th');
    expect(getOrdinalSuffix(13)).toBe('13th');
  });

  it('returns th for other numbers', () => {
    expect(getOrdinalSuffix(4)).toBe('4th');
    expect(getOrdinalSuffix(10)).toBe('10th');
    expect(getOrdinalSuffix(15)).toBe('15th');
  });
});

describe('formatAge', () => {
  it('formats number age with ordinal suffix', () => {
    expect(formatAge(7)).toBe('7th');
    expect(formatAge(1)).toBe('1st');
    expect(formatAge(13)).toBe('13th');
  });

  it('formats string number with ordinal suffix', () => {
    expect(formatAge('10')).toBe('10th');
  });

  it('returns empty string for falsy values', () => {
    expect(formatAge(0)).toBe('');
    expect(formatAge(undefined)).toBe('');
  });

  it('returns original string for non-numeric strings', () => {
    expect(formatAge('seven')).toBe('seven');
  });
});

