import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Appearance } from 'react-native';
import { WebViewMessageEvent } from 'react-native-webview';
import { WebViewNativeEvent } from 'react-native-webview/lib/WebViewTypes';

import {
  decode64,
  encodeLinkUrlJson,
  isTrustedLinkUrl,
  isMeshPageUrl,
  addURLParam,
  removeURLParam,
  isDarkLinkTheme,
  isMfsLinkUrl,
  resolveLanguage,
  isDuplicateLinkEventType,
} from '../utils';
import { sdkSpecs } from '../utils/sdkConfig';
import {
  AccessTokenPayload,
  DelayedAuthPayload,
  LinkConnectTokenConfiguration,
  LinkPayload,
  TransferFinishedPayload,
  isLinkEventTypeKey,
  mappedLinkEvents,
} from '../';

const useSDKCallbacks = (props: LinkConnectTokenConfiguration) => {
  const [linkUrl, setLinkUrl] = useState<string | null>(null);
  const [showWebView, setShowWebView] = useState(false);
  const [showNativeNavbar, setShowNativeNavbar] = useState(false);
  // Read once per Link page, like the page itself: Link doesn't follow a device
  // switch mid-session.
  const [systemIsDark, setSystemIsDark] = useState(false);
  const isOAuthInProgress = useRef(false);
  // The settings that built the current page. A link token's code works once, so
  // rebuilding the web view for a later settings change would only replay a spent
  // code and land the user on "Session expired". Settings are therefore boot
  // parameters: read when the token mounts, and again only for a new token.
  const bootSettings = useRef<{
    token: string;
    settings: LinkConnectTokenConfiguration['settings'];
  }>();

  useEffect(() => {
    try {
      if (props.linkToken) {
        if (bootSettings.current?.token !== props.linkToken) {
          bootSettings.current = {
            token: props.linkToken,
            settings: props.settings,
          };
        }
        const settings = bootSettings.current.settings;
        // Link tokens can carry raw JSON in the query; see encodeLinkUrlJson.
        let decodedUrl = encodeLinkUrlJson(decode64(props.linkToken));

        // The decoded host decides who gets the access tokens and the
        // callback bridge, so it must be a Mesh Link host.
        if (!isTrustedLinkUrl(decodedUrl)) {
          throw new Error('Invalid link token provided');
        }

        // Resolved, so 'system' and the same device tag share a page.
        const settingsLanguage = resolveLanguage(settings?.language);
        const deviceIsDark = Appearance.getColorScheme() === 'dark';

        // The token can already carry a th (some backends add th=dark);
        // the app's theme replaces it. 'system' is sent as the device's light/dark.
        const settingsTheme = settings?.theme;
        if (settingsTheme) {
          const th =
            settingsTheme === 'system'
              ? deviceIsDark
                ? 'dark'
                : 'light'
              : settingsTheme;
          decodedUrl = addURLParam(removeURLParam(decodedUrl, 'th'), 'th', th);
        }

        // Add the `language` to the URL as a `lng` query parameter.
        // `'system'` resolves to the device locale (see resolveLanguage).
        if (settingsLanguage) {
          decodedUrl = addURLParam(decodedUrl, 'lng', settingsLanguage);
        }

        // Add the `displayFiatCurrency` to the URL as a `fiatCur` query parameter
        const settingsFiatCurrency = settings?.displayFiatCurrency;
        if (settingsFiatCurrency) {
          decodedUrl = addURLParam(decodedUrl, 'fiatCur', settingsFiatCurrency);
        }

        if (!/[?&]platform=/.test(decodedUrl)) {
          decodedUrl = addURLParam(decodedUrl, 'platform', sdkSpecs.platform);
        }

        // Check again with the params added: the WebView loads this exact
        // string, so the host must still be a Mesh Link host.
        if (!isTrustedLinkUrl(decodedUrl)) {
          throw new Error('Invalid link token provided');
        }

        // Save the decoded URL to state to load in the WebView
        setSystemIsDark(deviceIsDark);
        setLinkUrl(decodedUrl);
        setShowWebView(true);
      }
      // eslint-disable-next-line
    } catch (err: any) {
      props.onExit?.(
        err?.message || 'An error occurred during connection establishment'
      );
    }

    return () => {
      setLinkUrl(null);
      setShowWebView(false);
      isOAuthInProgress.current = false;
    };
    // Only the token, deliberately. `onExit` used to be here, so a host passing a
    // new function identity on every render tore the web view down and replayed a
    // spent code. The settings used to be here too; see `bootSettings` above.
  }, [props.linkToken]);

  const darkTheme = useMemo(
    () => (linkUrl ? isDarkLinkTheme(linkUrl, systemIsDark) : undefined),
    [linkUrl, systemIsDark]
  );
  const isMfs = useMemo(
    () => (linkUrl ? isMfsLinkUrl(linkUrl) : false),
    [linkUrl]
  );

  // istanbul ignore next
  const showCloseAlert = () =>
    Alert.alert(
      'Are you sure you want to exit?',
      'Your progress will be lost.',
      [
        {
          text: 'Cancel',
          style: 'cancel',
        },
        {
          text: 'Exit',
          onPress: () => {
            props.onExit?.();
          },
        },
      ]
    );

  // istanbul ignore next
  const handleMessage = (event: WebViewMessageEvent) => {
    // The bridge drives onExit, onIntegrationConnected and onTransferFinished,
    // so only a Mesh page may use it. From react-native-webview 13.13.1 the URL
    // is the sending frame's: its URL on iOS, its origin on Android WebView 86
    // and newer. Older versions send the main page URL for every frame.
    if (!isMeshPageUrl(event.nativeEvent.url)) {
      return;
    }
    let nativeEventData;
    try {
      nativeEventData = JSON.parse(event.nativeEvent.data);
    } catch {
      // Not a bridge message.
      return;
    }
    // JSON.parse also returns null, numbers and strings: not bridge messages.
    if (typeof nativeEventData !== 'object' || nativeEventData === null) {
      return;
    }
    const { type, payload } = nativeEventData;

    const eventType = mappedLinkEvents[type] || type;

    switch (type) {
      case 'close':
      case 'done':
      case 'exit': {
        isOAuthInProgress.current = false;
        props.onExit?.(payload);
        break;
      }

      case 'showClose': {
        showCloseAlert();
        break;
      }

      case 'showNativeNavbar': {
        setShowNativeNavbar(payload);
        break;
      }

      case 'brokerageAccountAccessToken': {
        isOAuthInProgress.current = false;
        const payloadData: LinkPayload = {
          accessToken: payload as AccessTokenPayload,
        };
        props?.onEvent?.({
          type: eventType,
          payload: payloadData,
        });
        props?.onIntegrationConnected?.(payloadData);
        break;
      }

      case 'delayedAuthentication': {
        isOAuthInProgress.current = false;
        const payloadData: LinkPayload = {
          delayedAuth: payload as DelayedAuthPayload,
        };
        // Not forwarded to onEvent, as on Android.
        props?.onIntegrationConnected?.(payloadData);
        break;
      }

      case 'transferFinished': {
        const payloadData = payload as TransferFinishedPayload;

        props?.onEvent?.({
          type: eventType,
          payload: payloadData,
        });
        props?.onTransferFinished?.(payloadData);
        break;
      }

      case 'loaded': {
        // Not forwarded: Link sends its own `pageLoaded` for each screen.
        break;
      }

      default: {
        if (type === 'integrationOAuthStarted') {
          isOAuthInProgress.current = true;
        }
        if (isLinkEventTypeKey(type) && !isDuplicateLinkEventType(type)) {
          props?.onEvent?.(nativeEventData);
        }
        break;
      }
    }
  };

  const handleNavState = (event: WebViewNativeEvent) => {
    if (event.url.endsWith('/broker-connect/catalog')) {
      setShowNativeNavbar(false);
    }
  };

  return {
    linkUrl,
    showWebView,
    showNativeNavbar,
    darkTheme,
    isMfs,
    isOAuthInProgress, // MutableRefObject<boolean> — read .current in callbacks
    handleMessage,
    handleNavState,
    showCloseAlert,
  };
};

export { useSDKCallbacks };
