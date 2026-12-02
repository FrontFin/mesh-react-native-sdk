import { decodeJsonParam } from './styleHelpers';
import { getFirstURLParam } from './urlHelpers';
import { LINK_COLORS } from '../constant';

type Theme = 'light' | 'dark';

// What link-v2 shows when nothing sets a theme.
const DEFAULT_THEME: Theme = 'dark';

const SESSION_THEMES = new Map<unknown, Theme>([
  ['LINK_THEME_DARK', 'dark'],
  ['LINK_THEME_LIGHT', 'light'],
]);

/** The theme a session token names; undefined for "match the device" or anything unknown. */
const toSessionTheme = (value: unknown): Theme | undefined =>
  SESSION_THEMES.get(value);

type PageStyle = { th?: unknown };

/**
 * The session token's content (`token` param), checked the way Link checks it. Undefined for a
 * legacy link, which has no such token. The token is not signed, so nothing in it is trusted.
 */
const readSessionToken = (url: string): PageStyle | undefined => {
  const token = decodeJsonParam(getFirstURLParam(url, 'token'));
  return typeof token?.v === 'number' &&
    typeof token.c === 'string' &&
    token.c.length > 0
    ? token
    : undefined;
};

/** `light` and `dark` as they are, undefined for anything else (`system` included). */
const toFixedTheme = (value: unknown): Theme | undefined =>
  value === 'light' || value === 'dark' ? value : undefined;

/** Marks a choice that is left to the device. */
const DEVICE = 'device';

/** link-v2's reading of its theme value: dark, the device for system, light for anything else. */
const toLegacyChoice = (value: unknown): Theme | typeof DEVICE => {
  if (!value) return DEFAULT_THEME;
  if (value === 'dark') return 'dark';
  return value === 'system' ? DEVICE : 'light';
};

/** The color around Link for the theme. */
export const getThemeColor = (isDarkTheme: boolean) =>
  isDarkTheme ? LINK_COLORS.dark : LINK_COLORS.light;

/**
 * The theme Link opens in, read from the URL the way the page reads it, so the status bar, nav bar
 * and background are dark when Link is dark and light when Link is light.
 *
 * A link with a session token (MFS), first one set wins:
 * 1. `th=light` or `th=dark` in the URL (the app's choice, or the one the token came with)
 * 2. the theme in the session token
 * 3. the device (`th=system` and anything else)
 *
 * A legacy link (link-v2) reads `th`, or `link_style.th` when `th` is empty: `dark` is dark,
 * `system` is the device, anything else is light. With neither set it opens dark.
 *
 * `themeToWrite` is set whenever the theme comes from the device. The WebView can read the device
 * differently from the app (a host app with a dark-only Android theme), so the caller writes this
 * resolved theme into the URL and Link follows the same reading as the bars.
 */
export const resolveLinkAppearance = (
  url: string,
  systemIsDark: boolean
): { isDarkTheme: boolean; themeToWrite?: Theme } => {
  const sessionToken = readSessionToken(url);
  const linkStyle = sessionToken
    ? undefined
    : (decodeJsonParam(getFirstURLParam(url, 'link_style')) as
        | PageStyle
        | undefined);
  const urlTheme = getFirstURLParam(url, 'th');

  const choice: Theme | typeof DEVICE = sessionToken
    ? toFixedTheme(urlTheme) ?? toSessionTheme(sessionToken.th) ?? DEVICE
    : toLegacyChoice(urlTheme || linkStyle?.th);
  const deviceTheme: Theme = systemIsDark ? 'dark' : 'light';
  const theme = choice === DEVICE ? deviceTheme : choice;
  return {
    isDarkTheme: theme === 'dark',
    ...(choice === DEVICE ? { themeToWrite: theme } : {}),
  };
};
