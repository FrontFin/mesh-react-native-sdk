import { renderHook, act } from '@testing-library/react-native';
import { Alert, Appearance } from 'react-native';
import { useSDKCallbacks } from '../hooks/useSDKCallbacks';
import { WebViewMessageEvent } from 'react-native-webview';
import { WebViewNativeEvent } from 'react-native-webview/lib/WebViewTypes';

/** Base64 of `https://link.meshconnect.com` — `decode64(linkToken)` yields that URL. */
const TOKEN_BASE_ONLY = 'aHR0cHM6Ly9saW5rLm1lc2hjb25uZWN0LmNvbQ==';

/**
 * Base64 of `https://link.meshconnect.com?link_style=eyJ0aCI6ImRhcmsifQ==`
 * (link_style is base64 of `{"th":"dark"}`).
 */
const TOKEN_URL_THEME_DARK =
  'aHR0cHM6Ly9saW5rLm1lc2hjb25uZWN0LmNvbT9saW5rX3N0eWxlPWV5SjBhQ0k2SW1SaGNtc2lmUT09';

const mockedUseColorScheme = jest.fn();

jest.mock('react-native/Libraries/Utilities/useColorScheme', () => {
  return {
    default: mockedUseColorScheme,
  };
});

jest.mock('../utils/language', () => ({
  ...jest.requireActual('../utils/language'),
  resolveLanguage: jest.fn(),
}));

// eslint-disable-next-line @typescript-eslint/no-var-requires
const mockedResolveLanguage = require('../utils/language')
  .resolveLanguage as jest.Mock;

// Bridge messages count only when they come from a Mesh page.
const MESH_PAGE = 'https://web.meshconnect.com/broker-connect/catalog';


// A hook on a valid Mesh link token, and a way to send it the three bridge
// messages that reach the host app's callbacks.
const renderWithBridgeMessages = () => {
  const props = {
    linkToken: Buffer.from('https://web.meshconnect.com/catalog').toString(
      'base64'
    ),
    onExit: jest.fn(),
    onIntegrationConnected: jest.fn(),
    onTransferFinished: jest.fn(),
  };
  const { result } = renderHook(() => useSDKCallbacks(props));
  const sendAll = (url: string | undefined) =>
    act(() => {
      for (const message of [
        {
          type: 'brokerageAccountAccessToken',
          payload: { accountTokens: [], brokerType: 'robinhood' },
        },
        { type: 'transferFinished', payload: { status: 'success' } },
        { type: 'exit' },
      ]) {
        result.current.handleMessage({
          nativeEvent: { url, data: JSON.stringify(message) },
        } as unknown as WebViewMessageEvent);
      }
    });
  return { props, sendAll };
};

describe('useSDKCallbacks', () => {
  const mockProps = {
    linkToken: 'c29tZVZhbGlkTGlua1Rva2Vu',
    onExit: jest.fn(),
    onIntegrationConnected: jest.fn(),
    onTransferFinished: jest.fn(),
  };

  afterEach(() => {
    jest.clearAllMocks();
  });

  test('sets up and cleans up correctly', () => {
    const { result, unmount } = renderHook(() => useSDKCallbacks(mockProps));

    act(() => {
      unmount();
    });

    expect(result.current.linkUrl).toBeNull();
    expect(result.current.showWebView).toBe(false);
  });

  test('handles messages correctly', () => {
    jest.spyOn(Alert, 'alert');
    const { result } = renderHook(() => useSDKCallbacks(mockProps));

    const mockMessageEvent = {
      nativeEvent: {
        url: MESH_PAGE,
        data: JSON.stringify({ type: 'showClose' }),
      },
    } as WebViewMessageEvent;

    act(() => {
      result.current.handleMessage(mockMessageEvent);
    });

    expect(Alert.alert).toHaveBeenCalledWith(
      'Are you sure you want to exit?',
      'Your progress will be lost.',
      expect.any(Array)
    );
  });

  test('handles nav state correctly', () => {
    const { result } = renderHook(() => useSDKCallbacks(mockProps));

    const mockNavStateEvent = {
      url: 'some/broker-connect/catalog',
    } as WebViewNativeEvent;

    act(() => {
      result.current.handleNavState(mockNavStateEvent);
    });

    expect(result.current.showNativeNavbar).toBe(false);
  });

  test('isOAuthInProgress is false initially', () => {
    const { result } = renderHook(() => useSDKCallbacks(mockProps));
    expect(result.current.isOAuthInProgress.current).toBe(false);
  });

  test.each([
    'https://attacker.example/',
    'http://web.meshconnect.com/',
    'https://web.meshconnect.com.attacker.example/',
    'https://www.okx.com/oauth',
    undefined,
  ])('drops a bridge message from %s', (url) => {
    const { props, sendAll } = renderWithBridgeMessages();
    sendAll(url);

    expect(props.onExit).not.toHaveBeenCalled();
    expect(props.onIntegrationConnected).not.toHaveBeenCalled();
    expect(props.onTransferFinished).not.toHaveBeenCalled();
  });

  // From react-native-webview 13.13.1, iOS sends the frame URL and Android
  // the frame origin.
  test.each([MESH_PAGE, 'https://web.meshconnect.com'])(
    'handles the same bridge messages from %s',
    (url) => {
    const { props, sendAll } = renderWithBridgeMessages();
    sendAll(url);

    expect(props.onExit).toHaveBeenCalled();
    expect(props.onIntegrationConnected).toHaveBeenCalled();
    expect(props.onTransferFinished).toHaveBeenCalled();
    }
  );

  test.each(['ready', 'null'])(
    'drops a message from a Mesh page that is not a JSON object: %s',
    (data) => {
    const props = { ...mockProps, linkToken: TOKEN_BASE_ONLY, onEvent: jest.fn() };
    const { result } = renderHook(() => useSDKCallbacks(props));

    expect(() =>
      act(() => {
        result.current.handleMessage({
          nativeEvent: { url: MESH_PAGE, data },
        } as WebViewMessageEvent);
      })
    ).not.toThrow();

    expect(props.onExit).not.toHaveBeenCalled();
    expect(props.onEvent).not.toHaveBeenCalled();
    expect(props.onIntegrationConnected).not.toHaveBeenCalled();
    expect(props.onTransferFinished).not.toHaveBeenCalled();
    }
  );

  test('isOAuthInProgress becomes true on integrationOAuthStarted', () => {
    const { result } = renderHook(() => useSDKCallbacks(mockProps));

    act(() => {
      result.current.handleMessage({
        nativeEvent: { url: MESH_PAGE, data: JSON.stringify({ type: 'integrationOAuthStarted' }) },
      } as WebViewMessageEvent);
    });

    expect(result.current.isOAuthInProgress.current).toBe(true);
  });

  test('isOAuthInProgress resets to false on exit', () => {
    const { result } = renderHook(() => useSDKCallbacks(mockProps));

    act(() => {
      result.current.handleMessage({
        nativeEvent: { url: MESH_PAGE, data: JSON.stringify({ type: 'integrationOAuthStarted' }) },
      } as WebViewMessageEvent);
    });

    act(() => {
      result.current.handleMessage({
        nativeEvent: { url: MESH_PAGE, data: JSON.stringify({ type: 'exit' }) },
      } as WebViewMessageEvent);
    });

    expect(result.current.isOAuthInProgress.current).toBe(false);
  });

  test('isOAuthInProgress resets to false on close and done', () => {
    const { result } = renderHook(() => useSDKCallbacks(mockProps));

    for (const type of ['close', 'done'] as const) {
      act(() => {
        result.current.handleMessage({
          nativeEvent: { url: MESH_PAGE, data: JSON.stringify({ type: 'integrationOAuthStarted' }) },
        } as WebViewMessageEvent);
      });

      act(() => {
        result.current.handleMessage({
          nativeEvent: { url: MESH_PAGE, data: JSON.stringify({ type }) },
        } as WebViewMessageEvent);
      });

      expect(result.current.isOAuthInProgress.current).toBe(false);
    }
  });

  test('isOAuthInProgress resets to false on brokerageAccountAccessToken', () => {
    const { result } = renderHook(() => useSDKCallbacks(mockProps));

    act(() => {
      result.current.handleMessage({
        nativeEvent: { url: MESH_PAGE, data: JSON.stringify({ type: 'integrationOAuthStarted' }) },
      } as WebViewMessageEvent);
    });

    act(() => {
      result.current.handleMessage({
        nativeEvent: {
        url: MESH_PAGE,
          data: JSON.stringify({
            type: 'brokerageAccountAccessToken',
            payload: {
              accountTokens: [],
              brokerBrandInfo: {},
              brokerType: 'test',
              brokerName: 'Test',
            },
          }),
        },
      } as WebViewMessageEvent);
    });

    expect(result.current.isOAuthInProgress.current).toBe(false);
  });

  test('isOAuthInProgress resets to false on delayedAuthentication', () => {
    const { result } = renderHook(() => useSDKCallbacks(mockProps));

    act(() => {
      result.current.handleMessage({
        nativeEvent: { url: MESH_PAGE, data: JSON.stringify({ type: 'integrationOAuthStarted' }) },
      } as WebViewMessageEvent);
    });

    act(() => {
      result.current.handleMessage({
        nativeEvent: {
        url: MESH_PAGE,
          data: JSON.stringify({
            type: 'delayedAuthentication',
            payload: {
              brokerType: 'test',
              refreshToken: 'token123',
              brokerName: 'Test',
              brokerBrandInfo: {},
            },
          }),
        },
      } as WebViewMessageEvent);
    });

    expect(result.current.isOAuthInProgress.current).toBe(false);
  });

  test('isOAuthInProgress resets to false when linkToken changes', () => {
    const { result, rerender } = renderHook(
      (props) => useSDKCallbacks(props),
      { initialProps: mockProps }
    );

    act(() => {
      result.current.handleMessage({
        nativeEvent: { url: MESH_PAGE, data: JSON.stringify({ type: 'integrationOAuthStarted' }) },
      } as WebViewMessageEvent);
    });

    expect(result.current.isOAuthInProgress.current).toBe(true);

    act(() => {
      rerender({ ...mockProps, linkToken: TOKEN_BASE_ONLY });
    });

    expect(result.current.isOAuthInProgress.current).toBe(false);
  });
});

describe('useSDKCallbacks: withdrawalRequested', () => {
  const onEvent = jest.fn();
  const onExit = jest.fn();
  const onTransferFinished = jest.fn();
  const props = {
    linkToken: TOKEN_BASE_ONLY,
    onEvent,
    onExit,
    onTransferFinished,
  };

  const send = (
    handleMessage: (event: WebViewMessageEvent) => void,
    message: object
  ) =>
    act(() => {
      handleMessage({
        nativeEvent: { url: MESH_PAGE, data: JSON.stringify(message) },
      } as WebViewMessageEvent);
    });

  afterEach(() => {
    jest.clearAllMocks();
  });

  test.each(['pending', 'success'])(
    'forwards status "%s" to onEvent unrenamed',
    (status) => {
      const { result } = renderHook(() => useSDKCallbacks(props));
      const message = {
        type: 'withdrawalRequested',
        payload: { transferId: 'transfer-1', status },
      };

      send(result.current.handleMessage, message);

      expect(onEvent).toHaveBeenCalledTimes(1);
      expect(onEvent).toHaveBeenCalledWith(message);
      expect(onTransferFinished).not.toHaveBeenCalled();
    }
  );

  test('passes an unknown status through unchanged', () => {
    const { result } = renderHook(() => useSDKCallbacks(props));
    const message = {
      type: 'withdrawalRequested',
      payload: { transferId: 'transfer-1', status: 'failed' },
    };

    send(result.current.handleMessage, message);

    expect(onEvent).toHaveBeenCalledWith(message);
  });

  test('calls onEvent before onExit when Link closes after it', () => {
    const { result } = renderHook(() => useSDKCallbacks(props));

    send(result.current.handleMessage, {
      type: 'withdrawalRequested',
      payload: { transferId: 'transfer-1', status: 'pending' },
    });
    send(result.current.handleMessage, { type: 'close' });

    expect(onEvent).toHaveBeenCalledTimes(1);
    expect(onExit).toHaveBeenCalledTimes(1);
    expect(onEvent.mock.invocationCallOrder[0]).toBeLessThan(
      onExit.mock.invocationCallOrder[0]
    );
  });

  test('keeps renaming transferFinished and calling onTransferFinished', () => {
    const { result } = renderHook(() => useSDKCallbacks(props));
    const payload = {
      status: 'success',
      txId: 'tx-1',
      fromAddress: 'from',
      toAddress: 'to',
      symbol: 'ETH',
      amount: 1,
      networkId: 'network-1',
    };

    send(result.current.handleMessage, { type: 'transferFinished', payload });

    expect(onEvent).toHaveBeenCalledWith({
      type: 'transferCompleted',
      payload,
    });
    expect(onTransferFinished).toHaveBeenCalledWith(payload);
  });

  test('delivers integrationConnected once when Link sends brokerageAccountAccessToken and its funnel copy', () => {
    const { result } = renderHook(() => useSDKCallbacks(props));
    const legacyPayload = { brokerName: 'Kraken' };

    send(result.current.handleMessage, {
      type: 'brokerageAccountAccessToken',
      payload: legacyPayload,
    });
    send(result.current.handleMessage, {
      type: 'integrationConnected',
      payload: { integrationType: 'kraken' },
    });

    expect(onEvent).toHaveBeenCalledTimes(1);
    expect(onEvent).toHaveBeenCalledWith({
      type: 'integrationConnected',
      payload: { accessToken: legacyPayload },
    });
  });

  test('sends delayedAuthentication to onIntegrationConnected only, as Android does', () => {
    const onIntegrationConnected = jest.fn();
    const { result } = renderHook(() =>
      useSDKCallbacks({ ...props, onIntegrationConnected })
    );
    const legacyPayload = { brokerName: 'Kraken' };

    send(result.current.handleMessage, {
      type: 'delayedAuthentication',
      payload: legacyPayload,
    });
    send(result.current.handleMessage, {
      type: 'integrationConnected',
      payload: { integrationType: 'kraken' },
    });

    expect(onEvent).not.toHaveBeenCalled();
    expect(onIntegrationConnected).toHaveBeenCalledWith({
      delayedAuth: legacyPayload,
    });
  });

  test('delivers transferCompleted once when Link sends both copies', () => {
    const { result } = renderHook(() => useSDKCallbacks(props));
    const payload = { status: 'success', txId: 'tx-1' };

    send(result.current.handleMessage, { type: 'transferFinished', payload });
    send(result.current.handleMessage, {
      type: 'transferCompleted',
      payload: { status: 'succeeded' },
    });

    expect(onEvent).toHaveBeenCalledTimes(1);
    expect(onEvent).toHaveBeenCalledWith({ type: 'transferCompleted', payload });
    expect(onTransferFinished).toHaveBeenCalledTimes(1);
  });

  test("forwards Link's pageLoaded and not the page-less loaded", () => {
    const { result } = renderHook(() => useSDKCallbacks(props));
    const message = { type: 'pageLoaded', payload: { page: 'catalog' } };

    send(result.current.handleMessage, { type: 'loaded' });
    send(result.current.handleMessage, message);

    expect(onEvent).toHaveBeenCalledTimes(1);
    expect(onEvent).toHaveBeenCalledWith(message);
  });

  test('still drops an unknown event type', () => {
    const { result } = renderHook(() => useSDKCallbacks(props));

    send(result.current.handleMessage, { type: 'somethingNew', payload: {} });

    expect(onEvent).not.toHaveBeenCalled();
  });
});

describe('useSDKCallbacks – theme behaviour', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('darkTheme is true and th=dark appended to URL when settings.theme is "dark"', () => {
    const { result } = renderHook(() =>
      useSDKCallbacks({ linkToken: TOKEN_BASE_ONLY, settings: { theme: 'dark' } })
    );

    expect(result.current.darkTheme).toBe(true);
    expect(result.current.linkUrl).toContain('th=dark');
  });

  test('darkTheme is false and th=light appended to URL when settings.theme is "light"', () => {
    const { result } = renderHook(() =>
      useSDKCallbacks({ linkToken: TOKEN_BASE_ONLY, settings: { theme: 'light' } })
    );

    expect(result.current.darkTheme).toBe(false);
    expect(result.current.linkUrl).toContain('th=light');
  });

  test('settings.theme "system" is sent as th=dark on a dark device', () => {
    jest.spyOn(Appearance, 'getColorScheme').mockReturnValue('dark');

    const { result } = renderHook(() =>
      useSDKCallbacks({ linkToken: TOKEN_BASE_ONLY, settings: { theme: 'system' } })
    );

    expect(result.current.darkTheme).toBe(true);
    expect(result.current.linkUrl).toContain('th=dark');
    expect(result.current.linkUrl).not.toContain('th=system');
  });

  test('settings.theme "system" is sent as th=light on a light device', () => {
    jest.spyOn(Appearance, 'getColorScheme').mockReturnValue('light');

    const { result } = renderHook(() =>
      useSDKCallbacks({ linkToken: TOKEN_BASE_ONLY, settings: { theme: 'system' } })
    );

    expect(result.current.darkTheme).toBe(false);
    expect(result.current.linkUrl).toContain('th=light');
    expect(result.current.linkUrl).not.toContain('th=system');
  });

  test('settings.theme overrides dark theme encoded in the link token', () => {
    // Token URL has dark theme in link_style, but settings override to light
    const { result } = renderHook(() =>
      useSDKCallbacks({
        linkToken: TOKEN_URL_THEME_DARK,
        settings: { theme: 'light' },
      })
    );

    expect(result.current.darkTheme).toBe(false);
    expect(result.current.linkUrl).toContain('th=light');
  });

  test('falls back to link_style theme in the token when no settings.theme is set', () => {
    const { result } = renderHook(() =>
      useSDKCallbacks({ linkToken: TOKEN_URL_THEME_DARK })
    );

    expect(result.current.darkTheme).toBe(true);
    // No settings override – th param must NOT be appended a second time
    expect(result.current.linkUrl).not.toMatch(/th=dark.*th=dark/);
  });

  test('darkTheme is false when no theme is set anywhere', () => {
    const { result } = renderHook(() =>
      useSDKCallbacks({ linkToken: TOKEN_BASE_ONLY })
    );

    // No theme in token and no settings.theme → darkTheme defaults to false
    expect(result.current.darkTheme).toBe(false);
    expect(result.current.linkUrl).not.toContain('th=');
  });
});

describe('useSDKCallbacks – MFS theme', () => {
  const base64Url = (json: string) =>
    Buffer.from(json).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  // Silent migration shape: MFS token envelope without a theme, then the backend's th=dark.
  const mfsUrl = `https://link.meshpay.com/?token=${base64Url('{"v":1,"c":"client"}')}&flow=%7B%22flow%22%3A%22login%22%7D&th=dark`;
  const mfsToken = Buffer.from(mfsUrl).toString('base64');

  afterEach(() => jest.restoreAllMocks());

  test("the app's theme replaces the token's th and leaves the rest of the URL as is", () => {
    const { result } = renderHook(() =>
      useSDKCallbacks({ linkToken: mfsToken, settings: { theme: 'light' } })
    );

    expect(result.current.linkUrl?.match(/[?&]th=/g)).toHaveLength(1);
    expect(result.current.linkUrl).toContain('&th=light');
    expect(result.current.linkUrl?.startsWith(mfsUrl.replace('&th=dark', ''))).toBe(true);
    expect(result.current.darkTheme).toBe(false);
    expect(result.current.isMfs).toBe(true);
  });

  test("without an app theme the token's th=dark stays and the native side is dark", () => {
    const { result } = renderHook(() => useSDKCallbacks({ linkToken: mfsToken }));

    expect(result.current.linkUrl).toContain('th=dark');
    expect(result.current.darkTheme).toBe(true);
  });

  test('a callback-only rerender keeps the URL and colors after a device switch', () => {
    const scheme = jest.spyOn(Appearance, 'getColorScheme').mockReturnValue('light');
    const noThemeUrl = mfsUrl.replace('&th=dark', '');
    const cases = [
      { linkToken: mfsToken, settings: { theme: 'system' as const } },
      { linkToken: Buffer.from(noThemeUrl).toString('base64') },
    ];
    for (const props of cases) {
      scheme.mockReturnValue('light');
      const { result, rerender } = renderHook(
        (p: typeof props & { onExit: () => void }) => useSDKCallbacks(p),
        { initialProps: { ...props, onExit: jest.fn() } }
      );
      const { linkUrl, darkTheme } = result.current;

      scheme.mockReturnValue('dark');
      rerender({ ...props, onExit: jest.fn() });

      expect(result.current.linkUrl).toBe(linkUrl);
      expect(result.current.darkTheme).toBe(darkTheme);
      expect(darkTheme).toBe(false);
    }
  });

  test('a settings change after mount does not reload Link', () => {
    mockedResolveLanguage.mockImplementation((language?: string) => language);
    const scheme = jest.spyOn(Appearance, 'getColorScheme').mockReturnValue('light');
    const noThemeToken = Buffer.from(mfsUrl.replace('&th=dark', '')).toString('base64');
    const { result, rerender } = renderHook(
      (p: { language: string }) =>
        useSDKCallbacks({ linkToken: noThemeToken, settings: { language: p.language } }),
      { initialProps: { language: 'en' } }
    );
    const firstUrl = result.current.linkUrl;
    expect(firstUrl).toContain('lng=en');

    scheme.mockReturnValue('dark');
    rerender({ language: 'de' });

    // Reloading here would replay a spent link token and show "Session expired".
    expect(result.current.linkUrl).toBe(firstUrl);
    expect(result.current.darkTheme).toBe(false);
  });

  test('a new link token takes the settings passed with it', () => {
    mockedResolveLanguage.mockImplementation((language?: string) => language);
    const noThemeUrl = mfsUrl.replace('&th=dark', '');
    const { result, rerender } = renderHook(
      (p: { linkToken: string; language: string }) =>
        useSDKCallbacks({
          linkToken: p.linkToken,
          settings: { language: p.language },
        }),
      {
        initialProps: {
          linkToken: Buffer.from(noThemeUrl).toString('base64'),
          language: 'en',
        },
      }
    );
    expect(result.current.linkUrl).toContain('lng=en');

    rerender({
      linkToken: Buffer.from(`${noThemeUrl}&next=1`).toString('base64'),
      language: 'de',
    });

    expect(result.current.linkUrl).toContain('lng=de');
  });

  test('a new onExit identity does not re-run the boot effect', () => {
    const scheme = jest.spyOn(Appearance, 'getColorScheme').mockReturnValue('light');
    const { rerender } = renderHook(
      (p: { onExit: () => void }) =>
        useSDKCallbacks({ linkToken: TOKEN_BASE_ONLY, onExit: p.onExit }),
      { initialProps: { onExit: jest.fn() } }
    );
    expect(scheme).toHaveBeenCalledTimes(1);

    rerender({ onExit: jest.fn() });

    // A guard, not a regression test: before the dependency was dropped the
    // effect did re-run here, but the run was redundant and changed nothing the
    // user could see. It stays so a later change cannot make that rerun matter.
    expect(scheme).toHaveBeenCalledTimes(1);
  });

  test('a language setting that resolves to the same tag keeps the theme', () => {
    mockedResolveLanguage.mockImplementation((language?: string) =>
      language === 'system' ? 'en-US' : language
    );
    const scheme = jest.spyOn(Appearance, 'getColorScheme').mockReturnValue('light');
    const noThemeToken = Buffer.from(mfsUrl.replace('&th=dark', '')).toString('base64');
    const { result, rerender } = renderHook(
      (p: { language: string }) =>
        useSDKCallbacks({ linkToken: noThemeToken, settings: { language: p.language } }),
      { initialProps: { language: 'system' } }
    );
    const firstUrl = result.current.linkUrl;

    scheme.mockReturnValue('dark');
    rerender({ language: 'en-US' });

    expect(result.current.linkUrl).toBe(firstUrl);
    expect(result.current.darkTheme).toBe(false);
  });

  test('an MFS link without any theme takes the device theme when it opens', () => {
    jest.spyOn(Appearance, 'getColorScheme').mockReturnValue('dark');
    const noThemeUrl = mfsUrl.replace('&th=dark', '');
    const { result } = renderHook(() =>
      useSDKCallbacks({ linkToken: Buffer.from(noThemeUrl).toString('base64') })
    );

    expect(result.current.darkTheme).toBe(true);
    expect(result.current.linkUrl?.startsWith(noThemeUrl)).toBe(true);
  });
});

describe('useSDKCallbacks: language behaviour', () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  test('appends the resolved language tag as lng', () => {
    mockedResolveLanguage.mockReturnValue('en');

    const { result } = renderHook(() =>
      useSDKCallbacks({ linkToken: TOKEN_BASE_ONLY, settings: { language: 'en' } })
    );

    expect(mockedResolveLanguage).toHaveBeenCalledWith('en');
    expect(result.current.linkUrl).toContain('lng=en');
  });

  test('passes the resolved system locale as lng, never the literal "system"', () => {
    mockedResolveLanguage.mockReturnValue('fr-FR');

    const { result } = renderHook(() =>
      useSDKCallbacks({
        linkToken: TOKEN_BASE_ONLY,
        settings: { language: 'system' },
      })
    );

    expect(mockedResolveLanguage).toHaveBeenCalledWith('system');
    expect(result.current.linkUrl).toContain('lng=fr-FR');
    expect(result.current.linkUrl).not.toContain('lng=system');
  });

  test('does not append lng when the language resolves to undefined', () => {
    mockedResolveLanguage.mockReturnValue(undefined);

    const { result } = renderHook(() =>
      useSDKCallbacks({ linkToken: TOKEN_BASE_ONLY })
    );

    expect(result.current.linkUrl).not.toContain('lng=');
  });
});
