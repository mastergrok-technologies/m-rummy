import { Switch } from './ui.js';
import { saveSettings, useSettings } from './settings.js';
export function Preferences() {
  const { sound, vibration, alerts } = useSettings();
  return <><Switch title="Alerts" detail="Your turn and invites, while the app is closed" value={alerts} onChange={value => saveSettings({ alerts: value })} />
    <Switch title="Sound" detail="Your turn, cards, messages and wins" value={sound} onChange={value => saveSettings({ sound: value })} />
    <Switch title="Vibration" detail="When you move cards, on your turn and at 10 seconds left" value={vibration} onChange={value => saveSettings({ vibration: value })} /></>;
}
