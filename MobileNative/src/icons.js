import Svg, { Circle, Ellipse, Path, Rect } from 'react-native-svg';
import { color } from './theme.js';
// The website's own line icons (public/ui/menu.js and public/app/table.js).
const shapes = {
  play: <><Rect x="3" y="5" width="11" height="15" rx="1.5" /><Path d="M17 7l3 .8-3.4 12.6-5-1.3" /><Path d="M8.5 9.5l2 3-2 3-2-3z" /></>,
  tables: <><Ellipse cx="12" cy="10" rx="9" ry="5" /><Path d="M3 10v3c0 2.8 4 5 9 5s9-2.2 9-5v-3" /></>,
  friends: <><Circle cx="9" cy="8" r="3.5" /><Path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6" /><Circle cx="17" cy="9" r="2.8" /><Path d="M16 14.2c3.2-.4 5.5 1.7 5.5 4.8" /></>,
  you: <><Circle cx="12" cy="8" r="4" /><Path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" /></>,
  chat: <><Path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" /><Path d="M8.5 12h.01M12 12h.01M15.5 12h.01" strokeWidth="3" /></>,
  menu: <Path d="M4 7h16M4 12h16M4 17h16" />,
  back: <Path d="M19 12H5M11 6l-6 6 6 6" />,
  close: <Path d="M6 6l12 12M18 6L6 18" />,
  send: <Path d="M12 20V5M6 11l6-6 6 6" />,
  mic: <><Rect x="9" y="3" width="6" height="11" rx="3" /><Path d="M5 11a7 7 0 0 0 14 0M12 18v3M9 21h6" /></>,
  micOff: <><Rect x="9" y="3" width="6" height="11" rx="3" /><Path d="M5 11a7 7 0 0 0 14 0M12 18v3M9 21h6" /><Path d="M4 4l16 16" /></>,
  badge: <Path d="M12 2.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 15.9l-5.2 2.7 1-5.8L3.5 8.7l5.9-.9z" />,
  next: <Path d="M9 6l6 6-6 6" />,
  check: <Path d="M5 12.5l4.5 4.5L19 7.5" />,
  invite: <><Circle cx="9" cy="8" r="4" /><Path d="M2 21a7 7 0 0 1 14 0M19 8v6M16 11h6" /></>,
};
export function Icon({ name, size = 22, tint = color.text }) {
  return <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={tint} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" accessible={false}>{shapes[name]}</Svg>;
}
