import { Pressable, StyleSheet, View } from 'react-native';
import { Invites } from '../social/Invites.js';
import { Avatar, Button, Choice, number, Text } from '../ui.js';
import { botLevels, fromKey, modeDescription, modeKey, modes } from '../modes.js';
import { saveSettings, useSettings } from '../settings.js';
import { color } from '../theme.js';
import { CardFace } from '../table/CardFace.js';
import { gameKey } from '../../../public/ui/games/catalog.js';
import { GameHome, GamePicker } from '../games/Picker.js';
import { Page } from './Page.js';
import { TableRow } from './Tables.js';

const fan = [{ suit: 'S', rank: 1 }, { suit: 'H', rank: 13 }, { suit: 'C', rank: 12 }];
export function Play({ game, onTab, onCreate, onJoin }) {
  const choice = useSettings(), { account, tables, busy } = game, full = tables.length >= game.tableLimit, turn = tables.find(table => table.yourTurn), kind = gameKey(choice.game);
  // Quick Play deals two rounds; a private Deals table can be longer.
  const pick = key => saveSettings(key === 'deals' ? { mode: 'deals', target: 2 } : fromKey(key));
  const friends = <View style={{ gap: 10 }}><Text strong style={styles.heading}>Play with friends</Text>
      <View style={{ flexDirection: 'row', gap: 10 }}><Button style={{ flex: 1 }} kind="secondary" title="Create table" disabled={full} onPress={onCreate} /><Button style={{ flex: 1 }} kind="secondary" title="Join with code" disabled={full} onPress={onJoin} /></View></View>;
  return <Page>
    <View style={styles.head}><Pressable accessibilityRole="button" accessibilityLabel="Your profile" onPress={() => onTab('you')}><Avatar person={account} size={48} /></Pressable>
      <View style={{ flex: 1 }}><Text display numberOfLines={1} style={{ fontSize: 26, lineHeight: 34 }}>{account?.name}</Text><Text soft>{number(account?.points)} play points</Text></View></View>
    <Notice notice={game.notice} />
    <Invites game={game} invites={account?.social?.invites} />
    {turn && <TableRow table={turn} index={tables.indexOf(turn)} onOpen={() => game.enter(turn.code)} />}
    <GamePicker chosen={kind} />
    {kind !== 'rummy' ? <GameHome game={game} kind={kind} full={full}>{friends}</GameHome> : <>
    <View style={styles.felt}>
      <View accessible={false} style={styles.fan}>{fan.map((card, i) => <View key={i} style={{ marginLeft: i ? -26 : 0, transform: [{ rotate: `${(i - 1) * 11}deg` }, { translateY: i === 1 ? -5 : 3 }] }}><CardFace card={card} width={50} height={71} /></View>)}</View>
      <Text display style={{ fontSize: 30, lineHeight: 40 }}>Quick Play</Text><Text style={[styles.onFelt, { marginRight: 125 }]}>Play with anyone online. Bots fill the empty seats.</Text>
      <Choice label="Game" choices={modes} value={modeKey(choice)} onChange={pick} />
      <Text style={[styles.onFelt, { fontSize: 13.5 }]}>{modeDescription(choice.mode, choice.target)}</Text>
      <Button title="Play now" busy={busy} disabled={full} onPress={() => game.quickPlay(choice.mode, choice.target)} />
      {full && <Text style={styles.onFelt}>You’re still at a table. Open it under Tables and leave it before you start another game.</Text>}
    </View>
    {friends}
    <View style={{ gap: 10 }}><Text strong style={styles.heading}>Practise against a bot</Text>
      <Choice label="Bot level" choices={botLevels} value={choice.botLevel} onChange={botLevel => saveSettings({ botLevel })} />
      <Text soft>Losing to a bot costs play points. Beating one pays nothing.</Text>
      <Button kind="secondary" title="Deal the cards" busy={busy} disabled={full} onPress={() => game.practice(choice.botLevel, 'points', 0)} /></View>
    <View style={styles.record}>{[['Wins', account?.wins], ['Rounds', account?.roundsPlayed], ['Points', account?.points]].map(([label, value]) => <View key={label} style={{ flex: 1 }}><Text strong style={{ fontSize: 21 }}>{number(value)}</Text><Text soft>{label}</Text></View>)}</View>
    <Text soft style={{ textAlign: 'center', fontSize: 13 }}>Free to play. Points have no cash value.</Text>
    </>}
    <Bonus game={game} bonus={account?.bonus} />
  </Page>;
}
/** A message to every player from the admin page, until this phone's player closes it. */
function Notice({ notice }) {
  const { notice: closed } = useSettings();
  if (!notice || notice.id === closed) return null;
  return <View accessibilityLiveRegion="polite" style={styles.notice}><Text strong style={{ fontSize: 16 }}>{notice.title}</Text><Text>{notice.body}</Text><Button small kind="secondary" style={{ alignSelf: 'flex-start' }} title="Got it" label="Close this message" onPress={() => saveSettings({ notice: notice.id })} /></View>;
}
function Bonus({ game, bonus }) {
  if (!bonus) return null;
  const cap = bonus.capDay || 7, filled = Math.min(bonus.streak, cap), today = bonus.available ? Math.min(bonus.day, cap) : 0;
  return <View style={{ gap: 12 }}><View style={styles.head}><Text strong style={[styles.heading, { flex: 1 }]}>Daily bonus</Text><Text soft>{bonus.streak ? `${bonus.streak}-day streak` : 'Start a streak today'}</Text></View>
    <View accessible accessibilityLabel={`${bonus.streak} days in a row. The bonus grows until day ${cap}.`} style={{ flexDirection: 'row', gap: 6 }}>{Array.from({ length: cap }, (_, i) => <View key={i} style={[styles.day, i < filled && { backgroundColor: color.felt, borderColor: color.felt }, i + 1 === today && { borderColor: color.marigold }]}><Text strong maxFontSizeMultiplier={1} style={{ fontSize: 13 }}>{i + 1}</Text></View>)}</View>
    {bonus.available ? <Button title={`Claim ${number(bonus.amount)} points`} busy={game.busy} onPress={game.claimBonus} /> : <Text soft>{number(bonus.amount)} claimed today. Come back tomorrow for {number(bonus.nextAmount)}.</Text>}</View>;
}
const styles = StyleSheet.create({
  notice: { gap: 10, padding: 16, borderRadius: 16, backgroundColor: color.raised },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 }, heading: { fontSize: 18 },
  felt: { gap: 12, padding: 18, borderRadius: 22, backgroundColor: color.felt, borderWidth: 1.5, borderColor: color.brass }, fan: { position: 'absolute', right: 20, top: 16, flexDirection: 'row' }, onFelt: { color: '#dcefe6', maxWidth: 420 },
  day: { flex: 1, height: 36, borderRadius: 9, borderWidth: 1.5, borderColor: color.line, alignItems: 'center', justifyContent: 'center' }, record: { flexDirection: 'row', paddingTop: 18, borderTopWidth: 1, borderColor: color.line },
});
