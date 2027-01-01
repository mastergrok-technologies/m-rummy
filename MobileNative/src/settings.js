import { useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
/** Small choices kept on this phone. Nothing here is needed to play, so a failed save is only forgotten. */
let values = { sound: true, vibration: true, alerts: true, botLevel: 'medium', mode: 'points', target: 0, game: 'rummy', botCount: 1, tambolaAuto: false, tambolaAloud: false };
const KEY = 'm-rummy-settings', listeners = new Set();
const tell = next => { values = next; listeners.forEach(listener => listener()); };
AsyncStorage.getItem(KEY).then(saved => { if (saved) tell({ ...values, ...JSON.parse(saved) }); }).catch(() => { /* Start with the defaults. */ });
export const settings = () => values;
export const saveSettings = change => { tell({ ...values, ...change }); AsyncStorage.setItem(KEY, JSON.stringify(values)).catch(() => { /* Kept until the app closes. */ }); };
export const useSettings = () => useSyncExternalStore(listener => { listeners.add(listener); return () => listeners.delete(listener); }, settings);
