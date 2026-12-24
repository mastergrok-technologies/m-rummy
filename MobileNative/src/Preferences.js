import { Switch } from './ui.js';
import { saveSettings, useSettings } from './settings.js';
export function Preferences() {
  const { sound, vibration } = useSettings();
  return <><Switch title="Sound" detail="Your turn, cards, messages and wins" value={sound} onChange={value => saveSettings({ sound: value })} />
    <Switch title="Vibration" detail="When you move cards, on your turn and at 10 seconds left" value={vibration} onChange={value => saveSettings({ vibration: value })} /></>;
}
