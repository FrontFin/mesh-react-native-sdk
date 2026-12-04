import { LOCAL_LINK_HOSTS, TRUSTED_LINK_DOMAINS } from '../constant';

// Scheme and authority of the raw string, with no normalisation. Browsers and
// Apple's URL parser disagree on backslashes, userinfo, whitespace and encoding
// (WKWebView loads https://web.meshconnect.com\@evil.example from evil.example),
// so the authority must be a bare host and optional port that every parser
// reads the same way.
const LINK_URL = /^(https?):\/\/([^/?#\\]*)([/?#]|$)/i;
const AUTHORITY = /^([a-z0-9.-]+|\[::1\])(:\d{1,5})?$/i;
// A browser silently drops tabs and newlines from a URL, so the host it loads can
// differ from the one parsed here. Refuse any whitespace, control character or
// backslash anywhere in the URL.
const UNSAFE_CHARS = /[\s\u0000-\u001f\u007f\\]/;

const isTrustedDomain = (host: string): boolean =>
  TRUSTED_LINK_DOMAINS.some(
    (domain) => host === domain || host.endsWith(`.${domain}`)
  );

/**
 * True when a URL decoded from a link token may be loaded in the Link WebView.
 * That WebView gets the injected access tokens and the callback bridge, so only
 * https on a Mesh Link domain (or a subdomain of one) is accepted. Loopback
 * hosts are accepted in development builds only: on a phone, loopback is the
 * device itself, where any other app could listen. This check runs even when
 * the integrator sets `disableDomainWhiteList`.
 */
export const isTrustedLinkUrl = (url: string | null): boolean => {
  if (typeof url !== 'string' || UNSAFE_CHARS.test(url)) {
    return false;
  }

  const match = LINK_URL.exec(url);
  const authority = match && AUTHORITY.exec(match[2]);
  if (!match || !authority) {
    return false;
  }

  const scheme = match[1].toLowerCase();
  const host = authority[1].toLowerCase();

  if (LOCAL_LINK_HOSTS.includes(host)) {
    return __DEV__;
  }

  return scheme === 'https' && isTrustedDomain(host);
};
