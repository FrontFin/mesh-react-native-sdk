import { resetUsedTokens } from './src/utils/usedTokens';

// The used-token state lives for the whole process, so give every test a clean one.
beforeEach(() => {
  resetUsedTokens();
});
