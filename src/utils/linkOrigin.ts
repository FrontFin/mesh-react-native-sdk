import {
  LOCAL_LINK_HOSTS,
  TRUSTED_LINK_DOMAINS,
  WHITELISTED_ORIGINS,
} from '../constant';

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

/** Scheme and host (lower case, no port) of an http(s) URL, or null. */
const parseHttpUrl = (
  url: string | null | undefined
): { scheme: string; host: string } | null => {
  const match = typeof url === 'string' ? LINK_URL.exec(url) : null;
  const authority = match && AUTHORITY.exec(match[2]);
  if (!match || !authority) {
    return null;
  }
  return { scheme: match[1].toLowerCase(), host: authority[1].toLowerCase() };
};

/**
 * `scheme://host` (no port) of a page that may use the SDK: https on a Mesh
 * Link domain (or a subdomain of one), or a loopback host in development builds
 * only (on a phone, loopback is the device itself, where any other app could
 * listen). Null for any other page.
 */
export const meshPageOrigin = (
  url: string | null | undefined
): string | null => {
  const parsed = parseHttpUrl(url);
  const isMesh =
    parsed !== null &&
    (LOCAL_LINK_HOSTS.includes(parsed.host)
      ? __DEV__
      : parsed.scheme === 'https' && isTrustedDomain(parsed.host));
  return isMesh ? `${parsed.scheme}://${parsed.host}` : null;
};

/**
 * True when the page a WebView reports is a Mesh Link page. Only such a page
 * gets the access tokens and the callback bridge. Use it on URLs the WebView
 * already loaded; a URL that is about to be loaded needs isTrustedLinkUrl.
 */
export const isMeshPageUrl = (url: string | null | undefined): boolean =>
  meshPageOrigin(url) !== null;

/**
 * True when a main page the WebView started to load is allowed by
 * WHITELISTED_ORIGINS, read as react-native-webview reads it: `*.domain`
 * matches any subdomain over http or https, a full origin matches exactly.
 * Android does not check a POST navigation before it loads, so this check runs
 * after the page starts.
 */
export const isWhitelistedPageUrl = (
  url: string | null | undefined
): boolean => {
  if (url === 'about:blank' || isMeshPageUrl(url)) {
    return true;
  }
  const parsed = parseHttpUrl(url);
  if (!parsed) {
    return false;
  }
  const { scheme, host } = parsed;
  return WHITELISTED_ORIGINS.some((origin) =>
    origin.startsWith('*.')
      ? host.endsWith(origin.slice(1))
      : origin === `${scheme}://${host}`
  );
};

/**
 * Percent-encode the JSON characters `{`, `}` and `"` in a URL decoded from a
 * link token. Link puts raw JSON in its query (`flow={"flow":"login",...}`),
 * and isTrustedLinkUrl rejects those characters. They are not URL delimiters,
 * so encoding them cannot change the scheme, host or path, and Link reads the
 * same value back: a browser would encode them the same way. Anything else
 * outside URL_CHARS is left as is, so isTrustedLinkUrl still rejects it.
 */
export const encodeLinkUrlJson = (url: string): string =>
  url.replace(/[{}"]/g, (c) => encodeURIComponent(c));

/**
 * True when a URL decoded from a link token may be loaded in the Link WebView.
 * That WebView gets the injected access tokens and the callback bridge, so only
 * a Mesh page URL (see meshPageOrigin) is accepted. This check runs even when
 * the integrator sets `disableDomainWhiteList`.
 */
export const isTrustedLinkUrl = (url: string | null): boolean =>
  typeof url === 'string' &&
  URL_CHARS.test(url) &&
  !BAD_ESCAPE.test(url) &&
  url.indexOf('#') === url.lastIndexOf('#') &&
  isMeshPageUrl(url);
