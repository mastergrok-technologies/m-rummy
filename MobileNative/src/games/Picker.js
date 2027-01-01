import { Pressable, StyleSheet, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { botCount as countFor, botCounts, games, rummy } from '../../../public/ui/games/catalog.js';
import { botLevels } from '../modes.js';
import { saveSettings, useSettings } from '../settings.js';
import { Button, Choice, number, Text } from '../ui.js';
import { color } from '../theme.js';

/** All the games, rummy first. The choice is kept on this phone. */
export function GamePicker({ chosen }) {
  return <View style={{ gap: 10 }}><Text strong style={{ fontSize: 18 }}>Choose a game</Text>
    <View accessibilityRole="radiogroup" accessibilityLabel="Game" style={styles.tiles}>{[rummy, ...Object.values(games)].map(({ key, name, players, icon }) => {
      const on = key === chosen;
      return <Pressable key={key} testID={`game-${key}`} accessibilityRole="radio" accessibilityLabel={`${name}, ${players}`} accessibilityState={{ checked: on }} onPress={() => saveSettings({ game: key })} style={({ pressed }) => [styles.tile, on && styles.on, pressed && { opacity: 0.8 }]}>
        <SvgXml xml={icon} width={46} height={46} /><Text strong numberOfLines={1} style={styles.name}>{name}</Text><Text maxFontSizeMultiplier={1.1} style={styles.players}>{players}</Text></Pressable>;
    })}</View></View>;
}
/** The Play tab for a game besides rummy. */
export function GameHome({ game, kind, full, children }) {
  const { botLevel, botCount } = useSettings(), info = games[kind], bots = countFor(info, botCount), mine = { played: 0, won: 0, drawn: 0, ...game.account?.games?.[kind] };
  return <>
    <View style={styles.felt}><Text display style={{ fontSize: 30, lineHeight: 40 }}>{info.name}</Text><Text style={styles.onFelt}>{info.lead}</Text>
      {info.noBots ? <Text style={styles.onFelt}>For people only. Create a table below and share its code.</Text> : <><Choice label="Bot level" choices={botLevels} value={botLevel} onChange={level => saveSettings({ botLevel: level })} />
      {info.manyBots && <Choice label="Number of bots" choices={botCounts(info).map(count => [count, count === 1 ? '1 bot' : `${count} bots`])} value={bots} onChange={count => saveSettings({ botCount: count })} />}
      <Button title={info.manyBots ? 'Play against bots' : 'Play against a bot'} busy={game.busy} disabled={full} onPress={() => game.playBot(kind, botLevel, info.manyBots ? bots : 1)} /></>}
      {full && <Text style={styles.onFelt}>You’re still at a table. Open it under Tables and leave it before you start another game.</Text>}</View>
    {children}
    <View style={styles.record}>{[['Played', mine.played], ['Won', mine.won], ...(info.noDraws ? [] : [['Drawn', mine.drawn]])].map(([label, value]) => <View key={label} style={{ flex: 1 }}><Text strong style={{ fontSize: 21 }}>{number(value)}</Text><Text soft>{label}</Text></View>)}</View>
    <Text soft style={{ textAlign: 'center', fontSize: 13 }}>{info.points || 'Just for fun: no play points.'}{info.noBots ? '' : ' Games with bots are not counted.'}</Text>
  </>;
}
const styles = StyleSheet.create({
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 }, tile: { flexBasis: '30%', maxWidth: '48%', flexGrow: 1, alignItems: 'center', gap: 2, paddingVertical: 12, paddingHorizontal: 6, borderRadius: 14, backgroundColor: color.card, borderWidth: 3, borderColor: color.card }, on: { borderColor: color.marigold },
  name: { color: color.black, fontSize: 15 }, players: { color: '#4b5280', fontSize: 12 },
  felt: { gap: 12, padding: 18, borderRadius: 22, backgroundColor: color.felt, borderWidth: 1.5, borderColor: color.brass }, onFelt: { color: '#dcefe6' },
  record: { flexDirection: 'row', paddingTop: 18, borderTopWidth: 1, borderColor: color.line },
});
