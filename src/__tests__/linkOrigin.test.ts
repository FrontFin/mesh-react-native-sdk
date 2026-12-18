import {
  encodeLinkUrlJson,
  isMeshPageUrl,
  isTrustedLinkUrl,
  isWhitelistedPageUrl,
  meshPageOrigin,
} from '../utils';

describe('encodeLinkUrlJson', () => {
  // The shape the legacy link token API returns today.
  const FLOW_URL =
    'https://link.meshpay.com/?token=abc&clientId=org-1&sessionId=s-1&flow={"flow"%3A"login"%2C"entry"%3A{"type"%3A"catalog"}}';

  test('makes a Link URL with raw JSON in the query trusted', () => {
    expect(isTrustedLinkUrl(FLOW_URL)).toBe(false);
    const encoded = encodeLinkUrlJson(FLOW_URL);
    expect(isTrustedLinkUrl(encoded)).toBe(true);
    expect(new URL(encoded).searchParams.get('flow')).toBe(
      '{"flow":"login","entry":{"type":"catalog"}}'
    );
  });

  test('leaves a URL without JSON characters unchanged', () => {
    const url = 'https://web.meshconnect.com/b2b-iframe/abc?x=1&y=%7B';
    expect(encodeLinkUrlJson(url)).toBe(url);
  });

  test.each([
    'https://web.meshconnect.com\\@attacker.example/?flow={"a":1}',
    'https://web.meshconnect.com#@attacker.example/x|{"a":1}',
    'https://{"a"}.meshconnect.com/',
    'https://attacker.example/?flow={"host":"web.meshconnect.com"}',
  ])('still rejects %s', (url) => {
    expect(isTrustedLinkUrl(encodeLinkUrlJson(url))).toBe(false);
  });
});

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

describe('meshPageOrigin', () => {
  test.each([
    [
      'https://web.meshconnect.com/broker-connect/catalog',
      'https://web.meshconnect.com',
    ],
    ['https://LINK.MESHPAY.COM:443/x', 'https://link.meshpay.com'],
    ['https://link.meshpay.com:8443/x', 'https://link.meshpay.com'],
    // Android sends the frame origin, with no path, for bridge messages.
    ['https://web.meshconnect.com', 'https://web.meshconnect.com'],
    // A loaded page can hold characters a link token may not.
    ['https://web.meshconnect.com/?q={a}|b', 'https://web.meshconnect.com'],
  ])('gives the origin of %s', (url, origin) => {
    expect(meshPageOrigin(url)).toBe(origin);
  });

  test.each([
    'http://web.meshconnect.com/',
    'https://attacker.example/',
    'https://evilmeshconnect.com/',
    'https://web.meshconnect.com.attacker.example/',
    'https://web.meshconnect.com@attacker.example/',
    'https://www.okx.com/oauth',
    'about:blank',
    '',
    undefined,
    null,
  ])('rejects %s', (url) => {
    expect(meshPageOrigin(url)).toBeNull();
    expect(isMeshPageUrl(url)).toBe(false);
  });
});

describe('isWhitelistedPageUrl', () => {
  test.each([
    'https://web.meshconnect.com/broker-connect/catalog',
    'https://www.okx.com/account/oauth',
    'https://accounts.google.com/o/oauth2/auth',
    'https://api.robinhood.com/oauth2/authorize',
    'https://robinhood.com/',
    'https://m.stripe.network/inner.html',
    'https://web.getfront.com/',
    'about:blank',
  ])('allows %s', (url) => {
    expect(isWhitelistedPageUrl(url)).toBe(true);
  });

  test.each([
    'https://attacker.example/',
    'https://evilokx.com/',
    'https://www.okx.com.attacker.example/',
    'https://www.okx.com@attacker.example/',
    'https://stripe.network/',
    'http://m.stripe.network/',
    'data:text/html,<p>x</p>',
    'javascript:alert(1)',
    undefined,
  ])('rejects %s', (url) => {
    expect(isWhitelistedPageUrl(url)).toBe(false);
  });
});
