import { useEffect, useRef, useState } from 'react';
import { Alert, Appearance } from 'react-native';
import { WebViewMessageEvent } from 'react-native-webview';
import { WebViewNativeEvent } from 'react-native-webview/lib/WebViewTypes';

import {
  decode64,
  isValidUrl,
  buildLinkUrl,
  LinkUrl,
} from '../utils';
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
  const [link, setLink] = useState<LinkUrl | null>(null);
  const [showWebView, setShowWebView] = useState(false);
  const [showNativeNavbar, setShowNativeNavbar] = useState(false);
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
        const decodedUrl = decode64(props.linkToken);

        if (!isValidUrl(decodedUrl)) {
          throw new Error('Invalid link token provided');
        }

        // The device is read once per Link page, like the page itself: Link doesn't follow a
        // device switch mid-session.
        setLink(
          buildLinkUrl(
            decodedUrl,
            bootSettings.current.settings,
            Appearance.getColorScheme() === 'dark'
          )
        );
        setShowWebView(true);
      }
      // eslint-disable-next-line
    } catch (err: any) {
      props.onExit?.(
        err?.message || 'An error occurred during connection establishment'
      );
    }

    return () => {
      setLink(null);
      setShowWebView(false);
      isOAuthInProgress.current = false;
    };
    // Only the token, deliberately. `onExit` used to be here, so a host passing a
    // new function identity on every render tore the web view down and replayed a
    // spent code. The settings used to be here too; see `bootSettings` above.
  }, [props.linkToken]);

  const linkUrl = link?.url ?? null;
  const darkTheme = link?.isDarkTheme;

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
    const nativeEventData = JSON.parse(event.nativeEvent.data);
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
        props?.onEvent?.({
          type: eventType,
          payload: payloadData,
        });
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
        props?.onEvent?.({ type: eventType });
        break;
      }

      default: {
        if (type === 'integrationOAuthStarted') {
          isOAuthInProgress.current = true;
        }
        if (isLinkEventTypeKey(type)) {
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
    isOAuthInProgress, // MutableRefObject<boolean> — read .current in callbacks
    handleMessage,
    handleNavState,
    showCloseAlert,
  };
};

export { useSDKCallbacks };
