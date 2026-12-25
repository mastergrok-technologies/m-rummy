import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { useKeepAwake } from 'expo-keep-awake';
import { usePreventScreenCapture } from 'expo-screen-capture';
import { useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { arranging, discardBlocker, dropConsequence, dropCost, feedbackCues, gameplayGuidance, leaveConsequence, watching } from '../../../public/board-state.js';
import { emptyArrangement, dropTarget, groupCards, groupCosts, layoutHand, moveCard, sortBySuit, syncArrangement, ungroup } from '../game/hand.js';
import { tableLayout } from '../game/layout.js';
import { Button, IconButton, Text, useBack, useNow } from '../ui.js';
import { ChatSheet } from '../social/ChatSheet.js';
import { InviteSheet } from '../social/InviteSheet.js';
import { color } from '../theme.js';
import { feel } from '../feel.js';
import { CardFace, cardName } from './CardFace.js';
import { FLIGHT, HandCard } from './HandCard.js';
import { Clock, GroupLabels, Pile, PlayZone, Seat, TableTabs } from './Places.js';
import { Confirm, Results } from './Panels.js';
import { Rules } from './Rules.js';
import { TableMenu } from './TableMenu.js';
import { VoiceButton, voiceMark } from './Voice.js';

// Your grouping belongs to this phone only. Kept for the current round of each table, so stepping out does not lose it.
const remembered = new Map();

/** Your last ten seconds: a warning, then a tick each second. */
function TurnAlarm({ room, offset }) {
  const left = Math.ceil((room.deadline - offset - useNow(250)) / 1000), told = useRef('');
  useEffect(() => { const key = `${room.deadline}:${left}`; if (left < 1 || left > 10 || told.current === key) return; if (told.current.startsWith(`${room.deadline}:`)) feel.second(); else feel.hurry(); told.current = key; }, [left, room.deadline]);
  return null;
}

/** Sends your groups as they stand just before the time to arrange runs out. */
function LastCall({ room, offset, onTime }) {
  const late = room.deadline - offset - useNow(250) < 2000;
  useEffect(() => { if (late) onTime(); }, [late]);
  return null;
}
/** A friend's cards, to look at only, where your own hand usually lies. */
function FriendHand({ friend, table, isWild }) {
  const step = Math.min(table.cardWidth + 4, (table.hand.width - table.cardWidth) / Math.max(1, friend.hand.length - 1));
  return friend.hand.map((card, i) => <View key={card.id} accessible accessibilityLabel={cardName(card)} style={{ position: 'absolute', left: table.hand.x + i * step, top: table.hand.y }}><CardFace card={card} width={table.cardWidth} height={table.cardHeight} wild={isWild(card)} /></View>);
}
export function Table({ game }) {
  useKeepAwake();
  // Nobody's cards end up in a chat: screenshots and recordings of the table stay black.
  usePreventScreenCapture();
  const { room, busy, clockOffset } = game, insets = useSafeAreaInsets(), { width, height } = useWindowDimensions();
  const table = useMemo(() => tableLayout(width, height, insets), [width, height, insets.top, insets.right, insets.bottom, insets.left]);
  const dealKey = `${room.code}:${room.round}`;
  const [arrangements, setArrangements] = useState(() => ({ [dealKey]: remembered.get(dealKey) }));
  const arrange = next => { remembered.set(dealKey, next); setArrangements({ [dealKey]: next }); };
  const arrangement = useMemo(() => syncArrangement(arrangements[dealKey] || emptyArrangement, room.hand), [arrangements, dealKey, room.hand]);
  const [selected, setSelected] = useState(() => new Set()), [held, setHeld] = useState(null), [flying, setFlying] = useState(null), [drops, setDrops] = useState(0), [open, setOpen] = useState(null);
  const close = useCallback(() => setOpen(null), []);
  const hover = useSharedValue(0);

  const playing = room.status === 'playing', me = room.players.find(player => player.id === room.me), mustSubmit = arranging(room), myTurn = playing && room.turn === room.me && !me.dropped && !room.showdown;
  const chosen = useMemo(() => new Set(room.hand.filter(card => selected.has(card.id)).map(card => card.id)), [room.hand, selected]);
  const guide = gameplayGuidance(room, chosen), canDraw = myTurn && room.phase === 'draw' && !busy;
  const isWild = card => !!card && (card.rank === 0 || card.rank === room.wildRank);

  // Out of this round: the friend whose cards you are looking at.
  const [watched, setWatched] = useState(''), { any: canWatch, friend, next: nextFriend } = watching(room, watched);
  const box = { width: table.hand.width, left: table.hand.x, cardWidth: table.cardWidth, skip: flying };
  const base = useMemo(() => layoutHand(arrangement, box), [arrangement, table, flying]);
  const preview = held ? moveCard(arrangement, held.id, held.target) : arrangement;
  const layout = useMemo(() => layoutHand(preview, box), [preview, table, flying]);
  const slots = new Map(layout.cards.map((card, order) => [card.id, { x: card.x, order }]));

  // New cards glide in from the deck they came from; a whole new hand is dealt one by one.
  const seen = useRef({ key: '', ids: new Set(), from: new Map() }), drewFrom = useRef('stock'), newest = useRef(null);
  if (seen.current.key !== dealKey) seen.current = { key: dealKey, ids: new Set(), from: new Map() };
  const fresh = room.hand.filter(card => !seen.current.ids.has(card.id));
  fresh.forEach(card => { const i = fresh.length > 1 ? slots.get(card.id)?.order ?? 0 : 0; seen.current.from.set(card.id, { box: fresh.length > 1 || drewFrom.current === 'stock' ? table.stock : table.open, delay: i * 40 }); });
  if (fresh.length) newest.current = fresh.length === 1 ? fresh[0].id : null;
  seen.current.ids = new Set(room.hand.map(card => card.id));

  const before = useRef(room);
  useEffect(() => { const cues = feedbackCues(before.current, room);
    const old = before.current, mine = room.players.find(player => player.id === room.me)?.name, same = old.code === room.code;
    if (cues.includes('win')) feel.win(); else if (cues.length) feel.turn();
    before.current = room; if (!same) return;
    const news = room.activity.filter(item => !old.activity.some(seen => seen.id === item.id));
    if (news.some(item => item.text === `A missed turn was played automatically for ${mine}.`)) game.say('Your time ran out, so the table played your turn.', true);
    const said = room.messages.at(-1);
    if (said && said.playerId !== room.me && open !== 'chat' && !old.messages.some(message => message.id === said.id)) game.say(`${said.name}: ${said.text}`);
  }, [room]);
  useEffect(() => { setSelected(new Set()); setHeld(null); setFlying(null); setOpen(now => now === 'drop' ? null : now); }, [dealKey]);
  useBack(game.minimise);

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
    drewFrom.current = source; feel.draw(); game.act('draw', { source });
  };
  // After a declaration in Points you are scored on the groups you made.
  const submit = () => game.act('submit', { groups: arrangement.groups.map(group => group.ids) });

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

  const others = room.players.filter(player => player.id !== room.me), hand = playing && !me.dropped && Number.isFinite(room.handValue) ? room.handValue : null;
  const byId = new Map(room.hand.map(card => [card.id, card])), costs = groupCosts(layout.sections.map(section => section.ids.map(id => byId.get(id)).filter(Boolean)), room.wildRank);
  const latestNews = room.activity[0]?.text;
  const finishing = myTurn && room.phase === 'discard';
  return <View style={StyleSheet.absoluteFill}>
    <View style={[styles.felt, { left: table.felt.x, top: table.felt.y, width: table.felt.width, height: table.felt.height }]} />
    {(myTurn || mustSubmit) && <TurnAlarm room={room} offset={clockOffset} />}
    {mustSubmit && !busy && <LastCall room={room} offset={clockOffset} onTime={submit} />}
    <View style={[styles.row, { left: table.bar.x, top: table.bar.y, width: table.bar.width, height: table.bar.height }]}>
      <IconButton icon="back" label="Back to your tables" onPress={game.minimise} />
      <TableTabs tables={game.tables} code={room.code} onOpen={game.enter} />
      <View style={styles.seats}>{others.map(player => <Seat key={player.id} player={player} seat={room.players.indexOf(player)} compact={others.length > 3 && width < 900} turn={playing && !room.showdown && room.turn === player.id} deadline={room.deadline} offset={clockOffset} mark={voiceMark(game, player.id)} />)}</View>
      <View accessible accessibilityLabel={`You, ${me.total} points${hand === null ? '' : `. Your hand counts ${hand}`}`} style={[styles.mine, (myTurn || mustSubmit) && { borderColor: color.marigold }]}><View><Text strong maxFontSizeMultiplier={1.1} style={{ fontSize: 13 }}>{hand === null ? 'You' : `Hand ${hand}`}</Text><Text maxFontSizeMultiplier={1.1} style={{ fontSize: 11.5, color: color.muted }}>{me.total} pts</Text></View>{(myTurn || mustSubmit) && <Clock deadline={room.deadline} offset={clockOffset} />}</View>
      <VoiceButton game={game} />
      <IconButton icon="chat" label="Table talk" count={game.unread} onPress={() => setOpen('chat')} />
      <IconButton icon="menu" label="Scores and settings" onPress={() => setOpen('menu')} />
    </View>

    {playing && <>
      {friend ? <View style={[styles.watching, { left: table.declare.x, top: table.declare.y, width: table.declare.width, height: table.declare.height }]}><Text strong numberOfLines={2} style={{ textAlign: 'center' }}>{friend.name}’s cards</Text><Text soft>You’re watching</Text></View> : <PlayZone box={table.declare} index={1} title="Declare" hint="Drop your last card" ready={finishing} hover={hover} onPress={() => declare(only())} />}
      <PlayZone box={table.discard} index={2} title="Discard" hint="Drop a card here" ready={finishing} hover={hover} onPress={() => discard(only())} />
      <Pile box={table.joker} label="Joker" card={room.indicator} wild />
      <Pile testID="stock" box={table.stock} label={`Closed (${room.stockCount})`} back active={canDraw} onPress={canDraw ? () => draw('stock') : undefined} />
      <Pile testID="open" box={table.open} label="Open" card={room.topDiscard} wild={isWild(room.topDiscard)} active={canDraw && !isWild(room.topDiscard)} onPress={canDraw ? () => draw('discard') : undefined} />
    </>}
    <View style={[styles.row, { left: table.tools.x, top: table.tools.y, width: table.tools.width, height: table.tools.height }]}>
      <Button kind="secondary" title="Sort" style={styles.tool} disabled={!!friend || !room.hand.length} onPress={() => { feel.tick(); arrange(sortBySuit(room.hand)); setSelected(new Set()); }} />
      <Button kind="secondary" title="Group" style={styles.tool} disabled={chosen.size < 2} onPress={() => { feel.tick(); arrange(groupCards(arrangement, chosen)); setSelected(new Set()); }} />
      <View style={{ flex: 1 }}><Text strong numberOfLines={1} maxFontSizeMultiplier={1.1} accessibilityLiveRegion="polite" style={[styles.guide, !game.connected && { color: color.danger }]}>{game.connected ? guide.title : 'Reconnecting…'}</Text>{!!latestNews && <Text soft numberOfLines={1} maxFontSizeMultiplier={1.1} style={{ textAlign: 'center', fontSize: 12 }}>{latestNews}</Text>}</View>
      {mustSubmit ? <Button small title="Submit cards" busy={busy} onPress={submit} /> : canWatch ? <Button small title={nextFriend ? `Watch ${nextFriend.name}` : 'My cards'} onPress={() => { feel.tick(); setSelected(new Set()); setWatched(nextFriend?.id || ''); }} /> : <Button small kind="secondary" title={`Drop (${dropCost(room, me.turns)})`} disabled={!playing || me.dropped || finishing || busy || !!room.showdown} onPress={() => setOpen('drop')} />}
    </View>
    {friend ? <FriendHand friend={friend} table={table} isWild={isWild} /> : <>
    <GroupLabels sections={layout.sections} costs={costs} top={table.hand.y - 19} onUngroup={index => { feel.tick(); arrange(ungroup(arrangement, index)); }} />
    {[...room.hand].sort((a, b) => a.id < b.id ? -1 : 1).map(card => <HandCard key={card.id} card={card} table={table} slot={slots.get(card.id)?.x ?? table.open.x} order={slots.get(card.id)?.order ?? 0}
      mode={flying === card.id ? 'flying' : held?.id === card.id ? 'held' : 'rest'} drops={drops} selected={chosen.has(card.id)} wild={isWild(card)} drawn={finishing && card.id === newest.current} from={seen.current.from.get(card.id)} hover={hover} on={on} />)}</>}

    {room.status === 'finished' && room.result && <Results game={game} insets={insets} onChat={() => setOpen('chat')} onMenu={() => setOpen('menu')} />}
    {open === 'drop' && <Confirm insets={insets} title="Drop this round?" detail={dropConsequence(room)} yes="Drop" onNo={close} onYes={() => { close(); game.act('drop'); }} />}
    {open === 'leave' && <Confirm insets={insets} title="Leave the table?" detail={leaveConsequence(room)} yes="Leave" onNo={close} onYes={() => { close(); game.leave(); }} />}
    {open === 'chat' && <ChatSheet game={game} onClose={close} />}
    {open === 'menu' && <TableMenu game={game} onClose={close} onInvite={() => setOpen('invite')} onRules={() => setOpen('rules')} onLeave={() => setOpen('leave')} />}
    {open === 'invite' && <InviteSheet game={game} onClose={close} />}
    {open === 'rules' && <Rules onClose={close} live={playing} />}
  </View>;
}
const styles = StyleSheet.create({
  felt: { position: 'absolute', borderRadius: 22, backgroundColor: color.felt, borderWidth: 1.5, borderColor: color.brass },
  row: { position: 'absolute', flexDirection: 'row', alignItems: 'center', gap: 8 }, seats: { flex: 1, flexDirection: 'row', justifyContent: 'center', gap: 6 },
  mine: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 42, paddingHorizontal: 12, borderRadius: 12, backgroundColor: color.raised, borderWidth: 1.5, borderColor: 'transparent' },
  watching: { position: 'absolute', alignItems: 'center', justifyContent: 'center', gap: 2, padding: 6, borderRadius: 16, borderWidth: 1.5, borderColor: color.marigold },
  tool: { minHeight: 44, minWidth: 96, paddingHorizontal: 18 },
  guide: { textAlign: 'center', fontSize: 15 },
});
