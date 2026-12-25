import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Button, number, Text } from '../ui.js';
import { color } from '../theme.js';

/** Reads one page from the server each time `key` changes; an answer to an older question is ignored. */
export function useLoaded(key, read) {
  const [state, setState] = useState({}), asked = useRef(0), latest = useRef(read); latest.current = read;
  const load = useCallback(async () => {
    const turn = ++asked.current; setState({});
    const next = await latest.current().then(data => ({ data }), error => ({ error: error.message }));
    if (turn === asked.current) setState(next);
  }, []);
  useEffect(() => { load(); return () => { asked.current++; }; }, [key, load]);
  return { ...state, load };
}
/** The page once it has arrived; until then a spinner, or what went wrong with a way to try again. */
export function Loaded({ page, children }) {
  if (page.data) return children(page.data);
  if (!page.error) return <ActivityIndicator accessibilityLabel="Loading" color={color.marigold} style={{ marginVertical: 40 }} />;
  return <View accessibilityLiveRegion="polite" style={{ gap: 12 }}><Text>{page.error}</Text><Button kind="secondary" title="Try again" onPress={page.load} /></View>;
}
/** Twenty at a time, newest first. */
export function Pager({ offset, shown, total, onMove }) {
  if (total <= 20) return null;
  return <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
    <Button small kind="secondary" title="Newer" disabled={!offset} onPress={() => onMove(Math.max(0, offset - 20))} />
    <Text soft>{number(offset + 1)}–{number(offset + shown)} of {number(total)}</Text>
    <Button small kind="secondary" title="Older" disabled={offset + 20 >= total} onPress={() => onMove(offset + 20)} /></View>;
}
/** Play points gained or paid. */
export function Amount({ value }) {
  const amount = Number(value) || 0;
  return <Text strong accessibilityLabel={`${amount < 0 ? 'Paid' : 'Gained'} ${number(Math.abs(amount))} play points`} style={{ fontSize: 16, fontVariant: ['tabular-nums'], color: amount > 0 ? color.good : amount < 0 ? color.danger : color.muted }}>{amount > 0 ? '+' : amount < 0 ? '−' : ''}{number(Math.abs(amount))}</Text>;
}
