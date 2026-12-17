/**
 * Link's own funnel events that the SDK drops, matching the Android SDK's
 * `FilterLinkMessage` (PRG-3125).
 *
 * Link sends `integrationConnected` and `transferCompleted` next to the legacy
 * `brokerageAccountAccessToken` / `delayedAuthentication` and `transferFinished`
 * messages. Hosts already get those legacy messages on `onEvent` under these
 * names (see `mappedLinkEvents`), and may read fields only the legacy payloads
 * carry (`accessToken`, `txId`, ...). Forwarding Link's copy as well would
 * deliver each event twice.
 */
const DUPLICATE_LINK_EVENT_TYPES: readonly string[] = [
  'integrationConnected',
  'transferCompleted',
];

export const isDuplicateLinkEventType = (type: string): boolean =>
  DUPLICATE_LINK_EVENT_TYPES.includes(type);
