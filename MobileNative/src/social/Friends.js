import { useEffect, useRef, useState } from 'react';
import { Share, StyleSheet, View } from 'react-native';
import { useFriends } from '../useFriends.js';
import { Avatar, Button, Input, Text } from '../ui.js';
import { color } from '../theme.js';
import { Page } from '../home/Page.js';
import { Invites } from './Invites.js';
import { presenceName } from './counts.js';

export function Person({ person, children }) {
  return <View style={styles.person}><View><Avatar person={person} size={44} />{person.presence && <View style={[styles.dot, { backgroundColor: person.presence === 'online' ? '#3cc28a' : person.presence === 'away' ? color.marigold : color.line }]} />}</View>
    <View style={{ flex: 1 }}><Text strong numberOfLines={1} style={{ fontSize: 16 }}>{person.name}</Text>{!!person.username && <Text soft numberOfLines={1} style={{ fontSize: 13 }}>{person.presence ? `${presenceName(person.presence)}, ` : ''}@{person.username}</Text>}</View>{children}</View>;
}
/** Removing takes two taps; the second must come soon. */
function Remove({ friend, busy, onRemove }) {
  const [sure, setSure] = useState(false);
  useEffect(() => { if (!sure) return; const timer = setTimeout(() => setSure(false), 4000); return () => clearTimeout(timer); }, [sure]);
  return <Button small kind={sure ? 'secondary' : 'plain'} title={sure ? 'Really remove?' : 'Remove'} label={`${sure ? 'Really remove' : 'Remove'} ${friend.name}`} disabled={busy} onPress={() => sure ? onRemove() : setSure(true)} />;
}
export function Friends({ game }) {
  const { status, data, error, load, change } = useFriends(game), name = useRef(''), input = useRef(null), { busy } = game, me = game.account?.username;
  const add = async () => {
    const username = name.current.trim();
    if (!/^@?[a-z0-9_]{3,24}$/i.test(username)) return game.say('Enter your friend’s username: 3–24 letters, numbers or underscores.', true);
    if (await change('request', { username })) { input.current?.clear(); name.current = ''; game.say('Request sent. You’ll be friends when they accept.'); }
  };
  const ask = async person => { if (await change('request', { player: person.key })) game.say('Request sent. You’ll be friends when they accept.'); };
  const friends = data?.friends || [], online = friends.filter(friend => friend.presence === 'online').length;
  return <Page onRefresh={load}>
    <View><Text display style={{ fontSize: 30, lineHeight: 40 }}>Friends</Text>{!!friends.length && <Text soft>{online ? `${online} online now` : 'Nobody online right now'}</Text>}</View>
    <Invites game={game} invites={data?.invites || game.account?.social?.invites} onChange={change} />
    {!!data?.requests.length && <View style={styles.list}><Text strong style={styles.heading}>Friend requests</Text>{data.requests.map(person => <View key={person.username} style={{ gap: 8 }}><Person person={person} /><View style={{ flexDirection: 'row', gap: 10 }}><Button small style={{ flex: 1 }} title="Accept" label={`Accept ${person.name}`} disabled={busy} onPress={() => change('accept', { username: person.username })} /><Button small style={{ flex: 1 }} kind="secondary" title="Decline" label={`Decline ${person.name}`} disabled={busy} onPress={() => change('decline', { username: person.username })} /></View></View>)}</View>}
    <View style={{ gap: 10 }}><Text strong style={styles.heading}>Add a friend</Text><View style={{ flexDirection: 'row', gap: 10 }}><Input ref={input} testID="friend-username" accessibilityLabel="Your friend’s username" placeholder="Their username" autoCapitalize="none" maxLength={25} returnKeyType="send" onSubmitEditing={add} onChangeText={text => { name.current = text; }} style={{ flex: 1 }} /><Button title="Send" label="Send friend request" busy={busy} onPress={add} /></View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Text soft style={{ flex: 1 }}>Yours is @{me}</Text><Button small kind="plain" title="Share it" label="Share your username" onPress={() => Share.share({ message: `Add me on M Rummy: @${me}` }).catch(() => { /* Closed without sharing. */ })} /></View></View>
    <View style={styles.list}>{!!friends.length && <Text strong style={styles.heading}>Your friends</Text>}
      {friends.map(friend => <Person key={friend.username} person={friend}><Remove friend={friend} busy={busy} onRemove={() => change('remove', { username: friend.username })} /></Person>)}
      {status === 'loading' && <Text soft>Loading your friends…</Text>}
      {status === 'error' && <View style={{ gap: 10 }}><Text style={{ color: color.danger }}>{error}</Text><Button kind="secondary" title="Try again" onPress={load} /></View>}
      {status === 'ready' && !friends.length && <Text>No friends yet. When someone accepts your request, you’ll see when they’re online and can invite them to your table.</Text>}</View>
    {!!data?.people?.length && <View style={styles.list}><Text strong style={styles.heading}>Players</Text>
      {data.people.map(person => <Person key={person.key} person={person}>{person.asked ? <Text soft>Request sent</Text> : <Button small kind="secondary" title="Add" label={`Add ${person.name}`} disabled={busy} onPress={() => ask(person)} />}</Person>)}</View>}
  </Page>;
}
const styles = StyleSheet.create({
  heading: { fontSize: 18 }, list: { gap: 14 }, person: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 50 },
  dot: { position: 'absolute', right: -1, bottom: -1, width: 14, height: 14, borderRadius: 7, borderWidth: 2.5, borderColor: color.night },
});
