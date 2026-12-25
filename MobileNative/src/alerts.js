import { useEffect, useRef } from 'react';
import { AppState, Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { saveSettings, useSettings } from './settings.js';
import { color } from './theme.js';

// While the app is open the table itself shows what happened, so an alert would only repeat it.
Notifications.setNotificationHandler({ handleNotification: async () => ({ shouldShowBanner: false, shouldShowList: false, shouldPlaySound: false, shouldSetBadge: false }) });

/** This phone's address for alerts. Null when the app was built without google-services.json, or on iPhone for now. */
let phone = null;
const address = async () => phone ??= Platform.OS === 'android' ? (await Notifications.getDevicePushTokenAsync().catch(() => null))?.data ?? null : null;
export const phoneAddress = () => phone;

async function allowed() {
  await Notifications.setNotificationChannelAsync('game', { name: 'Your turn and invites', importance: Notifications.AndroidImportance.HIGH, lightColor: color.marigold });
  const now = await Notifications.getPermissionsAsync();
  return now.granted || (now.canAskAgain && (await Notifications.requestPermissionsAsync()).granted);
}
const tableOf = response => response?.notification.request.content.data?.code || response?.notification.request.trigger?.remoteMessage?.data?.code;

/** Keeps the server in step with the Alerts switch, and opens the table when an alert is tapped. */
export function useAlerts(game) {
  const { alerts } = useSettings(), ready = game.phase === 'ready', tapped = Notifications.useLastNotificationResponse(), opened = useRef(null), latest = useRef(game); latest.current = game;
  useEffect(() => {
    if (!ready) return;
    let current = true;
    (async () => {
      const token = await address(); if (!token || !current) return;
      if (!alerts) return latest.current.setAlerts(token, false);
      if (await allowed()) { if (current) await latest.current.setAlerts(token, true); }
      else if (current) { saveSettings({ alerts: false }); latest.current.say('Alerts are off. To get them, allow notifications for M Rummy in your phone’s settings.'); }
    })().catch(() => { /* Tried again the next time the app opens. */ });
    return () => { current = false; };
  }, [ready, alerts]);
  useEffect(() => {
    const id = tapped?.notification.request.identifier, code = tableOf(tapped);
    if (!ready || !id || opened.current === id) return;
    opened.current = id; if (code) latest.current.enter(code);
  }, [ready, tapped]);
  useEffect(() => {
    const clear = state => { if (state === 'active') Notifications.dismissAllNotificationsAsync().catch(() => { /* They can be swiped away. */ }); };
    clear(AppState.currentState); const watch = AppState.addEventListener('change', clear); return () => watch.remove();
  }, []);
}
