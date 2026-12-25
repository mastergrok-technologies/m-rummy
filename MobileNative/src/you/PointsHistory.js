import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { roundWhen } from '../../../public/ui/round-history.js';
import { Choice, number, Sheet, Text } from '../ui.js';
import { color } from '../theme.js';
import { Amount, Loaded, Pager, useLoaded } from './Loaded.js';
import { eventDetail, eventTitle } from './words.js';

const filters = [['all', 'All'], ['win', 'Wins'], ['loss', 'Losses'], ['signup', 'Bonuses']];
export function PointsHistory({ game, onClose }) {
  const [{ filter, offset }, setView] = useState({ filter: 'all', offset: 0 }), page = useLoaded(`${filter}:${offset}`, () => game.read.profile(offset, filter));
  return <Sheet title="Points history" onClose={onClose}>
    <Text soft>You have {number(game.account?.points)} play points. They have no cash value.</Text>
    <Choice label="Show" choices={filters} value={filter} onChange={next => setView({ filter: next, offset: 0 })} />
    <Loaded page={page}>{({ history, historyTotal }) => <View style={{ gap: 14 }}>
      {history.map(event => <View key={event.id} accessible style={styles.row}><View style={{ flex: 1, gap: 1 }}><Text strong>{eventTitle(event)}</Text>{!!eventDetail(event) && <Text soft>{eventDetail(event)}</Text>}<Text soft style={{ fontSize: 13 }}>{roundWhen(event.time)}</Text></View>
        <View style={{ alignItems: 'flex-end' }}><Amount value={event.amount} />{event.balance != null && <Text soft style={{ fontSize: 13 }}>Balance {number(event.balance)}</Text>}</View></View>)}
      {!history.length && <Text>Nothing here yet. Your finished rounds will appear here.</Text>}
      <Pager offset={offset} shown={history.length} total={historyTotal} onMove={next => setView({ filter, offset: next })} /></View>}</Loaded>
  </Sheet>;
}
const styles = StyleSheet.create({ row: { flexDirection: 'row', gap: 12, paddingBottom: 12, borderBottomWidth: 1, borderColor: color.line } });
