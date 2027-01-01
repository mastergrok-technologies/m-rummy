import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Avatar, avatarChoices, Button, number, Text } from '../ui.js';
import { Preferences } from '../Preferences.js';
import { Rules } from '../table/Rules.js';
import { color } from '../theme.js';
import { Icon } from '../icons.js';
import { ChangePassword, ChangeUsername, DeleteAccount, Feedback } from '../you/Forms.js';
import { Leaderboard } from '../you/Leaderboard.js';
import { PastRounds } from '../you/PastRounds.js';
import { PointsHistory } from '../you/PointsHistory.js';
import { Stats } from '../you/Stats.js';
import { Page } from './Page.js';

const pages = {
  leaderboard: ['Leaderboard', Leaderboard], stats: ['Stats and badges', Stats], points: ['Points history', PointsHistory], rounds: ['Past rounds', PastRounds],
  username: ['Change username', ChangeUsername], password: ['Change password', ChangePassword], feedback: ['Send feedback', Feedback], rules: ['How to play', Rules],
};
/** Opened from the bottom of the tab, away from the everyday pages. */
const sheets = { ...pages, remove: ['Delete account', DeleteAccount] };

export function You({ game }) {
  const { account, busy } = game, [open, setOpen] = useState(null), Open = sheets[open]?.[1], close = () => setOpen(null);
  return <View style={{ flex: 1 }}><Page>
    <View style={{ alignItems: 'center', gap: 6 }}><Avatar person={account} size={92} /><Text display numberOfLines={1} style={{ fontSize: 30, lineHeight: 40 }}>{account?.name}</Text><Text soft>@{account?.username}</Text><Text strong style={{ fontSize: 18 }}>{number(account?.points)} play points</Text></View>
    <View style={{ gap: 10 }}><Text strong style={styles.heading}>Your picture</Text><View accessibilityRole="radiogroup" style={{ flexDirection: 'row', justifyContent: 'space-between' }}>{avatarChoices.map(avatar => <Pressable key={avatar} accessibilityRole="radio" accessibilityLabel={`Picture ${avatar}`} accessibilityState={{ checked: account?.avatar === avatar }} disabled={busy} onPress={() => game.setAvatar(avatar)} style={[styles.pick, account?.avatar === avatar && { borderColor: color.marigold }]}><Avatar person={{ avatar }} size={52} /></Pressable>)}</View></View>
    <View>{Object.entries(pages).map(([key, [title]]) => <Pressable key={key} testID={`you-${key}`} accessibilityRole="button" onPress={() => setOpen(key)} style={({ pressed }) => [styles.link, pressed && { opacity: 0.7 }]}><Text strong style={{ flex: 1, fontSize: 16 }}>{title}</Text><Icon name="next" size={20} tint={color.muted} /></Pressable>)}</View>
    <View style={{ gap: 6 }}><Text strong style={styles.heading}>At the table</Text><Preferences /></View>
    <View style={{ gap: 10 }}><Button kind="plain" title="Sign out" disabled={busy} onPress={game.signOut} /><Button kind="plain" title="Delete account" disabled={busy} onPress={() => setOpen('remove')} /></View>
  </Page>{Open && <Open game={game} onClose={close} />}</View>;
}
const styles = StyleSheet.create({ link: { flexDirection: 'row', alignItems: 'center', minHeight: 54, borderBottomWidth: 1, borderColor: color.line }, heading: { fontSize: 18 }, pick: { padding: 3, borderRadius: 32, borderWidth: 2.5, borderColor: 'transparent' } });
