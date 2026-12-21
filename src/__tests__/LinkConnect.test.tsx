/* eslint-disable */
import React from 'react';
import { Alert, AppState, BackHandler, Linking } from 'react-native';
import { act, render, waitFor } from '@testing-library/react-native';
import { LinkConnect } from '../components/LinkConnect';
import { DEFAULT_BACKUP_WIDGET_ORIGIN } from '../constant';

const mockedUseColorScheme = jest.fn();

jest.mock('react-native/Libraries/Utilities/useColorScheme', () => {
  return {
    default: mockedUseColorScheme,
  };
});

// var avoids TDZ — the closure inside forwardRef reads this after module init
var mockReload = jest.fn();
var mockInject = jest.fn();
var mockGoBack = jest.fn();
var mockStopLoading = jest.fn();
// One call per WebView mount. A second call for the same link token means Link
// was loaded again with a code that is already spent (PRG-2530).
var mockWebViewMount = jest.fn();

jest.mock('react-native-webview', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    WebView: React.forwardRef((props: any, ref: any) => {
      React.useImperativeHandle(ref, () => ({
        reload: mockReload,
        injectJavaScript: mockInject,
        goBack: mockGoBack,
        stopLoading: mockStopLoading,
      }));
      React.useEffect(() => {
        mockWebViewMount(props.source?.uri);
      }, []);
      return React.createElement(View, props);
    }),
  };
});

// Mock callback functions
const mockOnExit = jest.fn();
const SAMPLE_LINK_TOKEN = Buffer.from(
  'https://web.meshconnect.com/b2b-iframe/test-account-random/broker-connect/catalog1'
).toString('base64');

describe('LinkConnect Component', () => {
  beforeEach(() => {
    mockReload.mockClear();
    mockOnExit.mockClear();
    jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    // Default to foreground; the backgrounded-recovery test overrides this.
    (AppState as any).currentState = 'active';
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('delegates to the deposit-only backup flow when given a backupConfig (spec entry point)', async () => {
    const { getByTestId } = render(
      <LinkConnect
        backupConfig={{
          clientId: 'c1',
          userId: 'u1',
          destinations: [
            { networkId: 'net-guid', symbol: 'USDC', address: '0xabc' },
          ],
        }}
        onExit={mockOnExit}
      />
    );
    await waitFor(() => {
      // The backup flow loads the widget origin (not a decoded link token) and
      // overlays the native close control.
      expect(
        getByTestId('webview').props.source.uri.startsWith(
          DEFAULT_BACKUP_WIDGET_ORIGIN
        )
      ).toBe(true);
      expect(getByTestId('backup-close-button')).toBeTruthy();
    });
  });

  it('forwards JIT callbacks through <LinkConnect backupConfig> to the backup flow', async () => {
    const onAddressInit = jest.fn();
    const onStatusPoll = jest
      .fn()
      .mockResolvedValue({ status: 'ready', address: '0xabc' });
    const { getByTestId } = render(
      <LinkConnect
        backupConfig={{
          clientId: 'c1',
          userId: 'u1',
          destinations: [{ networkId: 'net-guid', symbol: 'USDC' }], // address-less ⇒ JIT
        }}
        onAddressInit={onAddressInit}
        onStatusPoll={onStatusPoll}
        onExit={mockOnExit}
      />
    );
    await waitFor(() => getByTestId('webview'));
    mockInject.mockClear();
    // A statusPoll request for the configured address-less pair must reach the
    // host callback and get a response posted back — proving the dispatcher wires
    // onAddressInit/onStatusPoll through, not just that a backup WebView renders.
    await act(async () => {
      getByTestId('webview').props.onMessage({
        nativeEvent: {
          data: JSON.stringify({
            type: 'meshBackupJitRequest',
            payload: { callId: 'c1', method: 'statusPoll', symbol: 'USDC', networkId: 'net-guid' },
          }),
        },
      });
    });
    expect(onStatusPoll).toHaveBeenCalledWith('USDC', 'net-guid');
    await waitFor(() => expect(mockInject).toHaveBeenCalled());
    const script: string = mockInject.mock.calls[mockInject.mock.calls.length - 1][0];
    expect(script).toContain('meshBackupJitResponse');
    expect(script).toContain('0xabc');
  });

  it('renders correctly when linkToken and accessTokens are provided', () => {
    render(
      <LinkConnect
        linkToken={SAMPLE_LINK_TOKEN}
        settings={{
          language: 'en',
          accessTokens: [
            {
              accountId: '1234567890',
              accountName: 'Test Account',
              accessToken: '1234567890',
              brokerType: 'test',
              brokerName: 'Test Broker',
            },
          ],
        }}
      />
    );
  });

  it('renders correctly when linkToken and displayFiatCurrency are provided', async () => {
    const { getByTestId } = render(
      <LinkConnect
        linkToken={SAMPLE_LINK_TOKEN}
        settings={{
          language: 'en',
          displayFiatCurrency: 'USD',
        }}
      />
    );
    await waitFor(() => {
      const webview = getByTestId('webview');
      expect(webview.props.source.uri).toContain('lng=en');
      expect(webview.props.source.uri).toContain('fiatCur=USD');
    });
  });

  it('renders correctly when linkToken is provided', () => {
    const tree = render(<LinkConnect linkToken={SAMPLE_LINK_TOKEN} />).toJSON();
    expect(tree).toMatchSnapshot();
  });

  /**
   * PRG-2530. A link token's code works once, so a second WebView mount for the
   * same token loads Link with a spent code and the user gets "Session expired".
   * The host app that reported this resolves its display currency after Link has
   * already mounted, which is the case that actually remounted.
   *
   * The `onExit` case below is a guard, not a regression test: that dependency
   * made the effect re-run, but the teardown and rebuild happened in one commit
   * so no remount reached the user. It is here so a later change cannot turn
   * that rerun into one.
   */
  describe('does not remount the web view for the same link token', () => {
    beforeEach(() => {
      mockWebViewMount.mockClear();
    });

    it('when a setting changes after mount', async () => {
      const { rerender } = render(
        <LinkConnect
          linkToken={SAMPLE_LINK_TOKEN}
          settings={{ displayFiatCurrency: 'USD' }}
        />
      );
      await waitFor(() => expect(mockWebViewMount).toHaveBeenCalledTimes(1));

      rerender(
        <LinkConnect
          linkToken={SAMPLE_LINK_TOKEN}
          settings={{ displayFiatCurrency: 'EUR' }}
        />
      );

      expect(mockWebViewMount).toHaveBeenCalledTimes(1);
      // The settings that built the page stay; a new one needs a new token.
      expect(mockWebViewMount.mock.calls[0][0]).toContain('fiatCur=USD');
    });

    it('when the host passes a new onExit on every render', async () => {
      const { rerender } = render(
        <LinkConnect linkToken={SAMPLE_LINK_TOKEN} onExit={() => undefined} />
      );
      await waitFor(() => expect(mockWebViewMount).toHaveBeenCalledTimes(1));

      rerender(
        <LinkConnect linkToken={SAMPLE_LINK_TOKEN} onExit={() => undefined} />
      );

      expect(mockWebViewMount).toHaveBeenCalledTimes(1);
    });

    it('but does mount again for a different link token', async () => {
      const { rerender } = render(
        <LinkConnect
          linkToken={SAMPLE_LINK_TOKEN}
          settings={{ displayFiatCurrency: 'USD' }}
        />
      );
      await waitFor(() => expect(mockWebViewMount).toHaveBeenCalledTimes(1));

      const nextToken = Buffer.from(
        `${Buffer.from(SAMPLE_LINK_TOKEN, 'base64').toString()}&next=1`
      ).toString('base64');
      rerender(
        <LinkConnect
          linkToken={nextToken}
          settings={{ displayFiatCurrency: 'EUR' }}
        />
      );

      await waitFor(() => expect(mockWebViewMount).toHaveBeenCalledTimes(2));
      expect(mockWebViewMount.mock.calls[1][0]).toContain('fiatCur=EUR');
    });
  });

  it('handles onError callback for invalid linkToken', () => {
    render(<LinkConnect linkToken={'invalid=='} onExit={mockOnExit} />);
    expect(mockOnExit).toHaveBeenCalledWith('Invalid link token provided');
  });

  it('loads a link token whose URL has raw JSON in the query', async () => {
    mockWebViewMount.mockClear();
    const url =
      'https://link.meshpay.com/?token=abc&clientId=org-1&flow={"flow"%3A"login"%2C"entry"%3A{"type"%3A"catalog"}}';
    render(
      <LinkConnect
        linkToken={Buffer.from(url).toString('base64')}
        onExit={mockOnExit}
      />
    );
    await waitFor(() => expect(mockWebViewMount).toHaveBeenCalledTimes(1));
    expect(mockOnExit).not.toHaveBeenCalled();
    expect(mockWebViewMount.mock.calls[0][0]).toContain(
      'flow=%7B%22flow%22%3A%22login%22%2C%22entry%22%3A%7B%22type%22%3A%22catalog%22%7D%7D'
    );
  });

  it.each([
    'http://web.meshconnect.com/',
    'https://accounts.google.com/',
    'https://a.meshconnect.com.attacker.example/',
    'https://web.meshconnect.com@attacker.example/',
    'https://web.meshconnect.com\\@attacker.example/',
    'https://web.meshconnect.com#@attacker.example/?platform=reactNative|',
  ])('rejects a link token for %s and never loads it', (url) => {
    mockWebViewMount.mockClear();
    const linkToken = Buffer.from(url).toString('base64');
    render(<LinkConnect linkToken={linkToken} onExit={mockOnExit} />);
    expect(mockOnExit).toHaveBeenCalledWith('Invalid link token provided');
    expect(mockWebViewMount).not.toHaveBeenCalled();
  });

  it('rejects a non-Mesh link token even with the domain whitelist disabled', () => {
    mockWebViewMount.mockClear();
    const linkToken = Buffer.from('https://attacker.example/').toString('base64');
    render(
      <LinkConnect
        linkToken={linkToken}
        disableDomainWhiteList
        onExit={mockOnExit}
      />
    );
    expect(mockOnExit).toHaveBeenCalledWith('Invalid link token provided');
    expect(mockWebViewMount).not.toHaveBeenCalled();
  });

  it('still loads a Mesh link token with the domain whitelist disabled', () => {
    mockWebViewMount.mockClear();
    render(
      <LinkConnect
        linkToken={SAMPLE_LINK_TOKEN}
        disableDomainWhiteList
        onExit={mockOnExit}
      />
    );
    expect(mockOnExit).not.toHaveBeenCalled();
    expect(mockWebViewMount).toHaveBeenCalledWith(
      expect.stringContaining('https://web.meshconnect.com/')
    );
  });

  it('rejects the link when a setting would put an unsafe character in the URL', () => {
    mockWebViewMount.mockClear();
    render(
      <LinkConnect
        linkToken={SAMPLE_LINK_TOKEN}
        settings={{ displayFiatCurrency: 'USD|' }}
        onExit={mockOnExit}
      />
    );
    expect(mockOnExit).toHaveBeenCalledWith('Invalid link token provided');
    expect(mockWebViewMount).not.toHaveBeenCalled();
  });

  it('loads a silent migration token on link.meshpay.com', () => {
    mockWebViewMount.mockClear();
    const linkToken = Buffer.from(
      'https://link.meshpay.com?token=AbC-_.~123'
    ).toString('base64');
    render(<LinkConnect linkToken={linkToken} onExit={mockOnExit} />);
    expect(mockOnExit).not.toHaveBeenCalled();
    expect(mockWebViewMount).toHaveBeenCalledWith(
      'https://link.meshpay.com?token=AbC-_.~123&platform=reactNative'
    );
  });

  describe('access tokens go to the Link page only', () => {
    const hostile = [
      "x'; window.pwned = 1; //",
      "John's IRA",
      'back\\slash "quote"',
      'line\nbreak',
      `sep${String.fromCharCode(0x2028)}${String.fromCharCode(0x2029)}`,
      '</script><script>window.pwned = 1</script>',
    ];
    const accessTokens = hostile.map((accountName, i) => ({
      accountId: `${i}`,
      accountName,
      accessToken: `token-${i}`,
      brokerType: 'robinhood' as const,
      brokerName: 'Robinhood',
    }));

    // Renders Link (the link token is on web.meshconnect.com) and runs the
    // script the WebView gives every page, on a page at this location.
    const runOnPage = async (
      protocol: string,
      hostname: string,
      settings?: object,
      preparePage?: (page: Record<string, unknown>) => void
    ) => {
      const { getByTestId } = render(
        <LinkConnect linkToken={SAMPLE_LINK_TOKEN} settings={settings} />
      );
      await waitFor(() => getByTestId('webview'));
      const page: Record<string, unknown> = { location: { protocol, hostname } };
      preparePage?.(page);
      // eslint-disable-next-line no-new-func
      new Function('window', getByTestId('webview').props.injectedJavaScript)(page);
      return page;
    };

    it('gives the Link page exactly the given tokens', async () => {
      const page = await runOnPage('https:', 'web.meshconnect.com', { accessTokens });

      expect(JSON.parse(page.accessTokens as string)).toEqual(accessTokens);
      expect(page.pwned).toBeUndefined();
      expect(page.meshSdkPlatform).toBe('reactNative');
      expect(page.meshSdkVersion).toEqual(expect.any(String));
    });

    it.each([
      ['https:', 'attacker.example'],
      ['https:', 'web.meshconnect.com.attacker.example'],
      // An OAuth page the WebView went to.
      ['https:', 'www.okx.com'],
      // Same host over http: content an attacker on the network could serve.
      ['http:', 'web.meshconnect.com'],
      // Another Mesh site, not the Link page.
      ['https:', 'www.meshconnect.com'],
    ])('gives no tokens to a page on %s//%s', async (protocol, hostname) => {
      const page = await runOnPage(protocol, hostname, { accessTokens });

      expect(page.accessTokens).toBeUndefined();
      expect(page.meshSdkPlatform).toBe('reactNative');
    });

    it('gives no tokens without settings', async () => {
      const page = await runOnPage('https:', 'web.meshconnect.com');

      expect(page.accessTokens).toBeUndefined();
    });

    it('a page that is not the Link page cannot read the tokens from the script source', async () => {
      const leaks: { callers: unknown[]; functions: unknown[] } = {
        callers: [],
        functions: [],
      };
      // A page script can make window.meshSdkPlatform a setter and look up
      // who called it. The setter must be sloppy (this test file is strict).
      // eslint-disable-next-line no-new-func
      const addSpySetter = new Function(
        'page',
        'leaks',
        `Object.defineProperty(page, 'meshSdkPlatform', {
          set: function () {
            leaks.callers.push(arguments.callee.caller);
            var prepare = Error.prepareStackTrace;
            Error.prepareStackTrace = function (error, frames) { return frames; };
            var frames = new Error().stack;
            Error.prepareStackTrace = prepare;
            frames.forEach(function (frame) { leaks.functions.push(frame.getFunction()); });
          },
        });`
      );

      await runOnPage('https:', 'attacker.example', { accessTokens }, (page) =>
        addSpySetter(page, leaks)
      );

      expect(leaks.callers).toEqual([null]);
      const sources = leaks.functions.filter(Boolean).map(String).join('\n');
      accessTokens.forEach(({ accessToken }) =>
        expect(sources).not.toContain(accessToken)
      );
    });
  });

  describe('a main page that is not allowed (Android POST)', () => {
    const blockedMessage =
      'Link was closed because it started to load a page that is not allowed';

    afterEach(() => mockStopLoading.mockClear());

    it.each([
      'https://web.meshconnect.com/broker-connect/catalog',
      'https://www.okx.com/account/oauth',
      'https://accounts.google.com/o/oauth2/auth',
      'about:blank',
    ])('lets %s load', async (url) => {
      const onEvent = jest.fn();
      const { getByTestId } = render(
        <LinkConnect linkToken={SAMPLE_LINK_TOKEN} onEvent={onEvent} onExit={mockOnExit} />
      );
      await waitFor(() => getByTestId('webview'));
      act(() => getByTestId('webview').props.onLoadStart({ nativeEvent: { url } }));

      expect(mockStopLoading).not.toHaveBeenCalled();
      expect(onEvent).not.toHaveBeenCalled();
      expect(mockOnExit).not.toHaveBeenCalled();
      expect(getByTestId('webview')).toBeTruthy();
    });

    it('stops it, removes the WebView and closes Link', async () => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
      const { getByTestId, queryByTestId } = render(
        <LinkConnect linkToken={SAMPLE_LINK_TOKEN} onExit={mockOnExit} />
      );
      await waitFor(() => getByTestId('webview'));
      // Blocked before the first onLoadEnd, so the loading overlay is still up.
      expect(getByTestId('loading-overlay')).toBeTruthy();
      act(() =>
        getByTestId('webview').props.onLoadStart({
          nativeEvent: { url: 'https://attacker.example/' },
        })
      );

      expect(mockStopLoading).toHaveBeenCalledTimes(1);
      expect(queryByTestId('webview')).toBeNull();
      expect(queryByTestId('loading-overlay')).toBeNull();
      expect(mockOnExit).toHaveBeenCalledWith(blockedMessage);
      expect(warn).toHaveBeenCalledWith(
        'Link was closed: this page is not allowed',
        'https://attacker.example/'
      );
      warn.mockRestore();
    });

    it('closes Link once, however often the blocked page navigates', async () => {
      const { getByTestId } = render(
        <LinkConnect linkToken={SAMPLE_LINK_TOKEN} onExit={mockOnExit} />
      );
      await waitFor(() => getByTestId('webview'));
      const { onLoadStart } = getByTestId('webview').props;
      act(() => {
        onLoadStart({ nativeEvent: { url: 'https://attacker.example/' } });
        onLoadStart({ nativeEvent: { url: 'https://attacker.example/a' } });
      });

      expect(mockStopLoading).toHaveBeenCalledTimes(1);
      expect(mockOnExit).toHaveBeenCalledTimes(1);
    });

    it('the SDK handlers open nothing once Link is blocked', async () => {
      const { getByTestId } = render(
        <LinkConnect linkToken={SAMPLE_LINK_TOKEN} onExit={mockOnExit} />
      );
      await waitFor(() => getByTestId('webview'));
      const props = getByTestId('webview').props;
      act(() => props.onLoadStart({ nativeEvent: { url: 'https://attacker.example/' } }));

      props.onOpenWindow({ nativeEvent: { targetUrl: 'https://attacker.example/x' } });
      const result = props.onShouldStartLoadWithRequest({ url: 'metamask://wc?uri=x' });

      expect(result).toBe(false);
      expect(Linking.openURL).not.toHaveBeenCalled();
    });

    it('opens a new WebView for a new link token', async () => {
      const { getByTestId, queryByTestId, rerender } = render(
        <LinkConnect linkToken={SAMPLE_LINK_TOKEN} onExit={mockOnExit} />
      );
      await waitFor(() => getByTestId('webview'));
      act(() =>
        getByTestId('webview').props.onLoadStart({
          nativeEvent: { url: 'https://attacker.example/' },
        })
      );
      expect(queryByTestId('webview')).toBeNull();

      rerender(
        <LinkConnect
          linkToken={Buffer.from('https://web.meshconnect.com/other').toString('base64')}
          onExit={mockOnExit}
        />
      );
      await waitFor(() => getByTestId('webview'));
    });

    it('lets it load when the integrator disabled the domain whitelist', async () => {
      const { getByTestId } = render(
        <LinkConnect linkToken={SAMPLE_LINK_TOKEN} disableDomainWhiteList onExit={mockOnExit} />
      );
      await waitFor(() => getByTestId('webview'));
      act(() =>
        getByTestId('webview').props.onLoadStart({
          nativeEvent: { url: 'https://attacker.example/' },
        })
      );

      expect(mockStopLoading).not.toHaveBeenCalled();
      expect(mockOnExit).not.toHaveBeenCalled();
      expect(getByTestId('webview')).toBeTruthy();
    });
  });

  it('clears loading state on onLoadEnd', async () => {
    const { getByTestId } = render(<LinkConnect linkToken={SAMPLE_LINK_TOKEN} />);
    await waitFor(() => {
      getByTestId('webview').props.onLoadEnd();
    });
  });

  it('onShouldStartLoadWithRequest allows http URLs', async () => {
    const { getByTestId } = render(<LinkConnect linkToken={SAMPLE_LINK_TOKEN} />);
    await waitFor(() => {
      const result = getByTestId('webview').props.onShouldStartLoadWithRequest({
        url: 'https://web.meshconnect.com/broker-connect/catalog',
      });
      expect(result).toBe(true);
    });
  });

  it.each([
    'https://evil.example?.google.com/',
    'https://evil.example#.okx.com',
    'https://x.okx.com.evil.example/',
    'https://m.stripe.network.evil.example/',
  ])(
    'onShouldStartLoadWithRequest keeps %s out of the WebView (prefix match in originWhitelist)',
    async (url) => {
      const { getByTestId } = render(<LinkConnect linkToken={SAMPLE_LINK_TOKEN} />);
      await waitFor(() => getByTestId('webview'));

      expect(getByTestId('webview').props.onShouldStartLoadWithRequest({ url })).toBe(false);
      expect(Linking.openURL).toHaveBeenCalledWith(url);
    }
  );

  it('onShouldStartLoadWithRequest loads an allowed exchange page', async () => {
    const { getByTestId } = render(<LinkConnect linkToken={SAMPLE_LINK_TOKEN} />);
    await waitFor(() => getByTestId('webview'));

    expect(
      getByTestId('webview').props.onShouldStartLoadWithRequest({
        url: 'https://www.okx.com/account/oauth',
      })
    ).toBe(true);
  });

  it('onShouldStartLoadWithRequest leaves other pages to the integrator when the whitelist is disabled', async () => {
    const { getByTestId } = render(
      <LinkConnect linkToken={SAMPLE_LINK_TOKEN} disableDomainWhiteList />
    );
    await waitFor(() => getByTestId('webview'));

    expect(
      getByTestId('webview').props.onShouldStartLoadWithRequest({
        url: 'https://attacker.example/',
      })
    ).toBe(true);
  });

  it('onShouldStartLoadWithRequest opens external URLs via Linking and returns false', async () => {
    const { getByTestId } = render(<LinkConnect linkToken={SAMPLE_LINK_TOKEN} />);
    await waitFor(() => {
      const result = getByTestId('webview').props.onShouldStartLoadWithRequest({
        url: 'https://coinbase.com/oauth/authorize?client_id=test',
      });
      expect(Linking.openURL).toHaveBeenCalledWith(
        'https://coinbase.com/oauth/authorize?client_id=test'
      );
      expect(result).toBe(false);
    });
  });

  it('onShouldStartLoadWithRequest opens Binance app auth externally', async () => {
    const { getByTestId } = render(<LinkConnect linkToken={SAMPLE_LINK_TOKEN} />);
    await waitFor(() => {
      const result = getByTestId('webview').props.onShouldStartLoadWithRequest({
        url: 'https://app.binance.com/en/oauth/authorize?client_id=mesh',
      });
      expect(Linking.openURL).toHaveBeenCalledWith(
        'https://app.binance.com/en/oauth/authorize?client_id=mesh'
      );
      expect(result).toBe(false);
    });
  });

  it('onOpenWindow opens the popup target URL externally (OAuth handoff)', async () => {
    const { getByTestId } = render(<LinkConnect linkToken={SAMPLE_LINK_TOKEN} />);
    await waitFor(() => {
      getByTestId('webview').props.onOpenWindow({
        nativeEvent: {
          targetUrl: 'https://login.coinbase.com/oauth2/auth?client_id=mesh',
        },
      });
      expect(Linking.openURL).toHaveBeenCalledWith(
        'https://login.coinbase.com/oauth2/auth?client_id=mesh'
      );
    });
  });

  it('onOpenWindow ignores a non-http target (e.g. about:blank)', async () => {
    const { getByTestId } = render(<LinkConnect linkToken={SAMPLE_LINK_TOKEN} />);
    (Linking.openURL as jest.Mock).mockClear();
    await waitFor(() => {
      getByTestId('webview').props.onOpenWindow({
        nativeEvent: { targetUrl: 'about:blank' },
      });
      expect(Linking.openURL).not.toHaveBeenCalled();
    });
  });

  // PRG-3183 allowed https only here, which also excluded custom schemes — at the
  // time nothing needed one. Wallet deep links do (ONC-447), so the rule is now
  // https plus app schemes, minus anything that can execute or read local state.
  it('onOpenWindow ignores dangerous / insecure schemes', async () => {
    const { getByTestId } = render(<LinkConnect linkToken={SAMPLE_LINK_TOKEN} />);
    (Linking.openURL as jest.Mock).mockClear();
    await waitFor(() => {
      const webview = getByTestId('webview');
      [
        'javascript:alert(1)',
        'data:text/html,<script>alert(1)</script>',
        'file:///etc/passwd',
        'content://com.example.provider/secrets',
        'intent://scan/#Intent;scheme=zxing;end',
        'blob:https://example.com/uuid',
        'http://insecure.example.com',
        undefined,
        '',
      ].forEach((targetUrl) => {
        webview.props.onOpenWindow({ nativeEvent: { targetUrl } });
      });
      expect(Linking.openURL).not.toHaveBeenCalled();
    });
  });

  // ONC-447: the Android popup path for a wallet deep link. Dropping these is
  // what left "Open <wallet>" doing nothing in react-native hosts.
  it.each([
    'dfw://wc?uri=wc%3Atopic%402',
    'metamask://wc?uri=wc%3Atopic%402',
    'robinhood://wc?uri=wc%3Atopic%402',
  ])('onOpenWindow launches the wallet deep link %s', async (targetUrl) => {
    const { getByTestId } = render(<LinkConnect linkToken={SAMPLE_LINK_TOKEN} />);
    (Linking.openURL as jest.Mock).mockClear();
    await waitFor(() => {
      getByTestId('webview').props.onOpenWindow({ nativeEvent: { targetUrl } });
      expect(Linking.openURL).toHaveBeenCalledWith(targetUrl);
    });
  });

  // Same-frame twin of the above: reachable when the scheme is whitelisted, which
  // previously fell through to `startsWith('http')` and was dropped silently.
  it('onShouldStartLoadWithRequest launches a wallet deep link and returns false', async () => {
    const { getByTestId } = render(<LinkConnect linkToken={SAMPLE_LINK_TOKEN} />);
    (Linking.openURL as jest.Mock).mockClear();
    await waitFor(() => {
      const result = getByTestId('webview').props.onShouldStartLoadWithRequest({
        url: 'dfw://wc?uri=wc%3Atopic%402',
      });
      expect(Linking.openURL).toHaveBeenCalledWith('dfw://wc?uri=wc%3Atopic%402');
      expect(result).toBe(false);
    });
  });

  // PRG-3107 required Binance auth to reach a handler the SDK controls. With
  // multiple windows back at the library default, Android popups arrive here
  // instead of in onShouldStartLoadWithRequest — this pins that it still opens.
  it('onOpenWindow opens Binance app auth externally (PRG-3107 via the popup path)', async () => {
    const { getByTestId } = render(<LinkConnect linkToken={SAMPLE_LINK_TOKEN} />);
    (Linking.openURL as jest.Mock).mockClear();
    await waitFor(() => {
      getByTestId('webview').props.onOpenWindow({
        nativeEvent: {
          targetUrl: 'https://app.binance.com/en/oauth/authorize?client_id=mesh',
        },
      });
      expect(Linking.openURL).toHaveBeenCalledWith(
        'https://app.binance.com/en/oauth/authorize?client_id=mesh'
      );
    });
  });

  it('keeps Android popups routed to a handler the SDK controls', async () => {
    const { getByTestId } = render(<LinkConnect linkToken={SAMPLE_LINK_TOKEN} />);
    await waitFor(() => {
      const webview = getByTestId('webview');
      // false would make Android target="_blank" a same-frame navigation, which
      // react-native-webview gates behind Linking.canOpenURL before our handler.
      expect(webview.props.setSupportMultipleWindows).toBe(true);
      expect(typeof webview.props.onOpenWindow).toBe('function');
    });
  });

  it('onOpenWindow swallows a failed external open (no unhandled rejection)', async () => {
    (Linking.openURL as jest.Mock).mockRejectedValueOnce(new Error('no handler'));
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const { getByTestId } = render(<LinkConnect linkToken={SAMPLE_LINK_TOKEN} />);
    await waitFor(() => {
      getByTestId('webview').props.onOpenWindow({
        nativeEvent: { targetUrl: 'https://login.coinbase.com/oauth2/auth' },
      });
    });
    await waitFor(() => expect(warn).toHaveBeenCalled());
    warn.mockRestore();
  });

  it('emits webViewLoadFailed event on WebView onError', async () => {
    const mockOnEvent = jest.fn();
    const { getByTestId } = render(
      <LinkConnect linkToken={SAMPLE_LINK_TOKEN} onEvent={mockOnEvent} />
    );
    await waitFor(() => {
      getByTestId('webview').props.onError({
        nativeEvent: {
          url: 'https://web.meshconnect.com/chunk.js',
          code: -1009,
          description: 'The Internet connection appears to be offline.',
        },
      });
      expect(mockOnEvent).toHaveBeenCalledWith({
        type: 'webViewLoadFailed',
        payload: {
          url: 'https://web.meshconnect.com/chunk.js',
          errorCode: -1009,
          errorDescription: 'The Internet connection appears to be offline.',
        },
      });
    });
  });

  it('triggers auto-reload on onError when not OAuth in progress', async () => {
    const { getByTestId } = render(<LinkConnect linkToken={SAMPLE_LINK_TOKEN} />);
    await waitFor(() => {
      getByTestId('webview').props.onError({
        nativeEvent: { url: 'https://web.meshconnect.com/chunk.js', code: -1009, description: '' },
      });
      expect(mockReload).toHaveBeenCalledTimes(1);
    });
  });

  it('does not auto-reload on onError when OAuth is in progress', async () => {
    const { getByTestId } = render(<LinkConnect linkToken={SAMPLE_LINK_TOKEN} />);
    await waitFor(() => {
      const webview = getByTestId('webview');
      webview.props.onMessage({
        nativeEvent: { url: 'https://web.meshconnect.com/catalog', data: JSON.stringify({ type: 'integrationOAuthStarted' }) },
      });
      webview.props.onError({
        nativeEvent: { url: 'https://web.meshconnect.com/chunk.js', code: -1009, description: '' },
      });
      expect(mockReload).not.toHaveBeenCalled();
    });
  });

  it('emits webViewLoadFailed event on WebView onHttpError', async () => {
    const mockOnEvent = jest.fn();
    const { getByTestId } = render(
      <LinkConnect linkToken={SAMPLE_LINK_TOKEN} onEvent={mockOnEvent} />
    );
    await waitFor(() => {
      getByTestId('webview').props.onHttpError({
        nativeEvent: {
          url: 'https://web.meshconnect.com/oauth-status',
          statusCode: 503,
        },
      });
      expect(mockOnEvent).toHaveBeenCalledWith({
        type: 'webViewLoadFailed',
        payload: {
          url: 'https://web.meshconnect.com/oauth-status',
          errorCode: 503,
        },
      });
    });
  });

  it('triggers auto-reload on onHttpError for 5xx responses', async () => {
    const { getByTestId } = render(<LinkConnect linkToken={SAMPLE_LINK_TOKEN} />);
    await waitFor(() => {
      getByTestId('webview').props.onHttpError({
        nativeEvent: { url: 'https://web.meshconnect.com/', statusCode: 503 },
      });
      expect(mockReload).toHaveBeenCalledTimes(1);
    });
  });

  it('does not auto-reload on onHttpError for 4xx responses', async () => {
    const { getByTestId } = render(<LinkConnect linkToken={SAMPLE_LINK_TOKEN} />);
    await waitFor(() => {
      getByTestId('webview').props.onHttpError({
        nativeEvent: { url: 'https://web.meshconnect.com/', statusCode: 404 },
      });
      expect(mockReload).not.toHaveBeenCalled();
    });
  });

  it('triggers reload on onContentProcessDidTerminate when not OAuth in progress', async () => {
    const { getByTestId } = render(<LinkConnect linkToken={SAMPLE_LINK_TOKEN} />);
    await waitFor(() => {
      getByTestId('webview').props.onContentProcessDidTerminate();
      expect(mockReload).toHaveBeenCalledTimes(1);
    });
  });

  it('reloads on onContentProcessDidTerminate even during OAuth (dead renderer recovers)', async () => {
    const { getByTestId } = render(<LinkConnect linkToken={SAMPLE_LINK_TOKEN} />);
    await waitFor(() => {
      const webview = getByTestId('webview');
      webview.props.onMessage({
        nativeEvent: { url: 'https://web.meshconnect.com/catalog', data: JSON.stringify({ type: 'integrationOAuthStarted' }) },
      });
      // A dead render process can't finish an OAuth, so it must recover
      // regardless of isOAuthInProgress; the old behavior left a blank/stuck
      // WebView.
      webview.props.onContentProcessDidTerminate();
      expect(mockReload).toHaveBeenCalledTimes(1);
    });
  });

  it('triggers reload on onRenderProcessGone when not OAuth in progress', async () => {
    const { getByTestId } = render(<LinkConnect linkToken={SAMPLE_LINK_TOKEN} />);
    await waitFor(() => {
      getByTestId('webview').props.onRenderProcessGone();
      expect(mockReload).toHaveBeenCalledTimes(1);
    });
  });

  it('reloads on onRenderProcessGone even during OAuth (dead renderer recovers)', async () => {
    const { getByTestId } = render(<LinkConnect linkToken={SAMPLE_LINK_TOKEN} />);
    await waitFor(() => {
      const webview = getByTestId('webview');
      webview.props.onMessage({
        nativeEvent: { url: 'https://web.meshconnect.com/catalog', data: JSON.stringify({ type: 'integrationOAuthStarted' }) },
      });
      webview.props.onRenderProcessGone();
      expect(mockReload).toHaveBeenCalledTimes(1);
    });
  });

  it('recovers a dead WebView on foreground return after a backgrounded renderer death', async () => {
    let appStateCb: ((s: string) => void) | undefined;
    jest
      .spyOn(AppState, 'addEventListener')
      .mockImplementation((event: any, cb: any) => {
        if (event === 'change') appStateCb = cb;
        return { remove: jest.fn() } as any;
      });
    const { getByTestId } = render(<LinkConnect linkToken={SAMPLE_LINK_TOKEN} />);
    await waitFor(() => getByTestId('webview'));
    // Renderer dies while backgrounded: no immediate reload (it would not
    // take), just the rendererGone flag.
    (AppState as any).currentState = 'background';
    getByTestId('webview').props.onRenderProcessGone();
    expect(mockReload).toHaveBeenCalledTimes(0);
    // Coming back to the foreground recovers the dead WebView.
    (AppState as any).currentState = 'active';
    appStateCb?.('active');
    expect(mockReload).toHaveBeenCalledTimes(1);
    // Flag is cleared, so a later foreground does nothing.
    appStateCb?.('active');
    expect(mockReload).toHaveBeenCalledTimes(1);
  });

  it('does not reload again on a later foreground when the renderer died while active', async () => {
    let appStateCb: ((s: string) => void) | undefined;
    jest
      .spyOn(AppState, 'addEventListener')
      .mockImplementation((event: any, cb: any) => {
        if (event === 'change') appStateCb = cb;
        return { remove: jest.fn() } as any;
      });
    const { getByTestId } = render(<LinkConnect linkToken={SAMPLE_LINK_TOKEN} />);
    await waitFor(() => getByTestId('webview'));
    // Died while foreground: immediate reload, and the flag must NOT be left set.
    getByTestId('webview').props.onRenderProcessGone();
    expect(mockReload).toHaveBeenCalledTimes(1);
    // A later, unrelated foreground must not fire a spurious reload.
    appStateCb?.('active');
    expect(mockReload).toHaveBeenCalledTimes(1);
  });
  describe('Android hardware back', () => {
    const renderWithBackHandler = (onExit?: () => void) => {
      const remove = jest.fn();
      let onBack: () => boolean = () => false;
      jest
        .spyOn(BackHandler, 'addEventListener')
        .mockImplementation((_event, handler) => {
          onBack = handler as () => boolean;
          return { remove };
        });
      const utils = render(
        <LinkConnect linkToken={SAMPLE_LINK_TOKEN} onExit={onExit} />
      );
      return { ...utils, remove, pressBack: () => onBack() };
    };

    beforeEach(() => {
      mockGoBack.mockClear();
    });

    it('goes back in Link history when the WebView can go back', async () => {
      const onExit = jest.fn();
      const { getByTestId, pressBack } = renderWithBackHandler(onExit);
      await waitFor(() => getByTestId('webview'));
      act(() => {
        getByTestId('webview').props.onNavigationStateChange({
          url: 'https://link.meshconnect.com/binance-direct/deposit',
          canGoBack: true,
        });
      });

      expect(pressBack()).toBe(true);
      expect(mockGoBack).toHaveBeenCalledTimes(1);
      expect(onExit).not.toHaveBeenCalled();
    });

    it('exits Link when there is no Link history to go back to', async () => {
      const alertSpy = jest.spyOn(Alert, 'alert');
      const onExit = jest.fn();
      const { getByTestId, pressBack } = renderWithBackHandler(onExit);
      await waitFor(() => getByTestId('webview'));
      act(() => {
        getByTestId('webview').props.onNavigationStateChange({
          url: 'https://link.meshconnect.com/catalog',
          canGoBack: false,
        });
      });

      expect(pressBack()).toBe(true);
      expect(mockGoBack).not.toHaveBeenCalled();
      expect(onExit).toHaveBeenCalledTimes(1);
      expect(alertSpy).not.toHaveBeenCalled();
    });

    it('leaves back to the host app after Link closed a blocked page', async () => {
      const { getByTestId, remove } = renderWithBackHandler(jest.fn());
      await waitFor(() => getByTestId('webview'));
      expect(remove).not.toHaveBeenCalled();
      act(() => {
        const props = getByTestId('webview').props;
        props.onLoadStart({ nativeEvent: { url: 'https://attacker.example/' } });
        props.onNavigationStateChange({ url: 'https://attacker.example/', canGoBack: true });
      });

      expect(remove).toHaveBeenCalledTimes(1);
    });

    it('forgets the previous session history when the link token changes', async () => {
      const onExit = jest.fn();
      const { getByTestId, pressBack, rerender } = renderWithBackHandler(onExit);
      await waitFor(() => getByTestId('webview'));
      act(() => {
        getByTestId('webview').props.onNavigationStateChange({
          url: 'https://link.meshconnect.com/binance-direct/deposit',
          canGoBack: true,
        });
      });

      const nextToken = Buffer.from('https://link.meshconnect.com/next-session').toString('base64');
      rerender(<LinkConnect linkToken={nextToken} onExit={onExit} />);
      await waitFor(() =>
        expect(getByTestId('webview').props.source.uri).toContain('next-session')
      );

      expect(pressBack()).toBe(true);
      expect(mockGoBack).not.toHaveBeenCalled();
      expect(onExit).toHaveBeenCalledTimes(1);
    });

    it('leaves back to the host app when no onExit is given', async () => {
      const { getByTestId, pressBack } = renderWithBackHandler();
      await waitFor(() => getByTestId('webview'));

      expect(pressBack()).toBe(false);
      expect(mockGoBack).not.toHaveBeenCalled();
    });

    it('does not handle back when the link token is invalid', () => {
      const addListener = jest.spyOn(BackHandler, 'addEventListener');
      render(<LinkConnect linkToken={'invalid=='} onExit={mockOnExit} />);
      expect(addListener).not.toHaveBeenCalled();
    });

    it('stops handling back once Link is unmounted', async () => {
      const { getByTestId, unmount, remove } = renderWithBackHandler();
      await waitFor(() => getByTestId('webview'));
      unmount();
      expect(remove).toHaveBeenCalled();
    });
  });
});
