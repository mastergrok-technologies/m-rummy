import { Share } from 'react-native';
import { gameName } from '../../../public/ui/games/catalog.js';
import { Button, Sheet, Text } from '../ui.js';
import { InviteFriends } from './InviteFriends.js';

const SITE = process.env.EXPO_PUBLIC_SERVER || 'https://m.trecx.us';
export const shareTable = room => Share.share({ message: `Join my ${gameName(room) || 'rummy'} table on M Rummy: ${SITE}/?room=${room.code}\nTable code: ${room.code}` }).catch(() => { /* Closed without sharing. */ });
/** Friends in one tap, anyone else by link or code. */
export function InviteSheet({ game, onClose }) {
  const { room } = game;
  return <Sheet title="Invite" onClose={onClose} footer={<Button title="Share invite link" onPress={() => shareTable(room)} />}>
    <Text selectable>Table code: <Text strong style={{ fontSize: 17, letterSpacing: 1 }}>{room.code}</Text></Text>
    {room.hasPassword && <Text soft>This table has a password. Send it separately to anyone using the link; friends invited below don’t need it.</Text>}
    <InviteFriends game={game} />
  </Sheet>;
}
