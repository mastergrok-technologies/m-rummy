import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Page } from '../home/Page.js';
import { Avatar, Button, Choice, IconButton, Text, useBack, useNow } from '../ui.js';
import { botLevels, deals, fromKey, modeDescription, modeKey, modeLabel, modes, valueText } from '../modes.js';
import { saveSettings, useSettings } from '../settings.js';
import { ChatSheet } from '../social/ChatSheet.js';
import { InviteSheet, shareTable } from '../social/InviteSheet.js';
import { InviteFriends } from '../social/InviteFriends.js';
import { VoiceMark } from './Places.js';
import { VoiceBar, voiceMark } from './Voice.js';
import { color } from '../theme.js';

/** "Next deal in 12 s" on tables that deal themselves: Quick Play, and Points between rounds. */
export function Countdown({ room, offset, style }) {
  const own = !!(room.quick || room.quickStartAt), now = useNow(500, own) + offset;
  if (!own || room.status === 'playing') return null;
  const what = room.status === 'lobby' ? 'First deal' : 'Next deal', seconds = Math.max(0, Math.ceil((room.quickStartAt - now) / 1000));
  return <Text strong style={[{ color: color.marigold }, style]}>{room.quickStartAt ? `${what} in ${seconds}s` : `${what} starts when the table is ready`}</Text>;
}
export function WaitingRoom({ game }) {
  const { room, busy, act, unread } = game, host = room.host === room.me, { botLevel } = useSettings(), [open, setOpen] = useState(null), total = room.seats || 6, seats = Array.from({ length: total }, (_, i) => room.players[i]);
  const missing = room.seats ? total - room.players.length : 0, early = missing > 0 && room.mode === 'pool' && room.players.length >= 2, waitingFor = `Waiting for ${missing} more ${missing === 1 ? 'friend' : 'friends'}`;
  useBack(game.minimise);
  const setMode = choice => act('setMode', { mode: choice.mode, target: choice.target });
  return <View style={{ flex: 1 }}><Page>
    <View style={styles.head}><IconButton icon="back" label="Back to your tables" onPress={game.minimise} /><View style={{ flex: 1 }}><Text display style={{ fontSize: 25, lineHeight: 34 }}>{room.quick ? 'Quick Play' : 'Waiting room'}</Text><Text selectable>Code <Text strong style={{ fontSize: 20, letterSpacing: 1 }}>{room.code}</Text></Text></View><IconButton icon="chat" label="Table talk" count={unread} onPress={() => setOpen('chat')} /></View>
    {missing > 0 && <View><Text strong style={{ fontSize: 18, color: color.marigold }}>{waitingFor}</Text><Text soft>{early ? `${host ? 'You' : 'The host'} can start now. Anyone who comes later joins at the next deal, with the highest total at the table.` : 'The cards are dealt when everyone is here.'}</Text></View>}
    <Countdown room={room} offset={game.clockOffset} style={{ fontSize: 18 }} />
    <View style={styles.seats}>{seats.map((player, i) => player
      ? <View key={player.id} style={styles.seat}><View><Avatar person={player} seat={i} size={50} /><VoiceMark mark={voiceMark(game, player.id)} /></View><Text strong numberOfLines={1}>{player.id === room.me ? 'You' : player.name}</Text><Text soft numberOfLines={1} style={{ fontSize: 12.5 }}>{player.bot ? `Bot, ${player.level || 'medium'}` : player.id === room.host ? 'Host' : ['away', 'offline'].includes(player.presence) ? 'Away' : 'Ready'}</Text>
        {host && player.bot && <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${player.name}`} disabled={busy} hitSlop={8} onPress={() => act('removeBot', { playerId: player.id })}><Text style={{ fontSize: 13, color: color.danger }}>Remove</Text></Pressable>}</View>
      : <Pressable key={i} accessibilityRole="button" accessibilityLabel={`Seat ${i + 1} is open. Invite a friend`} onPress={() => setOpen('invite')} style={[styles.seat, styles.empty]}><Text style={{ fontSize: 26, color: color.muted }}>+</Text><Text soft>Invite</Text></Pressable>)}</View>
    <VoiceBar game={game} />
    {!room.quick && room.players.length < total && <View style={{ gap: 14 }}><Text strong style={styles.heading}>Invite your friends</Text><InviteFriends game={game} /></View>}
    <View style={{ gap: 10 }}><Text strong style={styles.heading}>{host && !room.quick ? 'Game' : modeLabel(room.mode, room.target)}</Text>
      {host && !room.quick && <Choice label="Game" choices={modes} value={modeKey(room)} disabled={busy} onChange={key => setMode(fromKey(key, room))} />}
      {host && !room.quick && room.mode === 'deals' && <Choice label="Number of deals" choices={deals} value={room.target} disabled={busy} onChange={target => setMode({ mode: 'deals', target })} />}
      <Text soft>{modeDescription(room.mode, room.target)}</Text>{!!room.value && <Text soft>Points value {room.value}. {valueText(room.value)}</Text>}</View>
    {host && !room.seats && <View style={{ gap: 10 }}><Text strong style={styles.heading}>Add a bot</Text><Choice label="Bot level" choices={botLevels} value={botLevel} onChange={level => saveSettings({ botLevel: level })} /><Button kind="secondary" title="Add bot" disabled={busy || room.players.length >= 6} onPress={() => act('addBot', { level: botLevel })} /></View>}
    <View style={{ gap: 10 }}>{missing > 0 && !(early && host) ? null : host ? <Button title={early ? `Start with ${room.players.length} players` : room.players.length < 2 ? 'Waiting for one more player' : 'Deal the cards'} busy={busy} disabled={room.players.length < 2} onPress={() => act('start')} /> : <Text style={{ textAlign: 'center' }}>{room.quick ? 'The cards are dealt automatically.' : 'Your host will deal the cards.'}</Text>}
      <Button kind="secondary" title="Share invite link" disabled={room.players.length >= total} onPress={() => shareTable(room)} /><Button kind="plain" title="Leave table" disabled={busy} onPress={game.leave} /></View>
  </Page>
    {open === 'chat' && <ChatSheet game={game} onClose={() => setOpen(null)} />}{open === 'invite' && <InviteSheet game={game} onClose={() => setOpen(null)} />}</View>;
}
const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 }, heading: { fontSize: 18 }, seats: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  seat: { flexGrow: 1, flexBasis: '30%', minHeight: 128, padding: 10, gap: 4, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: color.felt }, empty: { backgroundColor: 'transparent', borderWidth: 1.5, borderStyle: 'dashed', borderColor: color.line },
});
