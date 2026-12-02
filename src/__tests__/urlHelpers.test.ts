import { addURLParam, getFirstURLParam, setURLParams } from '../utils';

describe('addURLParam function', () => {
  test('should handle empty param', () => {
    expect(addURLParam('https://example.com', '', 'value')).toBe(
      'https://example.com'
    );
  });

  test('should handle empty value', () => {
    expect(addURLParam('https://example.com', 'key', '')).toBe(
      'https://example.com?key'
    );
  });

  test('should handle multiple calls for chaining params', () => {
    const url = 'https://example.com';
    const withFirst = addURLParam(url, 'lng', 'en');
    expect(withFirst).toBe('https://example.com?lng=en');
    const withSecond = addURLParam(withFirst, 'fiatCur', 'USD');
    expect(withSecond).toBe('https://example.com?lng=en&fiatCur=USD');
  });
});

describe('fragment-safe query helpers', () => {
  test('addURLParam inserts before a fragment', () => {
    expect(addURLParam('https://a.com/?x=1#f', 'th', 'light')).toBe('https://a.com/?x=1&th=light#f');
    expect(addURLParam('https://a.com/#f', 'th', 'light')).toBe('https://a.com/?th=light#f');
    expect(addURLParam('https://a.com/', 'th', 'light')).toBe('https://a.com/?th=light');
  });

  test('getFirstURLParam returns the first value, like URLSearchParams.get', () => {
    expect(getFirstURLParam('https://a.com/?th=dark&th=light', 'th')).toBe('dark');
    expect(getFirstURLParam('https://a.com/?%74h=dark', 'th')).toBe('dark');
    expect(getFirstURLParam('https://a.com/#f?th=dark', 'th')).toBeUndefined();
    expect(getFirstURLParam('https://a.com/', 'th')).toBeUndefined();
  });

  test('setURLParams replaces every match, adds before the fragment and keeps the rest byte for byte', () => {
    expect(setURLParams('https://a.com/?th=dark', { th: 'light' })).toBe('https://a.com/?th=light');
    expect(setURLParams('https://a.com/?x=%7B%7D&th=dark&thx=2&th=light#f', { th: 'dark' })).toBe('https://a.com/?x=%7B%7D&thx=2&th=dark#f');
    expect(setURLParams('https://a.com/?%74h=dark&x=1', { th: 'light' })).toBe('https://a.com/?x=1&th=light');
    expect(setURLParams('https://a.com/#f?th=dark', { th: 'light' })).toBe('https://a.com/?th=light#f?th=dark');
    expect(setURLParams('https://a.com/path', { th: 'light' })).toBe('https://a.com/path?th=light');
    expect(setURLParams('https://a.com/?a=1&&b=2', { c: '3' })).toBe('https://a.com/?a=1&&b=2&c=3');
  });

  test('setURLParams adds no stray ? or empty part', () => {
    expect(setURLParams('https://a.com/?', { c: '3' })).toBe('https://a.com/?c=3');
    expect(setURLParams('https://a.com/path', {})).toBe('https://a.com/path');
    expect(setURLParams('https://a.com/?th=dark#f', { th: 'light' })).toBe('https://a.com/?th=light#f');
  });

  test('setURLParams encodes values and ignores inherited keys', () => {
    expect(setURLParams('https://a.com/', { lng: 'zh Hant&x' })).toBe('https://a.com/?lng=zh%20Hant%26x');
    expect(setURLParams('https://a.com/?constructor=1', { th: 'dark' })).toBe('https://a.com/?constructor=1&th=dark');
  });
});
