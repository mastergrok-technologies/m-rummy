import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Friends } from '../social/Friends.js';
import { socialCount } from '../social/counts.js';
import { Badge, Text } from '../ui.js';
import { Icon } from '../icons.js';
import { color } from '../theme.js';
import { Play } from './Play.js';
import { Tables } from './Tables.js';
import { You } from './You.js';
import { CreateTable, JoinTable } from './TableForms.js';

const screens = { play: Play, tables: Tables, friends: Friends, you: You };
/** Everything away from a table: four places and the two ways to a private table. */
export function Home({ game, tab, onTab }) {
  const insets = useSafeAreaInsets(), [form, setForm] = useState(null), Screen = screens[tab], turns = game.tables.filter(table => table.yourTurn).length;
  const tabs = [['play', 'Play', 0], ['tables', 'Tables', turns], ['friends', 'Friends', socialCount(game.account?.social)], ['you', 'You', 0]];
  return <View style={{ flex: 1 }}>
    <Screen key={tab} game={game} onTab={onTab} onCreate={() => setForm('create')} onJoin={() => setForm('join')} />
    <View accessibilityRole="tablist" style={[styles.tabs, { paddingBottom: insets.bottom + 4, paddingLeft: insets.left, paddingRight: insets.right }]}>{tabs.map(([key, title, count]) => {
      const on = key === tab, tint = on ? color.marigold : color.muted;
      return <Pressable key={key} testID={`tab-${key}`} accessibilityRole="tab" accessibilityLabel={count ? `${title}, ${count} waiting` : title} accessibilityState={{ selected: on }} onPress={() => onTab(key)} style={styles.tab}>
        <View><Icon name={key} size={25} tint={tint} /><Badge count={count} style={{ position: 'absolute', top: -6, right: -12 }} /></View><Text strong={on} maxFontSizeMultiplier={1.1} style={{ fontSize: 12, color: tint }}>{title}</Text></Pressable>;
    })}</View>
    {form === 'create' && <CreateTable game={game} onClose={() => setForm(null)} />}
    {form === 'join' && <JoinTable game={game} onClose={() => setForm(null)} />}
  </View>;
}
const styles = StyleSheet.create({
  tabs: { flexDirection: 'row', backgroundColor: color.surface, borderTopWidth: 1, borderColor: color.line, paddingTop: 6 }, tab: { flex: 1, minHeight: 52, alignItems: 'center', justifyContent: 'center', gap: 3 },
});
