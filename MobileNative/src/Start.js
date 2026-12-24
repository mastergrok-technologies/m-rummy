import { useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Text } from './ui.js';
import { color, font } from './theme.js';

/** The trial's way to a table. The full home screen stays on the website for now. */
export function Start({ game }) {
  const insets = useSafeAreaInsets(), [level, setLevel] = useState('medium'), [code, setCode] = useState(''), [password, setPassword] = useState('');
  return <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.page, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24, paddingLeft: insets.left + 24, paddingRight: insets.right + 24 }]}><View style={styles.column}>
    <View style={styles.head}><Text display numberOfLines={1} style={styles.title}>{game.account?.name}</Text><Text style={{ color: color.muted }}>{(game.account?.points ?? 0).toLocaleString()} points</Text></View>
    {game.tables.map(table => <Pressable key={table.code} accessibilityRole="button" onPress={() => game.enter(table.code)} style={({ pressed }) => [styles.table, table.yourTurn && { borderColor: color.marigold }, pressed && { opacity: 0.8 }]}>
      <View style={{ flex: 1 }}><Text strong>Table {table.code}</Text><Text style={{ color: color.muted, fontSize: 13 }}>{table.playerCount} {table.playerCount === 1 ? 'player' : 'players'}{table.round ? `, round ${table.round}` : ', waiting to start'}</Text></View>
      <Text strong style={{ color: color.marigold }}>{table.yourTurn ? 'Your turn' : 'Open'}</Text></Pressable>)}
    <View style={styles.block}><Text strong style={styles.heading}>Practise against a bot</Text>
      <View accessibilityRole="radiogroup" style={styles.levels}>{['easy', 'medium', 'hard'].map(name => <Pressable key={name} accessibilityRole="radio" accessibilityState={{ checked: level === name }} onPress={() => setLevel(name)} style={[styles.level, level === name && styles.chosen]}><Text strong={level === name} style={level === name && { color: color.night }}>{name[0].toUpperCase() + name.slice(1)}</Text></Pressable>)}</View>
      <Button title="Deal the cards" busy={game.busy} onPress={() => game.practice(level)} /></View>
    <View style={styles.block}><Text strong style={styles.heading}>Play with friends</Text>
      <TextInput testID="code" accessibilityLabel="Table code" placeholder="Table code" placeholderTextColor={color.muted} defaultValue={code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} maxLength={12} style={styles.input} />
      <TextInput testID="table-password" accessibilityLabel="Table password, if it has one" placeholder="Table password, if it has one" placeholderTextColor={color.muted} defaultValue={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" style={styles.input} />
      <Button kind="secondary" title="Join table" disabled={code.trim().length !== 12} busy={game.busy} onPress={() => game.join(code, password)} />
      <Button kind="plain" title="Open a new table" disabled={game.busy} onPress={game.create} /></View>
    <Button kind="plain" title="Sign out" disabled={game.busy} onPress={game.signOut} />
  </View></ScrollView></KeyboardAvoidingView>;
}
const styles = StyleSheet.create({
  page: { flexGrow: 1 }, column: { width: '100%', maxWidth: 480, alignSelf: 'center', gap: 20 },
  head: { gap: 2 }, title: { fontSize: 34, lineHeight: 44 }, heading: { fontSize: 18 }, block: { gap: 12 },
  table: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, paddingHorizontal: 16, borderRadius: 14, borderWidth: 1, borderColor: color.line, backgroundColor: color.felt },
  levels: { flexDirection: 'row', borderRadius: 12, padding: 4, backgroundColor: color.surface }, level: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 9 }, chosen: { backgroundColor: color.text },
  input: { minHeight: 50, borderRadius: 12, paddingHorizontal: 14, backgroundColor: color.surface, borderWidth: 1, borderColor: color.line, color: color.text, fontFamily: font.body, fontSize: 16 },
});
