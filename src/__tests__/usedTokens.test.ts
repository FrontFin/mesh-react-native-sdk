import {
  hashToken,
  holdToken,
  isReloadOfUsedToken,
  markTokenLoaded,
  releaseToken,
} from '../utils/usedTokens';

describe('usedTokens', () => {
  const token = 'aHR0cHM6Ly9saW5rLm1lc2hjb25uZWN0LmNvbS8/Y29kZT1hYmM=';

  test('the hash is stable and does not contain the token', () => {
    expect(hashToken(token)).toBe(hashToken(token));
    expect(hashToken(token)).not.toContain(token.slice(0, 8));
    expect(hashToken(token).length).toBeLessThan(token.length);
  });

  test('different tokens get different hashes', () => {
    const hashes = new Set<string>();
    for (let i = 0; i < 20000; i++) {
      hashes.add(
        hashToken(`https://link.meshconnect.com/?code=${i}-x${i * 7}`)
      );
    }
    expect(hashes.size).toBe(20000);
  });

  test('a loaded token with no holder counts as a reload', () => {
    holdToken(token);
    markTokenLoaded(token);
    expect(isReloadOfUsedToken(token)).toBe(false);

    releaseToken(token);
    expect(isReloadOfUsedToken(token)).toBe(true);
    expect(isReloadOfUsedToken(`${token}x`)).toBe(false);
  });

  test('a token that never loaded is not a reload', () => {
    holdToken(token);
    releaseToken(token);
    expect(isReloadOfUsedToken(token)).toBe(false);
  });

  test('two holders keep the token held until both release', () => {
    holdToken(token);
    holdToken(token);
    markTokenLoaded(token);
    releaseToken(token);
    expect(isReloadOfUsedToken(token)).toBe(false);

    releaseToken(token);
    expect(isReloadOfUsedToken(token)).toBe(true);
  });
});
