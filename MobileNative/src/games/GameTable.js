import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useKeepAwake } from 'expo-keep-awake';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { feedbackCues, leaveConsequence } from '../../../public/board-state.js';
import { games } from '../../../public/ui/games/catalog.js';
import { gameStatus } from '../../../public/ui/games/room.js';
import { Page } from '../home/Page.js';
import { Preferences } from '../Preferences.js';
import { botLevels } from '../modes.js';
import { saveSettings, useSettings } from '../settings.js';
import { ChatSheet } from '../social/ChatSheet.js';
import { InviteFriends } from '../social/InviteFriends.js';
import { InviteSheet, shareTable } from '../social/InviteSheet.js';
import { Confirm } from '../table/Panels.js';
import { Clock, VoiceMark } from '../table/Places.js';
import { TurnAlarm } from '../table/TurnAlarm.js';
import { VoiceBar, VoiceButton, voiceMark } from '../table/Voice.js';
import { Avatar, Button, Choice, IconButton, Sheet, Text, useBack } from '../ui.js';
import { color } from '../theme.js';
import { feel } from '../feel.js';
import { boards } from './boards.js';

/** A big table's seats run sideways, so the game keeps the screen. */
function Seats({ wide, children }) {
  return wide ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>{children}</ScrollView> : <View style={styles.seats}>{children}</View>;
}
/** The table for every game besides rummy, upright: waiting, playing and finished. */
export function GameTable({ game }) {
  useKeepAwake();
  const { room, busy, clockOffset } = game, info = games[room.kind], { Board, Badge, badgeBelow, ownSeats, stageColor } = boards[room.kind], insets = useSafeAreaInsets(), { botLevel } = useSettings(), [open, setOpen] = useState(null), close = () => setOpen(null);
  const host = room.host === room.me, playing = room.status === 'playing', lobby = room.status === 'lobby', sideways = room.max > 6 && room.players.length > 4, below = badgeBelow && !lobby, space = !playing && room.players.length < room.max, myTurn = playing && room.turn === room.me;
  useBack(game.minimise);
  const before = useRef(room);
  useEffect(() => {
    const old = before.current; before.current = room; if (old.code !== room.code) return;
    const cues = feedbackCues(old, room); if (cues.includes('win')) feel.win(); else if (cues.length) feel.turn();
    const mine = room.players.find(player => player.id === room.me)?.name, news = room.activity.filter(item => !old.activity.some(seen => seen.id === item.id));
    if (news.some(item => item.text === `A missed turn was played automatically for ${mine}.`)) game.say('Your time ran out, so the table played your turn.', true);
    const said = room.messages.at(-1);
    if (said && said.playerId !== room.me && open !== 'chat' && !old.messages.some(message => message.id === said.id)) game.say(`${said.name}: ${said.text}`);
  }, [room]);
  const move = async input => { feel.land(); if (!await game.act('move', input)) feel.refuse(); };
  return <View style={{ flex: 1 }}>
    {myTurn && <TurnAlarm room={room} offset={clockOffset} />}
    <Page>
      <View style={styles.head}><IconButton icon="back" label="Back to your tables" onPress={game.minimise} /><View style={{ flex: 1 }}><Text display numberOfLines={1} style={{ fontSize: 24, lineHeight: 33 }}>{info.name}</Text><Text soft selectable>{room.round ? `Game ${room.round}, table ` : 'Table '}{room.code}</Text></View>
        <VoiceButton game={game} /><IconButton icon="chat" label="Table talk" count={game.unread} onPress={() => setOpen('chat')} /><IconButton icon="menu" label="Rules and settings" onPress={() => setOpen('menu')} /></View>
      <View style={[styles.stage, !!stageColor?.(room) && { backgroundColor: stageColor(room) }]}>
        {!(ownSeats && playing) && <Seats wide={sideways}>{room.players.map((player, i) => <View key={player.id} style={[styles.seat, sideways && styles.wide, (player.id === room.turn || (room.result?.winners || [room.result?.winner]).includes(player.id)) && styles.active]}>
          <View><Avatar person={player} seat={i} size={36} /><VoiceMark mark={voiceMark(game, player.id)} /></View>
          <View style={{ flex: 1 }}><Text strong numberOfLines={1}>{player.id === room.me ? 'You' : player.name}</Text>{below ? <Badge room={room} player={player} /> : player.id === room.turn ? <Clock deadline={room.deadline} offset={clockOffset} style={{ color: color.marigold }} /> : <Text numberOfLines={1} style={styles.small}>{player.bot ? `Bot, ${player.level || 'medium'}` : ['away', 'offline'].includes(player.presence) ? 'Away' : `${player.total} ${player.total === 1 ? 'win' : 'wins'}`}</Text>}
            {host && player.bot && !playing && <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${player.name}`} disabled={busy} hitSlop={10} onPress={() => game.act('removeBot', { playerId: player.id })}><Text style={{ fontSize: 13, color: color.danger }}>Remove</Text></Pressable>}</View>
          {!below ? <Badge room={room} player={player} /> : player.id === room.turn && <Clock deadline={room.deadline} offset={clockOffset} style={{ color: color.marigold }} />}</View>)}
          {space && Array.from({ length: room.max > 4 ? 1 : room.max - room.players.length }, (_, i) => <Pressable key={i} accessibilityRole="button" accessibilityLabel="Open seat. Invite a friend" onPress={() => setOpen('invite')} style={[styles.seat, sideways && styles.wide, styles.empty]}><Text style={{ fontSize: 24 }}>+</Text><Text>Invite a friend</Text></Pressable>)}</Seats>}
        <Text strong accessibilityLiveRegion="polite" style={[styles.status, myTurn && { color: color.marigold }, !game.connected && { color: color.danger }]}>{game.connected ? gameStatus(room) : 'Reconnecting…'}</Text>
        {!!info.hint?.(room) && <Text style={styles.note}>{info.hint(room)}</Text>}
        {!lobby && !!info.note?.(room) && <Text style={styles.note}>{info.note(room)}</Text>}
        {!lobby && <Board room={room} busy={busy} onMove={move} offset={clockOffset} say={game.say} />}
        {!playing && (room.round > 0 || host) && <Button title={room.round ? 'Play again' : 'Start game'} busy={busy} disabled={room.players.length < room.min} onPress={() => game.act('start')} />}
      </View>
      {lobby && <VoiceBar game={game} />}
      {space && <><View style={{ gap: 14 }}><Text strong style={styles.heading}>Invite your friends</Text><InviteFriends game={game} /><Button kind="secondary" title="Share invite link" onPress={() => shareTable(room)} /></View>
        {host && !info.noBots && <View style={{ gap: 10 }}><Text strong style={styles.heading}>Or play a bot</Text><Choice label="Bot level" choices={botLevels} value={botLevel} onChange={level => saveSettings({ botLevel: level })} /><Button kind="secondary" title="Add bot" disabled={busy} onPress={() => game.act('addBot', { level: botLevel })} /></View>}</>}
      {!playing && <Button kind="plain" title="Leave table" disabled={busy} onPress={game.leave} />}
    </Page>
    {open === 'chat' && <ChatSheet game={game} onClose={close} />}{open === 'invite' && <InviteSheet game={game} onClose={close} />}
    {open === 'leave' && <Confirm insets={insets} title="Leave the table?" detail={leaveConsequence(room)} yes="Leave" onNo={close} onYes={() => { close(); game.leave(); }} />}
    {open === 'menu' && <Sheet title={info.name} onClose={close} footer={<>{space && <Button small kind="secondary" title="Invite" onPress={() => setOpen('invite')} />}<Button small kind="plain" title="Leave table" disabled={busy} onPress={() => setOpen('leave')} /></>}>
      <Text strong style={styles.heading}>How to play</Text>{info.rules.map(rule => <Text key={rule}>{rule}</Text>)}<VoiceBar game={game} /><Preferences /></Sheet>}
  </View>;
}
const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 }, heading: { fontSize: 18 },
  stage: { gap: 14, padding: 12, borderRadius: 22, backgroundColor: color.felt, borderWidth: 1.5, borderColor: color.brass },
  seats: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, seat: { flexGrow: 1, flexBasis: '46%', minHeight: 62, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 9, paddingVertical: 8, borderRadius: 14, backgroundColor: 'rgba(0,0,0,.2)', borderWidth: 2, borderColor: 'transparent' },
  wide: { flexGrow: 0, flexBasis: 'auto', width: 158 }, active: { borderColor: color.marigold }, empty: { justifyContent: 'center', backgroundColor: 'transparent', borderStyle: 'dashed', borderColor: '#ffffff66' }, small: { fontSize: 12.5, color: '#dcefe6' },
  status: { textAlign: 'center', fontSize: 21 }, note: { textAlign: 'center', marginTop: -10, color: '#dcefe6' },
});
