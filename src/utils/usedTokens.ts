/* eslint-disable no-bitwise */
// Link tokens whose page already loaded in this app process, and how many mounted
// LinkConnect instances hold each token right now. A token's code works once, so a
// new instance that finds the token loaded with no live holder (Android rebuilt the
// screen) would only get "Session expired". An instance that mounts while another one
// still holds the token is left alone: that is a concurrent mount, not a reload.
// Kept in memory only, so it lasts as long as the app process. Only a hash of each
// token is kept, never the token itself.
const loadedTokens = new Set<string>();
const liveHolders = new Map<string, number>();

// cyrb53: a fast 53-bit string hash. It is not a security boundary: it only avoids
// keeping the raw token around, and two different tokens colliding is negligible.
export const hashToken = (token: string): string => {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < token.length; i++) {
    const code = token.charCodeAt(i);
    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  }
  h1 =
    Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^
    Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 =
    Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^
    Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
};

export const isReloadOfUsedToken = (token: string): boolean => {
  const key = hashToken(token);
  return loadedTokens.has(key) && !liveHolders.has(key);
};

export const holdToken = (token: string): void => {
  const key = hashToken(token);
  liveHolders.set(key, (liveHolders.get(key) ?? 0) + 1);
};

export const releaseToken = (token: string): void => {
  const key = hashToken(token);
  const holders = (liveHolders.get(key) ?? 1) - 1;
  if (holders > 0) {
    liveHolders.set(key, holders);
  } else {
    liveHolders.delete(key);
  }
};

export const markTokenLoaded = (token: string): void => {
  loadedTokens.add(hashToken(token));
};

/** Tests only: not exported from the package. */
export const resetUsedTokens = (): void => {
  loadedTokens.clear();
  liveHolders.clear();
};
