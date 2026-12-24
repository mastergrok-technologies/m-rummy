import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useKeepAwake } from 'expo-keep-awake';
import { useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { arrangedGroups, discardBlocker, dropConsequence, dropCost, feedbackCues, gameplayGuidance } from '../../../public/board-state.js';
import { emptyArrangement, dropTarget, groupCards, layoutHand, moveCard, sortBySuit, syncArrangement } from '../game/hand.js';
import { tableLayout } from '../game/layout.js';
import { Button, Text } from '../ui.js';
import { color } from '../theme.js';
import { feel } from './feel.js';
import { FLIGHT, HandCard } from './HandCard.js';
import { Clock, Pile, PlayZone, Seat } from './Places.js';
import { Confirm, Lobby, Results } from './Panels.js';

// Your grouping belongs to this phone only. Kept for the current round of each table, so stepping out does not lose it.
const remembered = new Map();

export function Table({ game }) {
  useKeepAwake();
  const { room, busy, clockOffset } = game, insets = useSafeAreaInsets(), { width, height } = useWindowDimensions();
  const table = useMemo(() => tableLayout(width, height, insets), [width, height, insets.top, insets.right, insets.bottom, insets.left]);
  const dealKey = `${room.code}:${room.round}`;
  const [arrangements, setArrangements] = useState(() => ({ [dealKey]: remembered.get(dealKey) }));
  const arrange = next => { remembered.set(dealKey, next); setArrangements({ [dealKey]: next }); };
  const arrangement = useMemo(() => syncArrangement(arrangements[dealKey] || emptyArrangement, room.hand), [arrangements, dealKey, room.hand]);
  const [selected, setSelected] = useState(() => new Set()), [held, setHeld] = useState(null), [flying, setFlying] = useState(null), [drops, setDrops] = useState(0), [asking, setAsking] = useState(false);
  const hover = useSharedValue(0);

  const playing = room.status === 'playing', me = room.players.find(player => player.id === room.me), myTurn = playing && room.turn === room.me && !me.dropped;
  const chosen = useMemo(() => new Set(room.hand.filter(card => selected.has(card.id)).map(card => card.id)), [room.hand, selected]);
  const guide = gameplayGuidance(room, chosen), canDraw = myTurn && room.phase === 'draw' && !busy;
  const isWild = card => !!card && (card.rank === 0 || card.rank === room.wildRank);

  const box = { width: table.hand.width, left: table.hand.x, cardWidth: table.cardWidth, skip: flying };
  const base = useMemo(() => layoutHand(arrangement, box), [arrangement, table, flying]);
  const preview = held ? moveCard(arrangement, held.id, held.target) : arrangement;
  const layout = useMemo(() => layoutHand(preview, box), [preview, table, flying]);
  const slots = new Map(layout.cards.map((card, order) => [card.id, { x: card.x, order }]));

  // New cards glide in from the deck they came from; a whole new hand is dealt one by one.
  const seen = useRef({ key: '', ids: new Set(), from: new Map() }), drewFrom = useRef('stock');
  if (seen.current.key !== dealKey) seen.current = { key: dealKey, ids: new Set(), from: new Map() };
  const fresh = room.hand.filter(card => !seen.current.ids.has(card.id));
  fresh.forEach(card => { const i = fresh.length > 1 ? slots.get(card.id)?.order ?? 0 : 0; seen.current.from.set(card.id, { box: fresh.length > 1 || drewFrom.current === 'stock' ? table.stock : table.open, delay: i * 40 }); });
  seen.current.ids = new Set(room.hand.map(card => card.id));

  const before = useRef(room);
  useEffect(() => { const cues = feedbackCues(before.current, room); before.current = room; if (cues.length) feel.turn(); }, [room]);
  useEffect(() => { setSelected(new Set()); setHeld(null); setFlying(null); setAsking(false); }, [dealKey]);
  useEffect(() => { const back = BackHandler.addEventListener('hardwareBackPress', () => { if (asking) setAsking(false); else game.minimise(); return true; }); return () => back.remove(); }, [asking, game.minimise]);

  const refuse = text => { feel.refuse(); game.say(text, true); };
  const only = () => chosen.size === 1 ? [...chosen][0] : null;
  const discard = async id => {
    const why = !id ? discardBlocker(room, chosen) : discardBlocker(room, new Set([id]));
    if (why) return refuse(why);
    if (busy) return;
    setFlying(id); setSelected(new Set()); feel.land();
    // The card is already on its way: if the table refuses, it glides back to its place.
    if (!await game.act('discard', { cardId: id }, FLIGHT)) feel.refuse();
    setFlying(null); setDrops(count => count + 1);
  };
  const declare = async id => {
    if (!myTurn) return refuse('You can declare on your turn.');
    if (room.phase !== 'discard') return refuse('Draw a card before you declare.');
    if (!id) return refuse('Drag your last card here, or select one card first.');
    if (id === room.drawnOpen) return refuse('You just picked this card from the open deck. Finish with a different one.');
    feel.land(); if (await game.act('declare', { cardId: id })) setSelected(new Set()); else feel.refuse();
  };
  const draw = source => {
    if (!canDraw) return;
    if (source === 'discard' && isWild(room.topDiscard)) return refuse('Jokers cannot be picked from the open deck.');
    drewFrom.current = source; feel.tick(); game.act('draw', { source });
  };
  const autoArrange = async () => {
    const result = await game.arrange(); if (!result) return;
    const { groups, message } = arrangedGroups(result, room.hand, room.wildRank);
    arrange({ groups, loose: [] }); setSelected(new Set()); game.say(message);
  };

  // One steady set of handlers for all the cards; they always read the newest table.
  const latest = useRef({}); latest.current = {
    lift: id => { feel.lift(); setHeld({ id, target: null }); },
    reach: () => { feel.tick(); setHeld(now => now && { ...now, target: null }); },
    hover: (id, x) => setHeld(now => {
      if (now?.id !== id) return now;
      const target = dropTarget(base, id, x, table.cardWidth);
      return target?.group === now.target?.group && target?.before === now.target?.before && target?.after === now.target?.after ? now : { id, target };
    }),
    drop: (id, place, x, canceled) => {
      setHeld(null); setDrops(count => count + 1);
      if (canceled) return;
      if (place === 1) declare(id); else if (place === 2) discard(id);
      else arrange(moveCard(arrangement, id, dropTarget(base, id, x, table.cardWidth)));
    },
    tap: id => { feel.tick(); setSelected(now => { const next = new Set(now); if (!next.delete(id)) next.add(id); return next; }); },
  };
  const on = useMemo(() => Object.fromEntries(['lift', 'reach', 'hover', 'drop', 'tap'].map(name => [name, (...args) => latest.current[name](...args)])), []);

  const finishing = myTurn && room.phase === 'discard';
  return <View style={StyleSheet.absoluteFill}>
    <View style={[styles.felt, { left: table.felt.x, top: table.felt.y, width: table.felt.width, height: table.felt.height }]} />
    <View style={[styles.row, { left: table.bar.x, top: table.bar.y, width: table.bar.width, height: table.bar.height }]}>
      <Button small kind="secondary" title="‹ Tables" onPress={game.minimise} />
      <View style={styles.seats}>{room.players.filter(player => player.id !== room.me).map(player => <Seat key={player.id} player={player} turn={playing && room.turn === player.id} deadline={room.deadline} offset={clockOffset} />)}</View>
      <View style={[styles.mine, myTurn && { borderColor: color.marigold }]}><View><Text strong style={{ fontSize: 13 }}>You</Text><Text style={{ fontSize: 11.5, color: color.muted }}>{me.total} pts</Text></View>{myTurn && <Clock deadline={room.deadline} offset={clockOffset} />}</View>
    </View>

    {playing && <>
      <PlayZone box={table.declare} index={1} title="Declare" hint="Drop your last card" ready={finishing} hover={hover} onPress={() => declare(only())} />
      <PlayZone box={table.discard} index={2} title="Discard" hint="Drop a card here" ready={finishing} hover={hover} onPress={() => discard(only())} />
      <Pile box={table.joker} label="Joker" card={room.indicator} wild />
      <Pile testID="stock" box={table.stock} label={`Closed (${room.stockCount})`} back active={canDraw} onPress={canDraw ? () => draw('stock') : undefined} />
      <Pile testID="open" box={table.open} label="Open" card={room.topDiscard} wild={isWild(room.topDiscard)} active={canDraw && !isWild(room.topDiscard)} onPress={canDraw ? () => draw('discard') : undefined} />
    </>}
    <View style={[styles.row, { left: table.tools.x, top: table.tools.y, width: table.tools.width, height: table.tools.height }]}>
      <Button small kind="secondary" title="Sort" disabled={!room.hand.length} onPress={() => { feel.tick(); arrange(sortBySuit(room.hand)); setSelected(new Set()); }} />
      <Button small kind="secondary" title="Arrange" disabled={!room.hand.length || busy} onPress={autoArrange} />
      <Button small kind="secondary" title="Group" disabled={chosen.size < 2} onPress={() => { feel.tick(); arrange(groupCards(arrangement, chosen)); setSelected(new Set()); }} />
      <Text strong numberOfLines={2} accessibilityLiveRegion="polite" style={[styles.guide, !game.connected && { color: color.danger }]}>{game.connected ? guide.title : 'Reconnecting…'}</Text>
      <Button small kind="secondary" title={`Drop (${dropCost(room, me.turns)})`} disabled={!playing || me.dropped || finishing || busy} onPress={() => setAsking(true)} />
    </View>
    {[...room.hand].sort((a, b) => a.id < b.id ? -1 : 1).map(card => <HandCard key={card.id} card={card} table={table} slot={slots.get(card.id)?.x ?? table.open.x} order={slots.get(card.id)?.order ?? 0}
      mode={flying === card.id ? 'flying' : held?.id === card.id ? 'held' : 'rest'} drops={drops} selected={chosen.has(card.id)} wild={isWild(card)} from={seen.current.from.get(card.id)} hover={hover} on={on} />)}

    {room.status === 'lobby' && <Lobby game={game} insets={insets} />}
    {room.status === 'finished' && room.result && <Results game={game} insets={insets} />}
    {asking && <Confirm insets={insets} title="Drop this round?" detail={dropConsequence(room)} yes="Drop" onNo={() => setAsking(false)} onYes={() => { setAsking(false); game.act('drop'); }} />}
  </View>;
}
const styles = StyleSheet.create({
  felt: { position: 'absolute', borderRadius: 22, backgroundColor: color.felt, borderWidth: 1.5, borderColor: color.brass },
  row: { position: 'absolute', flexDirection: 'row', alignItems: 'center', gap: 8 }, seats: { flex: 1, flexDirection: 'row', justifyContent: 'center', gap: 6 },
  mine: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 42, paddingHorizontal: 12, borderRadius: 12, backgroundColor: color.raised, borderWidth: 1.5, borderColor: 'transparent' },
  guide: { flex: 1, textAlign: 'center', fontSize: 15 },
});
