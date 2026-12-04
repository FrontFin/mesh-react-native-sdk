import { LOCAL_LINK_HOSTS, TRUSTED_LINK_DOMAINS } from '../constant';

// Only plain RFC 3986 URL characters, and no `@`. When a URL holds anything else
// (a backslash, `|`, a space, a second `#`, any non-ASCII), React Native on iOS
// percent-encodes it before loading, and that can move the host:
// https://web.meshconnect.com\@evil.example and, on iOS 16 and older,
// https://web.meshconnect.com#@evil.example/x| both load evil.example. With this
// set the URL is loaded exactly as checked here.
const URL_CHARS = /^[A-Za-z0-9\-._~:/?#[\]!$&'()*+,;=%]+$/;
// Every `%` must start a valid escape.
const BAD_ESCAPE = /%(?![0-9A-Fa-f]{2})/;
// Scheme and authority of the raw string, with no normalisation.
const LINK_URL = /^(https?):\/\/([^/?#]*)([/?#]|$)/i;
// A bare host and optional port, which every parser reads the same way.
const AUTHORITY = /^([a-z0-9.-]+|\[::1\])(:\d{1,5})?$/i;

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
  if (
    typeof url !== 'string' ||
    !URL_CHARS.test(url) ||
    BAD_ESCAPE.test(url) ||
    url.indexOf('#') !== url.lastIndexOf('#')
  ) {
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
