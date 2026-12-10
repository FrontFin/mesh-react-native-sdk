# Mesh Connect React Native SDK

React Native library for integrating with Mesh Connect.

[![Quality Gate Status](https://sonarcloud.io/api/project_badges/measure?project=FrontFin_mesh-react-native-sdk&metric=alert_status)](https://sonarcloud.io/project/overview?id=FrontFin_mesh-react-native-sdk)
[![Coverage](https://sonarcloud.io/api/project_badges/measure?project=FrontFin_mesh-react-native-sdk&metric=coverage)](https://sonarcloud.io/project/overview?id=FrontFin_mesh-react-native-sdk)
[![Maintainability Rating](https://sonarcloud.io/api/project_badges/measure?project=FrontFin_mesh-react-native-sdk&metric=sqale_rating)](https://sonarcloud.io/project/overview?id=FrontFin_mesh-react-native-sdk)
[![Reliability Rating](https://sonarcloud.io/api/project_badges/measure?project=FrontFin_mesh-react-native-sdk&metric=reliability_rating)](https://sonarcloud.io/project/overview?id=FrontFin_mesh-react-native-sdk)
[![Security Rating](https://sonarcloud.io/api/project_badges/measure?project=FrontFin_mesh-react-native-sdk&metric=security_rating)](https://sonarcloud.io/project/overview?id=FrontFin_mesh-react-native-sdk)

## Installation

With `npm`:

```
npm install --save @meshconnect/react-native-link-sdk
```

With `yarn`:

```
yarn add @meshconnect/react-native-link-sdk
```

💡 This package requires `react-native-webview` to be installed in your project.

With `npm`:

```
npm install --save react-native-webview
```

With `yarn`:

```
yarn add react-native-webview
```

### Get Link token

Link token should be obtained from the POST /api/v1/linktoken endpoint.
API reference for this request is available [here](https://docs.meshconnect.com/reference/post_api-v1-linktoken). The request must be performed from the server side because it requires the client's secret.
You will get the response in the following format:

```json
{
  "content": {
    "linkToken": "{linkToken}"
  },
  "status": "ok",
  "message": ""
}
```

## Launch Link

```tsx
import React from 'react';
import {
  LinkConnect,
  LinkPayload,
  LinkSettings,
  LinkEventType,
  IntegrationAccessToken,
  TransferFinishedPayload,
  TransferFinishedSuccessPayload,
  TransferFinishedErrorPayload,
} from '@meshconnect/react-native-link-sdk';

const accessTokens: IntegrationAccessToken = [
  /* Your access tokens */
];

const linkSettings: LinkSettings = {
  accessTokens,
  language: 'en',
  displayFiatCurrency: 'USD',
  theme: 'system',
};

export const App = () => {
  return (
    <LinkConnect
      linkToken={'YOUR_LINKTOKEN'}
      settings={linkSettings}
      onIntegrationConnected={(payload: LinkPayload) => {
        // use broker account data
      }}
      onTransferFinished={(payload: TransferFinishedPayload) => {
        if (payload.status === 'success') {
          const successPayload = payload as TransferFinishedSuccessPayload;
          // use transfer finished data
        } else {
          const errorPayload = payload as TransferFinishedErrorPayload;
          // handle transfer error
        }
      }}
      onEvent={(event: LinkEventType) => {
        console.log(event);
      }}
      onExit={(err) => {
        // Link sends the exit payload; read the reason with
        // typeof err === 'object' ? err?.errorMessage : err
      }}
    />
  );
};

export default App;
```

ℹ️ See full source code examples on [App.tsx](https://github.com/FrontFin/mesh-react-native-sdk/blob/main/examples/react-native-example/App.tsx).

#### `LinkConnect` component arguments

| key                      | type                                         | Required/Optional | description                                        |
| ------------------------ | -------------------------------------------- | ----------------- | -------------------------------------------------- |
| `linkToken`              | `string`                                     | required          | Link token                                         |
| `settings`               | `LinkSettings`                               | optional          | Settings object                                    |
| `disableDomainWhiteList` | `boolean`                                    | optional          | Disable origin whitelisting[1]                     |
| `onIntegrationConnected` | `(payload: LinkPayload) => void`             | optional          | Callback called when users connects their accounts |
| `onTransferFinished`     | `(payload: TransferFinishedPayload) => void` | optional          | Callback called when a crypto transfer is executed |
| `onExit`                 | `(err?: string \| LinkExitPayload) => void`  | optional          | Called when Link closes[2]                         |
| `onEvent`                | `(event: LinkEventType) => void`             | optional          | Callback called when an event is triggered         |

[2] Link sends the whole exit payload, so read the reason with `typeof err === 'object' ? err?.errorMessage : err`. A plain string means the SDK itself could not start Link. See [Used link tokens](#used-link-tokens).

The `LinkSettings` option allows to configure the Link behaviour:

- `language` - Link UI language as a BCP-47 tag (e.g. 'en', 'en-US'). Accepts 'system' to follow the device language.
- `displayFiatCurrency` - a preferred display fiat currency
- `theme` - Link UI colour theme. Accepts: 'light', 'dark', 'system'.
- `accessTokens` - an array of `IntegrationAccessToken` objects that is used as an origin for crypto transfer flow.
- `disableDomainWhiteList` - a boolean flag that allows to disable origin whitelisting. By default, the origin is whitelisted, with the following domains set:
  - `*.meshconnect.com`
  - `*.getfront.com`
  - `*.walletconnect.com`
  - `*.walletconnect.org`
  - `*.walletlink.org`
  - `*.coinbase.com`
  - `*.okx.com`
  - `*.gemini.com`
  - `*.coinbase.com`
  - `*.hcaptcha.com`
  - `*.robinhood.com`
  - `*.google.com`
  - `https://meshconnect.com`
  - `https://getfront.com`
  - `https://walletconnect.com`
  - `https://walletconnect.org`
  - `https://walletlink.org`
  - `https://coinbase.com`
  - `https://okx.com`
  - `https://gemini.com`
  - `https://coinbase.com`
  - `https://hcaptcha.com`
  - `https://robinhood.com`
  - `https://google.com`
  - `https://front-web-platform-dev.azurewebsites.net`
  - `https://front-b2b-api-test.azurewebsites.net`
  - `https://web.getfront.com`
  - `https://web.meshconnect.com`
  - `https://applink.robinhood.com`
  - `https://m.stripe.network`
  - `https://js.stripe.com`
  - `https://app.usercentrics.eu`
  - `robinhood://`

  `disableDomainWhiteList` does not change which link tokens are accepted: a link token must always decode to an `https` URL on `meshconnect.com` or `meshpay.com` (or a subdomain), using only standard URL characters and no `@`. The same applies after the SDK adds `theme`, `language` and `displayFiatCurrency`. Any other link token calls `onExit` with `Invalid link token provided`.

  With the whitelist on, the SDK also checks each main page after it starts to load (Android does not check a form POST before it loads). If the page is not on the list, the SDK closes Link: it calls `onExit` with `Link was closed because it started to load a page that is not allowed`. A link token works once, so create a new one to open Link again.

  Whatever `disableDomainWhiteList` is set to, only the Link page (the host in the link token) gets `accessTokens`, and only messages from pages on `meshconnect.com` or `meshpay.com` (https) reach `onIntegrationConnected`, `onTransferFinished`, `onEvent` and `onExit`.

  With `react-native-webview` older than 13.13.1, or on Android with a System WebView older than 86, the message check sees only the main page URL, so it cannot filter messages from frames inside a Mesh page.

#### Withdrawal events

When a user confirms a withdrawal, `onEvent` receives a `withdrawalRequested` event, then Link calls `onExit`.
Link does not hide itself: unmount `LinkConnect` in `onExit`, then continue the withdrawal with the `transferId` from the event, for example with your own 2FA prompt.
Treat the event, not `onExit`, as confirmation of the withdrawal.
The payload carries no address or amount: read the transfer details from the webhook or the transfer API.

```tsx
onEvent={(event: LinkEventType) => {
  if (event.type === 'withdrawalRequested') {
    const { transferId, status } = event.payload; // 'pending' or 'success'; treat any other value as pending
  }
}}
```

#### Used link tokens

A link token works once. Loading Link a second time with the same token gives the user "Session expired", so `LinkConnect` never rebuilds its web view on its own: it reloads only when you pass a different `linkToken`. `settings` are read when that token mounts, so change them before you mount, not during a session.

The OS can still rebuild your screen while the user is in another app, for example a wallet, and hand `LinkConnect` the token it started with. Link detects that and ends the session with `session_restart_required` instead of showing "Session expired":

```tsx
import { SESSION_RESTART_REQUIRED } from '@meshconnect/react-native-link-sdk';

onExit={(err) => {
  const reason = typeof err === 'object' ? err?.errorMessage : err;
  closeTheScreen();
  if (reason === SESSION_RESTART_REQUIRED) {
    // The link token was spent. Create a new one and open Link again.
  }
}}
```

Create a new link token for every open, and never reopen with one that has already been used. The earlier session may have finished (for example a transfer the user signed in the wallet), so check the events you received and your backend before you retry.

## V1 -> V2 migration guide

In Mesh Connect React Native SDK v2, `url` prop is removed from `LinkConnect` component. You should use `linkToken` prop instead of `url` prop.
`orError` and `onClose` props are combined with the `onExit` callback, which receives Link's exit payload (or, for a setup failure inside the SDK, a plain message string).

Following are the renamed props:

- `onBrokerConnected` -> `onIntegrationConnected`
- `FrontPayload` -> `LinkPayload`

The component `FrontFinance` is renamed to `LinkConnect`.

#### Typescript support

Typescript definitions for `@meshconnect/react-native-link-sdk` are built into the npm package.

## Adding URL Schemes to Info.plist

To enable our SDK to interact with specific apps, please add the following URL schemes to your Info.plist file:

1. Open your Info.plist file: This file is located in the ios directory of your React Native project.
2. Add the following XML snippet within the `<dict>` tags (example for adding trust, robinhood, and metamask):
   ```
   <key>LSApplicationQueriesSchemes</key>
    <array>
        <string>trust</string>
        <string>robinhood</string>
        <string>metamask</string>
    </array>
   ```
   This configuration allows our SDK to query and interact with the specified apps, ensuring seamless integration and functionality.

## Returning to your app with deep links

Some integrations complete in the device's external browser, then redirect to a **return URL** that must bring your app back to the foreground so the flow can resume. Configure the return URL for both platforms, and keep `LinkConnect` mounted while the user is away — don't navigate away from it when your app handles the incoming URL.

### iOS

Register a custom URL scheme (`CFBundleURLTypes` in `Info.plist`) or, preferably, a Universal Link (Associated Domains) so the redirect opens your app. Returning focus is enough: iOS foregrounds the existing scene and the mounted `LinkConnect` resumes automatically. See the [iOS SDK guide](https://github.com/FrontFin/mesh-ios-sdk#returning-to-your-app-with-deep-links) for setup details.

### Android

Register a custom URL scheme or an App Link as an `intent-filter` on your `MainActivity`, and keep its `android:launchMode="singleTask"` (the React Native template default). The redirect then brings your app's existing task to the front instead of starting a new Activity, so the in-progress Link flow isn't lost. If your `MainActivity` uses a different launch mode, route the link through a lightweight trampoline Activity instead — see the [Android SDK guide](https://github.com/FrontFin/mesh-android-sdk#returning-to-your-app-with-deep-links) for setup details and a sample trampoline Activity.
