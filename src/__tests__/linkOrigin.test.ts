import { isTrustedLinkUrl } from '../utils';

describe('isTrustedLinkUrl', () => {
  test.each([
    'https://web.meshconnect.com/b2b-iframe/abc/broker-connect/catalog',
    'https://link.meshconnect.com',
    'https://sandbox-web.meshconnect.com/x?y=1#z',
    'https://meshconnect.com/',
    'https://link.meshpay.com/session?th=dark',
    'https://link.dev.meshpay.com:443/x',
    // Silent migration token shape: no '/' before the query.
    'https://link.meshpay.com?token=AbC-_.~123',
    'https://WEB.MESHCONNECT.COM/x',
  ])('accepts %s', (url) => {
    expect(isTrustedLinkUrl(url)).toBe(true);
  });

  test.each([
    // The four cases the security finding names.
    'http://web.meshconnect.com/',
    'https://accounts.google.com/',
    'https://a.meshconnect.com.attacker.example/',
    'https://web.meshconnect.com@attacker.example/',
    // Lookalikes and parser tricks.
    'https://evilmeshconnect.com/',
    'https://attacker.example/?u=https://web.meshconnect.com',
    'https://attacker.example#@web.meshconnect.com',
    'https://attacker.example\\@web.meshconnect.com',
    // iOS loads these from attacker.example: RN percent-encodes the backslash.
    'https://web.meshconnect.com\\@attacker.example/',
    'http://localhost\\@attacker.example/',
    'http://[::1]\\@attacker.example/',
    'https://user@web.meshconnect.com/',
    // iOS 16 and older re-encode the whole URL when one character is invalid,
    // which turns this '#' into %23 and makes evil.example the host.
    'https://web.meshconnect.com#@evil.example/?platform=reactNative|',
    'https://web.meshconnect.com/?a=1|',
    'https://web.meshconnect.com/path\u00e9',
    'https://web.meshconnect.com/?email=a@b.example',
    'https://web.meshconnect.com/#a#b',
    'https://web.meshconnect.com/%zz',
    'https://web.meshconnect.com:/',
    'https://web.meshconnect.com\t.attacker.example/',
    'https://web.meshconnect.com\u00a0.attacker.example/',
    'https://web.meshconnect.com%2eattacker.example/',
    'https://web.meshconnect.com./',
    'https:web.meshconnect.com/b2b-iframe',
    ' https://web.meshconnect.com/',
    // Old Front domain and other schemes.
    'https://web.getfront.com/b2b-iframe',
    'javascript://web.meshconnect.com/%0aalert(1)',
    'ftp://localhost/',
    'http://localhost.attacker.example/',
    'not a URL',
    '',
    null,
  ])('rejects %p', (url) => {
    expect(isTrustedLinkUrl(url)).toBe(false);
  });

  describe('loopback hosts', () => {
    const loopback = [
      'http://localhost:3000/b2b-iframe',
      'https://127.0.0.1:8443/',
      'http://[::1]:3000/',
    ];
    const globals = global as unknown as { __DEV__: boolean };
    const dev = globals.__DEV__;
    afterEach(() => {
      globals.__DEV__ = dev;
    });

    test.each(loopback)('accepts %s in a development build', (url) => {
      globals.__DEV__ = true;
      expect(isTrustedLinkUrl(url)).toBe(true);
    });

    test.each(loopback)('rejects %s in a release build', (url) => {
      globals.__DEV__ = false;
      expect(isTrustedLinkUrl(url)).toBe(false);
    });
  });
});
