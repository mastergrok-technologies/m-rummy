import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { tableStandings } from '../../../public/board-state.js';
import { Avatar, Button, Choice, Sheet, Text } from '../ui.js';
import { modeDescription, modeLabel } from '../modes.js';
import { Preferences } from '../Preferences.js';
import { shareScores } from './share.js';
import { VoiceBar } from './Voice.js';
import { color } from '../theme.js';

const tabs = [['scores', 'Scores'], ['rounds', 'Rounds'], ['details', 'Details'], ['settings', 'Settings']];
/** Scores, past rounds, table facts and settings, without leaving the table. The turn clock keeps running. */
export function TableMenu({ game, onClose, onInvite, onRules, onLeave }) {
  const { room, busy } = game, [tab, setTab] = useState('scores'), me = room.players.find(player => player.id === room.me);
  const [first, middle] = room.dropPenalties || [20, 40];
  const facts = [['Game', modeLabel(room.mode, room.target)], ['Table', room.code], ['Cards', '13 each, from 2 packs with 2 printed jokers'], ['Points value', `${room.value || 1} for each card point`], ['Turn', `${room.turnSeconds || 60} seconds`], ['Drop', `${first} points before your first turn, then ${middle}`], ['Most you can lose', '80 points a round'], ['Password', room.hasPassword ? 'Yes' : 'None']];
  return <Sheet title="Table" onClose={onClose} footer={<>{!room.quick && <Button small kind="secondary" title="Share" label="Share the points" onPress={() => shareScores(room)} />}<Button small kind="secondary" title="How to play" onPress={onRules} /><Button small kind="secondary" title="Invite" onPress={onInvite} /><Button small kind="plain" title="Leave" disabled={busy} onPress={onLeave} /></>}>
    <VoiceBar game={game} />
    <Choice label="Show" choices={tabs} value={tab} onChange={setTab} />
    {tab === 'scores' && <><Text soft>{room.mode === 'points' ? 'Total penalty points at this table. Lower is better.' : modeDescription(room.mode, room.target)}</Text>{tableStandings(room.players).map(player => <View key={player.id} style={[styles.row, player.id === room.me && styles.me]}><Text strong style={{ width: 20, fontSize: 17 }}>{player.place}</Text><Avatar person={player} seat={room.players.findIndex(other => other.id === player.id)} size={34} /><Text strong numberOfLines={1} style={{ flex: 1 }}>{player.id === room.me ? 'You' : player.name}</Text>{player.eliminated ? <Text soft>Out</Text> : null}<Text strong style={styles.figure}>{player.total}</Text></View>)}</>}
    {tab === 'rounds' && (room.history.length ? room.history.map(round => <View key={round.round} style={styles.round}><Text strong>Round {round.round}: {round.winner} won</Text>{round.scores.map((score, i) => <View key={i} style={{ flexDirection: 'row' }}><Text numberOfLines={1} style={{ flex: 1 }}>{score.name}</Text><Text style={[styles.figure, { width: 56 }]}>+{score.penalty}</Text><Text soft style={[styles.figure, { width: 84 }]}>total {score.total}</Text></View>)}</View>) : <Text soft>Finished rounds appear here.</Text>)}
    {tab === 'details' && facts.map(([name, value]) => <View key={name} style={{ flexDirection: 'row', gap: 12 }}><Text soft style={{ width: 118 }}>{name}</Text><Text style={{ flex: 1 }}>{value}</Text></View>)}
    {tab === 'settings' && <Preferences />}
  </Sheet>;
}
const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 46, paddingHorizontal: 8, borderRadius: 12 }, me: { backgroundColor: color.raised }, figure: { fontVariant: ['tabular-nums'], textAlign: 'right' },
  round: { gap: 4, paddingBottom: 12, borderBottomWidth: 1, borderColor: color.line },
});
