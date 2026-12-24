import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { remainingSeconds } from '../../../public/board-state.js';
import { Button, Choice, Text, useNow } from '../ui.js';
import { modeLabel } from '../modes.js';
import { color } from '../theme.js';
import { Page } from './Page.js';

const state = table => table.status === 'lobby' ? 'Waiting for players' : table.status === 'finished' ? table.gameOver ? 'Game over' : 'Round finished' : table.dropped ? 'Watching this round' : table.yourTurn ? 'Your turn' : `Round ${table.round} in play`;
export function TableRow({ table, index, offset = 0, onOpen }) {
  const playing = table.status === 'playing', now = useNow(1000, playing), mine = playing && table.yourTurn;
  return <Pressable accessibilityRole="button" accessibilityLabel={`Table ${index + 1}, ${state(table)}. Open`} onPress={onOpen} style={({ pressed }) => [styles.row, mine && { borderColor: color.marigold }, pressed && { opacity: 0.8 }]}>
    <View style={{ flex: 1, gap: 2 }}><Text strong style={{ fontSize: 16 }}>Table {index + 1}</Text><Text style={{ fontSize: 14, color: mine ? color.marigold : color.muted }}>{state(table)}{playing && !table.dropped ? `, ${remainingSeconds(table.deadline, offset, now)}s left` : ''}</Text>
      <Text soft style={{ fontSize: 13 }}>{modeLabel(table.mode, table.target)}, {table.playerCount} seated, {table.code}</Text></View>
    <Text strong style={{ color: color.marigold }}>{mine ? 'Play' : 'Open'}</Text></Pressable>;
}
const filters = [['all', 'All'], ['turn', 'Your turn'], ['lobby', 'Waiting'], ['finished', 'Finished']];
export function Tables({ game, onCreate, onJoin }) {
  const [filter, setFilter] = useState('all'), { tables } = game;
  const shown = tables.map((table, index) => ({ table, index })).filter(({ table }) => filter === 'all' || (filter === 'turn' ? table.yourTurn : table.status === filter));
  return <Page>
    <View><Text display style={{ fontSize: 30, lineHeight: 40 }}>Your tables</Text><Text soft>{tables.length >= game.tableLimit ? 'Finish and leave your table before you join another game.' : 'Turns keep running while you’re away from a table.'}</Text></View>
    {tables.length > 1 && <Choice label="Show" choices={filters} value={filter} onChange={setFilter} />}
    {shown.map(({ table, index }) => <TableRow key={table.code} table={table} index={index} offset={game.clockOffset} onOpen={() => game.enter(table.code)} />)}
    {!shown.length && <Text>{tables.length ? 'No tables match this filter.' : 'You’re not at a table. Create one and invite friends, or join with a code.'}</Text>}
    <View style={{ flexDirection: 'row', gap: 10 }}><Button style={{ flex: 1 }} title="Create table" disabled={tables.length >= game.tableLimit} onPress={onCreate} /><Button style={{ flex: 1 }} kind="secondary" title="Join with code" disabled={tables.length >= game.tableLimit} onPress={onJoin} /></View>
  </Page>;
}
const styles = StyleSheet.create({ row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderRadius: 16, borderWidth: 1.5, borderColor: color.line, backgroundColor: color.surface } });
