# Changelog

All notable changes to the Mesh Connect React Native SDK are documented here.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.0.0/).

## 2.6.2

### Security

- Android did not check a page loaded by a form POST against the domain whitelist. The SDK now checks each main page after it starts to load. A page that is not allowed is stopped, and Link closes with `onExit` and `Link was closed because it started to load a page that is not allowed`.
- The whitelist now matches the exact host. Before, a URL like `https://evil.example?.google.com` passed as a prefix of an allowed origin. A main page that does not match opens in the browser.
- `accessTokens` now go only to Mesh pages (`https` on `meshconnect.com` or `meshpay.com`). Before, every page in the WebView got them.
- Messages from the page (`onExit`, `onIntegrationConnected`, `onTransferFinished` and events) are now accepted only from Mesh pages, also with `disableDomainWhiteList`.

### Changed

- On iOS, `accessTokens` now arrive when the page finishes loading, not before. Link waits for them, so returning users still skip the login.

## 2.6.1

### Security

- Link tokens now load only from `https` on `meshconnect.com`, `meshpay.com` or their subdomains, also with `disableDomainWhiteList`. Any other token calls `onExit` with `Invalid link token provided`. Old `getfront.com` tokens stop working.
- `accessTokens` are now escaped before they go into Link. An apostrophe in an account name (like `John's IRA`) can no longer break the script.

## 2.6.0

### Fixed

- `LinkConnect` no longer reloads Link when `onExit` changes identity. A handler written inline (`onExit={() => ...}`) is a new function on every render of your screen, and each one tore the web view down and loaded Link again with the same link token. A link token works once, so the second load showed "Session expired".
- `settings` (`theme`, `language`, `displayFiatCurrency`) are now read when the link token mounts and are not re-read afterwards. Changing them mid-session used to rebuild the web view and replay the spent token, which showed the same "Session expired". Pass the settings you want before you mount `LinkConnect`, and pass a new link token to start a session with different ones.

### Changed

- `onExit` is now typed `(err?: string | LinkExitPayload) => void`. Link already sent the whole exit payload at runtime while the type said `string`, so a host could not read the reason without a cast. Read it with `typeof err === 'object' ? err?.errorMessage : err`. New exports: `LinkExitPayload`, `LinkExitHandler` and `SESSION_RESTART_REQUIRED`.
- `SESSION_RESTART_REQUIRED` is the `errorMessage` Link sends when it refuses a link token this device already used, which happens when the OS rebuilds your screen while the user is in another app. Create a new link token and open Link again.

If your handler annotates its parameter (`onExit={(err: string) => ...}`), TypeScript will now reject it. Drop the annotation or widen it to `string | LinkExitPayload`.

## 2.5.8

### Fixed

- The area around Link now matches Link's theme. No more light strips around a dark page.
- The `theme` setting now applies on the latest Link, and `'system'` follows the device.

## 2.5.7

### Added

- Added `*.meshpay.com` to the whitelisted domains.

## 2.5.6

### Added

- Offline backup fallback: token and network lists now match the main Link flow, with "Popular" and "Others" sections, search, and the selected token shown on the network screen. Network names are clearer (for example "BNB Smart Chain" instead of "BSC").

### Changed

- Offline backup fallback now shows every destination in your config, even ones its bundled catalog doesn't list yet. Only a destination on a network added after this SDK version is hidden, because it can't be named offline.
- Network ids are never shown to users in the backup flow.

### Fixed

- Offline backup fallback now follows `settings.theme` (`dark` / `light`) instead of the app's own appearance.
- Backup flow no longer shows two overlapping close (✕) buttons: the SDK's own close shows only until the widget has loaded.
- Backup flow can be closed while it is still loading: the loading screens now show a close (✕).
- Backup flow now falls back to the offline version (or exits cleanly) if the widget fails to reload after you change `widgetOrigin`, `theme` or `language` mid-session, instead of staying on a broken screen.
- Backup flow now accepts Hedera account ids (`0.0.12345`), NEAR named accounts (`alice.near`) and EOS/WAX dotted names; it previously refused to show a QR code for them.
- Backup flow: the Android back button and gesture now step back through the deposit screens (QR → network → token) instead of closing the flow.

## 2.5.5

### Fixed

- Android back button and gesture now go back inside Link and the backup flow, or close it on the first screen.

## 2.5.4

### Fixed

- In dark mode, the status bar now shows light icons over the SDK's dark header instead of keeping the host app's style.

## 2.5.3

### Added

- New `withdrawalRequested` event in `onEvent`, sent when the user confirms a withdrawal in Link, with its `transferId` and `status` (`pending` or `success`).

## 2.5.2

### Changed

- Updated dependencies to patch known security vulnerabilities.

### Removed

- The `query-string` dependency, which pulled in a vulnerable `decode-uri-component`. Malformed `%` sequences in the link URL are now kept as-is instead of partially decoded.

## 2.5.1

### Fixed

- Offline backup fallback now matches the live widget: no network calls, hides destinations not in its bundled catalog, allows pinch-zoom, and falls back to token select when needed.
- Refreshed the bundled catalog to all currently supported pairs (270 → 714), so recently added destinations show up in the fallback.

## 2.5.0

### Added

- New backup deposit flow for when Mesh's main service is down. No link token needed.
- If the backup flow can't load either, the SDK falls back to an offline version built into the app, so a deposit can still go through.
- Support for generating deposit addresses on demand, for backup destinations that don't have one set up ahead of time.

### Changed

- The backup flow now points to the live production widget instead of a test placeholder.

## 2.4.8

### Fixed

- Android: the Link WebView now recovers instead of going blank when its render process is killed while the app is backgrounded during an external OAuth or deposit hand-off (e.g. Coinbase). It reloads automatically on return to the foreground.

## 2.4.7

### Fixed

- Wallet deep links now open on Android again. `setSupportMultipleWindows={false}` (added in 2.4.3) turned a `target="_blank"` click into a same-frame navigation, which react-native-webview gates behind `Linking.canOpenURL` — package-visibility filtered on Android 11+, so a wallet's custom scheme was dropped with only a console warning unless the integrator declared it in their manifest `<queries>`. Popups are routed to `onOpenWindow` again, where the SDK launches them itself.

### Changed

- `onOpenWindow` now opens app schemes (e.g. `dfw://`, `metamask://`) in addition to `https`. Schemes that can execute or reach local state — `javascript:`, `data:`, `file:`, `content:`, `intent:`, `android-app:`, `about:`, `blob:` — are still ignored, as is plain `http:`.
- A custom scheme reaching `onShouldStartLoadWithRequest` is now launched instead of silently blocked, so a scheme listed in `WHITELISTED_ORIGINS` (e.g. `robinhood://`) is no longer a dead end.

## 2.4.6

### Added

- `settings.language` now accepts `'system'` to follow the device's language.

## 2.4.5

### Added

- `AccountToken` now includes `tokenId`.

## 2.4.4

### Fixed

- OAuth and onramp handoffs (e.g. the Coinbase deposit flow) now open in the external browser on iOS instead of hanging on the loading screen.

## 2.4.3

### Fixed

- Binance app auth now opens in the external browser instead of hanging in the WebView.

### Changed

- Hardened external-origin matching against lookalike-host and path spoofing.

## 2.4.2

### Removed

- Removed the hardcoded Revolut origins (`https://ramp.revolut.codes`, `https://sso.revolut.codes`, `https://ramp.revolut.com`) from `WHITELISTED_ORIGINS`.

## 2.4.1

### Added

- Added typed interfaces for all event types in `LinkEventType` — `ConnectionDeclined`, `ConnectionUnavailable`, `TransferDeclined`, `TransferConfigureError`, `TransferAssetSelected`, `TransferNetworkSelected`, `DefiWalletError`, and simple events (`IntegrationMfaRequired`, `IntegrationMfaEntered`, `IntegrationOAuthStarted`, `IntegrationAccountSelectionRequired`, `TransferAmountEntered`, `TransferMfaRequired`, `TransferMfaEntered`, `TransferKycRequired`, `HomePageLoaded`).
- Added missing optional fields to existing event payloads: `requestId` on error events, `nativeLink` and `userSearched` on `IntegrationSelected`, `userId` and `clientTransactionId` on `TransferExecuted`, `verifiedAddresses` on `WalletMessageSigned`.
- Added `platform=reactNative` to the WebView URL so Link v2 correctly identifies the hosting SDK.

### Changed

- `TransferStarted` now includes a typed `payload` with `integrationName` and optional `integrationType`.

## 2.4.0

### Added

- Added `WebViewLoadFailed` event type to `LinkEventType` — emitted via `onEvent` when the WebView encounters a network error or HTTP 5xx response, giving SDK consumers visibility into load failures.

### Fixed

- Re-enabled WebView caching (`LOAD_DEFAULT`) so cached JS chunks serve as fallback when a network request drops, preventing lazy-load failures on the post-OAuth screen on flaky networks.
- Added silent one-time auto-reload on WebView network errors and HTTP 5xx responses, recovering most transient failures without user interaction.
- Added `onContentProcessDidTerminate` (iOS) and `onRenderProcessGone` (Android) handlers to auto-reload a blank WebView after process termination, gated to avoid interrupting an active OAuth flow.

## 2.3.2

### Changed

- Bumped transitive dependencies to resolve audit vulnerabilities; updated CI workflow configuration.

## 2.3.1

### Changed

- Updated dependencies and patched transitive vulnerability advisories.

## 2.3.0

### Added

- Added `theme` option (`'light'` | `'dark'` | `'system'`) to `LinkSettings` for controlling the Link UI colour scheme.
