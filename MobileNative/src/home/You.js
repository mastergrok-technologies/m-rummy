import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Avatar, avatarChoices, Button, number, Text } from '../ui.js';
import { Preferences } from '../Preferences.js';
import { Rules } from '../table/Rules.js';
import { color } from '../theme.js';
import { Page } from './Page.js';

export function You({ game }) {
  const { account, busy } = game, [rules, setRules] = useState(false);
  return <View style={{ flex: 1 }}><Page>
    <View style={{ alignItems: 'center', gap: 6 }}><Avatar person={account} size={92} /><Text display numberOfLines={1} style={{ fontSize: 30, lineHeight: 40 }}>{account?.name}</Text><Text soft>@{account?.username}</Text><Text strong style={{ fontSize: 18 }}>{number(account?.points)} play points</Text></View>
    <View style={{ gap: 10 }}><Text strong style={styles.heading}>Your picture</Text><View accessibilityRole="radiogroup" style={{ flexDirection: 'row', justifyContent: 'space-between' }}>{avatarChoices.map(avatar => <Pressable key={avatar} accessibilityRole="radio" accessibilityLabel={`Picture ${avatar}`} accessibilityState={{ checked: account?.avatar === avatar }} disabled={busy} onPress={() => game.setAvatar(avatar)} style={[styles.pick, account?.avatar === avatar && { borderColor: color.marigold }]}><Avatar person={{ avatar }} size={52} /></Pressable>)}</View></View>
    <View style={{ gap: 6 }}><Text strong style={styles.heading}>At the table</Text><Preferences /></View>
    <View style={{ gap: 10 }}><Button kind="secondary" title="How to play" onPress={() => setRules(true)} /><Button kind="plain" title="Sign out" disabled={busy} onPress={game.signOut} /></View>
    <Text soft style={{ textAlign: 'center' }}>Points history, badges and the leaderboard are on the website for now.</Text>
  </Page>{rules && <Rules onClose={() => setRules(false)} />}</View>;
}
const styles = StyleSheet.create({ heading: { fontSize: 18 }, pick: { padding: 3, borderRadius: 32, borderWidth: 2.5, borderColor: 'transparent' } });
