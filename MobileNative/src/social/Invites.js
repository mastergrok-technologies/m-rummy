import { StyleSheet, View } from 'react-native';
import { Button, Text, useNow } from '../ui.js';
import { modeLabel } from '../modes.js';
import { color } from '../theme.js';
import { liveInvites } from './counts.js';
/** Friends asking you to their table. An invite replaces the table's password and lasts 15 minutes. */
export function Invites({ game, invites, onChange }) {
  const now = useNow(15000), live = liveInvites(invites, now + game.clockOffset);
  return live.map(invite => <View key={invite.id} style={styles.invite}><View><Text strong style={{ fontSize: 16 }}>{invite.fromName} invited you to play {modeLabel(invite.mode, invite.target)}</Text><Text soft>Ends in {Math.max(1, Math.ceil((invite.expiresAt - now - game.clockOffset) / 60000))} min</Text></View>
    <View style={styles.actions}><Button small style={{ flex: 1 }} title="Join" label={`Join ${invite.fromName}’s table`} busy={game.busy} onPress={() => game.join(invite.code, { invite: invite.id })} /><Button small style={{ flex: 1 }} kind="secondary" title="Not now" disabled={game.busy} onPress={() => (onChange || game.changeFriends)('dismiss', { invite: invite.id })} /></View></View>);
}
const styles = StyleSheet.create({ invite: { gap: 12, padding: 16, borderRadius: 16, backgroundColor: color.raised, borderWidth: 1.5, borderColor: color.marigold }, actions: { flexDirection: 'row', gap: 10 } });
