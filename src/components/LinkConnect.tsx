import { Linking, View } from 'react-native';
import { WebView } from 'react-native-webview';
import type { WebViewNavigation } from 'react-native-webview';
import type { WebViewNavigationEvent } from 'react-native-webview/lib/WebViewTypes';
import React, { useMemo, useRef, useState } from 'react';

import { NavBar } from './NavBar';
import { SDKContainer } from './SDKContainer';
import { SDKViewContainer } from './SDKViewContainer';
import { LinkConnectBackup } from './LinkConnectBackup';

import type {
  LinkConfiguration,
  LinkConnectTokenConfiguration,
} from '../types';
import { useSDKCallbacks } from '../hooks/useSDKCallbacks';
import { useWebViewRecovery } from '../hooks/useWebViewRecovery';
import { useAndroidBackHandler } from '../hooks/useAndroidBackHandler';
import { sdkSpecs } from '../utils/sdkConfig';
import {
  isAppLaunchScheme,
  isExternallyOpenedOrigin,
  isWhitelistedPageUrl,
  meshPageOrigin,
  toInjectableJson,
} from '../utils';
import { getThemeColors } from '../utils/theme';
import {
  WHITELISTED_ORIGINS,
} from '../constant';

/**
 * Hand a URL to the OS — the external browser for https, the wallet app for a
 * custom scheme.
 *
 * `openURL` is deliberate: it issues a view intent via `startActivity`, so unlike
 * `canOpenURL` it is not subject to Android 11+ package-visibility filtering and
 * resolves whenever the target app is installed. A rejection is unlikely for
 * these URLs, but is caught so a failed open cannot surface as an unhandled
 * promise rejection. Warn in dev only, to avoid noise in integrators'
 * production builds.
 */
const openExternally = (url: string): void => {
  void Linking.openURL(url).catch((err) => {
    if (__DEV__) {
      console.warn('Failed to open external URL', url, err);
    }
  });
};

const LoadingComponentWebview = ({ backgroundColor }: { backgroundColor: string }) => {
  return (
    <View
      testID={'loading-overlay'}
      style={{
        position: 'absolute',
        zIndex: 10,
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor,
      }}
    />
  );
};

/**
 * Single SDK entry point (backup client spec §3.1). Renders the normal Link flow
 * from a `linkToken`, or — when a `backupConfig` is supplied instead — the
 * deposit-only backup flow (with its automatic Level 1 → Level 2 cascade and the
 * `onAddressInit`/`onStatusPoll` JIT callbacks). The hooks below assume the
 * primary (link-token) path, so the backup path is dispatched here, before them.
 */
export const LinkConnect = (props: LinkConfiguration) => {
  if (props.backupConfig) {
    return (
      <LinkConnectBackup
        backupConfig={props.backupConfig}
        widgetOrigin={props.widgetOrigin}
        settings={props.settings}
        renderViewContainer={props.renderViewContainer}
        hideCloseButton={props.hideCloseButton}
        onAddressInit={props.onAddressInit}
        onStatusPoll={props.onStatusPoll}
        onIntegrationConnected={props.onIntegrationConnected}
        onTransferFinished={props.onTransferFinished}
        onEvent={props.onEvent}
        onExit={props.onExit}
      />
    );
  }
  return <LinkConnectPrimary {...props} />;
};

const LinkConnectPrimary = (props: LinkConnectTokenConfiguration) => {
  const {
    showNativeNavbar,
    showWebView,
    linkUrl,
    darkTheme,
    isMfs,
    isOAuthInProgress,
    handleMessage,
    handleNavState,
    showCloseAlert,
  } = useSDKCallbacks(props);
  // A dead render process can't complete an OAuth (the old isOAuthInProgress
  // guard just stranded the flow on a blank WebView), so recovery runs
  // regardless of isOAuthInProgress — see useWebViewRecovery.
  const { webViewRef, hasAutoReloaded, recoverFromRendererDeath } =
    useWebViewRecovery(linkUrl);
  const goBack = () => webViewRef?.current?.goBack();

  // The link URL whose WebView was closed for loading a page that is not
  // allowed. A new link token gets a new WebView. The ref is read by the
  // WebView handlers, which can run again before the state update renders.
  const [blockedLinkUrl, setBlockedLinkUrl] = useState<string | null>(null);
  const blockedLinkUrlRef = useRef<string | null>(null);
  const isBlocked = () => !!linkUrl && blockedLinkUrlRef.current === linkUrl;

  const trackBackNavigation = useAndroidBackHandler(
    showWebView && !!linkUrl && blockedLinkUrl !== linkUrl,
    linkUrl,
    goBack,
    props.onExit &&
      (() => {
        isOAuthInProgress.current = false;
        props.onExit?.();
      })
  );
  const onNavigationStateChange = (navState: WebViewNavigation) => {
    trackBackNavigation(navState);
    handleNavState(navState);
  };

  // Link reads window.accessTokens as a JSON string. toInjectableJson makes
  // that string a safe JS literal, so no token value can end it early.
  const tokensJson = useMemo(
    () =>
      props.settings ? toInjectableJson(props.settings.accessTokens || {}) : null,
    [props.settings]
  );

  // The access tokens go only to the Link page (the host in the link token).
  // The check runs in the page, so any other page, also one that loaded in
  // the meantime, gets nothing. A page script cannot fake window.location or
  // change `+` and `===` on strings.
  // Android runs this script inside a function. Strict mode stops a page from
  // reading that function's source (which holds the tokens) through `caller`.
  const injectedScript = useMemo(() => {
    const linkOrigin = meshPageOrigin(linkUrl);
    const tokensScript =
      tokensJson && linkOrigin
        ? `if (window.location.protocol + '//' + window.location.hostname === ${JSON.stringify(linkOrigin)}) { window.accessTokens=${tokensJson}; }`
        : '';
    return `
    'use strict';
    window.meshSdkPlatform=${JSON.stringify(sdkSpecs.platform)};
    window.meshSdkVersion=${JSON.stringify(sdkSpecs.version)};
    ${tokensScript}
  `;
  }, [linkUrl, tokensJson]);

  // by default disableDomainWhiteList is false
  const { disableDomainWhiteList = false } = props;

  const [initialLoading, setInitialLoading] = useState(true);

  // Android checks a POST navigation against the allowed list only after the
  // page starts, so this closes Link (removes the WebView) when the page is
  // not allowed. A link token works once, so Link cannot reload.
  const onLoadStart = ({ nativeEvent }: WebViewNavigationEvent) => {
    if (
      isBlocked() ||
      disableDomainWhiteList ||
      isWhitelistedPageUrl(nativeEvent.url)
    ) {
      return;
    }
    if (__DEV__) {
      console.warn('Link was closed: this page is not allowed', nativeEvent.url);
    }
    webViewRef.current?.stopLoading();
    blockedLinkUrlRef.current = linkUrl;
    setBlockedLinkUrl(linkUrl);
    // The WebView is removed, so no onLoadEnd will hide the loading overlay.
    setInitialLoading(false);
    isOAuthInProgress.current = false;
    props.onExit?.(
      'Link was closed because it started to load a page that is not allowed'
    );
  };

  const SDKWrapperComponent = props.renderViewContainer
    ? SDKViewContainer
    : SDKContainer;

  if (darkTheme === undefined) {
    return null;
  }

  const bottomColor = getThemeColors(darkTheme, isMfs).bottom;

  const whiteListProps = disableDomainWhiteList
    ? {}
    : { originWhitelist: WHITELISTED_ORIGINS };

  return (
    <SDKWrapperComponent isDarkTheme={darkTheme} isMfs={isMfs}>
      {showNativeNavbar && (
        <NavBar
          goBack={goBack}
          showCloseAlert={showCloseAlert}
          isDarkTheme={darkTheme}
          isMfs={isMfs}
        />
      )}
      {initialLoading && <LoadingComponentWebview backgroundColor={bottomColor} />}
      {showWebView && linkUrl && blockedLinkUrl !== linkUrl && (
        <WebView
          bounces={false}
          style={{ backgroundColor: bottomColor }}
          // A new session gets a fresh WebView, so back never returns to the
          // previous session's pages.
          key={linkUrl}
          testID={'webview'}
          ref={webViewRef}
          source={{ uri: linkUrl }}
          cacheMode={'LOAD_DEFAULT'}
          onMessage={handleMessage}
          onLoadStart={onLoadStart}
          onLoadEnd={() => {
            setInitialLoading(false);
          }}
          startInLoadingState={true}
          javaScriptEnabled={true}
          injectedJavaScript={injectedScript}
          {...whiteListProps}
          onNavigationStateChange={onNavigationStateChange}
          // Android popup routing. PRG-3107 set this false so Binance app auth
          // reached a handler the SDK controls; at the time onOpenWindow did not
          // exist, so onShouldStartLoadWithRequest was the only one. It is back to
          // the library default because false has a side effect: an Android
          // `target="_blank"` click becomes a same-frame navigation, and
          // react-native-webview's own wrapper reaches that before our handler,
          // gating every non-whitelisted URL behind `Linking.canOpenURL` — which
          // is package-visibility filtered on Android 11+ and answers false for
          // any scheme the integrator's manifest does not name in `<queries>`.
          // Wallet deep links were dropped with only a console warning (ONC-447).
          // With multiple windows enabled those clicks arrive at onOpenWindow,
          // which opens both https handoffs and wallet schemes — so PRG-3107's
          // Binance behaviour holds, via the sibling handler.
          setSupportMultipleWindows={true}
          // iOS blocks a gestureless window.open (e.g. link-v2's Coinbase
          // deposit handoff fires it after an async fetch, outside the tap).
          // Without this, WebKit never calls the popup delegate, so
          // onOpenWindow below never fires and the deposit dead-ends.
          javaScriptCanOpenWindowsAutomatically={true}
          onShouldStartLoadWithRequest={(req) => {
            // A blocked page may still run script until the WebView is gone.
            if (isBlocked()) {
              return false;
            }
            if (isExternallyOpenedOrigin(req.url) || isAppLaunchScheme(req.url)) {
              openExternally(req.url);
              return false;
            }
            if (!req.url.startsWith('http')) {
              return false;
            }
            // react-native-webview matches originWhitelist as a prefix, so
            // https://evil.example?.google.com passes it. Check the host
            // exactly, and send a page that fails to the browser as the
            // library does.
            if (
              !disableDomainWhiteList &&
              req.isTopFrame !== false &&
              !isWhitelistedPageUrl(req.url)
            ) {
              openExternally(req.url);
              return false;
            }
            return true;
          }}
          onOpenWindow={({ nativeEvent }) => {
            // Every `target="_blank"` / window.open target lands here: link-v2's
            // OAuth and on-ramp handoffs (https) and its wallet deep links
            // (custom scheme). Both must leave the WebView; anything that could
            // execute or read local state is rejected by isAppLaunchScheme.
            const { targetUrl } = nativeEvent;
            if (isBlocked()) {
              return;
            }
            if (targetUrl?.startsWith('https://') || isAppLaunchScheme(targetUrl)) {
              openExternally(targetUrl);
            }
          }}
          domStorageEnabled={true}
          onError={({ nativeEvent }) => {
            props.onEvent?.({
              type: 'webViewLoadFailed',
              payload: {
                url: nativeEvent.url,
                errorCode: nativeEvent.code,
                errorDescription: nativeEvent.description,
              },
            });
            if (!isOAuthInProgress.current && !hasAutoReloaded.current) {
              hasAutoReloaded.current = true;
              webViewRef.current?.reload();
            }
          }}
          onHttpError={({ nativeEvent }) => {
            props.onEvent?.({
              type: 'webViewLoadFailed',
              payload: {
                url: nativeEvent.url,
                errorCode: nativeEvent.statusCode,
              },
            });
            if (
              nativeEvent.statusCode >= 500 &&
              !isOAuthInProgress.current &&
              !hasAutoReloaded.current
            ) {
              hasAutoReloaded.current = true;
              webViewRef.current?.reload();
            }
          }}
          onContentProcessDidTerminate={recoverFromRendererDeath}
          onRenderProcessGone={recoverFromRendererDeath}
        />
      )}
    </SDKWrapperComponent>
  );
};
