import { useEffect, useRef } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Input, Sheet, Text } from '../ui.js';
import { Icon } from '../icons.js';
import { color } from '../theme.js';

// The website's quick replies (public/app/core.js).
const quick = ['👍', '👏', '😂', '🎉', 'Hello everyone!', 'Good luck!', 'Nice hand!', 'Well played!', 'One moment, please.', 'Thanks!'];
const clock = time => new Date(time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
/** Table talk: only the people at this table can read it. */
export function ChatSheet({ game, onClose }) {
  const { room, busy } = game, insets = useSafeAreaInsets(), list = useRef(null), input = useRef(null), draft = useRef('');
  useEffect(() => { game.readChat(true); return () => game.readChat(false); }, []);
  const type = async () => {
    const text = draft.current.trim(); if (!text || busy) return;
    // The words stay in the box if they could not be sent.
    if (await game.chat(text)) { draft.current = ''; input.current?.clear(); }
  };
  return <Sheet title="Table talk" onClose={onClose} scroll={false}>
    <ScrollView ref={list} style={{ flexShrink: 1, flexGrow: 1 }} contentContainerStyle={styles.messages} keyboardShouldPersistTaps="handled" onContentSizeChange={() => list.current?.scrollToEnd({ animated: true })} onLayout={() => list.current?.scrollToEnd({ animated: false })}>
      {room.messages.map((message, i) => {
        const mine = message.playerId === room.me, follows = i > 0 && room.messages[i - 1].playerId === message.playerId;
        return <View key={message.id} accessible accessibilityLabel={`${mine ? 'You' : message.name}: ${message.text}`} style={[styles.message, mine && styles.mine, follows && { marginTop: -6 }]}>{!follows && <Text soft style={{ fontSize: 12 }}>{mine ? 'You' : message.name}, {clock(message.time)}</Text>}<View style={[styles.bubble, mine && { backgroundColor: color.felt }]}><Text>{message.text}</Text></View></View>;
      })}
      {!room.messages.length && <Text soft>No messages yet. Say hello to your table.</Text>}
    </ScrollView>
    <View style={{ paddingBottom: insets.bottom + 10 }}>
      <ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={styles.quick}>{quick.map(text => <Pressable key={text} accessibilityRole="button" accessibilityLabel={`Send ${text}`} disabled={busy} onPress={() => game.chat(text)} style={({ pressed }) => [styles.reply, (pressed || busy) && { opacity: 0.6 }]}><Text style={{ fontSize: 14 }}>{text}</Text></Pressable>)}</ScrollView>
      <View style={styles.compose}><Input ref={input} testID="chat-input" accessibilityLabel="Message your table" placeholder="Message your table" maxLength={240} autoCorrect returnKeyType="send" submitBehavior="submit" onSubmitEditing={type} onChangeText={text => { draft.current = text; }} style={{ flex: 1, minHeight: 46 }} />
        <Pressable accessibilityRole="button" accessibilityLabel="Send message" onPress={type} disabled={busy} style={({ pressed }) => [styles.send, (pressed || busy) && { opacity: 0.6 }]}><Icon name="send" tint={color.onMarigold} /></Pressable></View></View>
  </Sheet>;
}
const styles = StyleSheet.create({
  messages: { paddingHorizontal: 18, paddingVertical: 8, gap: 12, flexGrow: 1, justifyContent: 'flex-end' }, message: { alignItems: 'flex-start', gap: 3, maxWidth: '86%' }, mine: { alignItems: 'flex-end', alignSelf: 'flex-end' },
  bubble: { paddingVertical: 8, paddingHorizontal: 13, borderRadius: 14, backgroundColor: color.raised }, quick: { gap: 8, paddingHorizontal: 18, paddingVertical: 8 }, reply: { minHeight: 38, paddingHorizontal: 13, borderRadius: 19, justifyContent: 'center', borderWidth: 1, borderColor: color.line, backgroundColor: color.night },
  compose: { flexDirection: 'row', gap: 10, paddingHorizontal: 18 }, send: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: color.marigold },
});
