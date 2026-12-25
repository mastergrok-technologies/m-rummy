import { View } from 'react-native';
import { Button, IconButton, Text } from '../ui.js';
import { color } from '../theme.js';

/** This table's call as a player sees it: joined or not, how many are in it. */
export function callAt({ room, call }) {
  const here = call?.code === room.code, live = here && call.inCall;
  return { live, joining: here && call.joining, muted: live && call.muted, failed: live ? call.failed.size : 0, count: live ? call.members.size : room.voice?.length || 0, offered: live || !!room.voiceEnabled };
}
/** 'muted', 'talking', 'in' or nothing, for the mark on a player's seat. Only people in the call can tell who is talking. */
export function voiceMark({ room, call }, id) {
  const member = room.voice?.find(one => one.id === id);
  return member && (member.muted ? 'muted' : call?.code === room.code && call.talking.has(String(id)) ? 'talking' : 'in');
}

/** One tap joins; after that it mutes and unmutes. */
export function VoiceButton({ game }) {
  const { live, joining, muted, offered } = callAt(game);
  if (!offered) return null;
  return <IconButton icon={muted ? 'micOff' : 'mic'} label={joining ? 'Joining voice' : !live ? 'Join voice' : muted ? 'Unmute' : 'Mute'} tint={live && !muted ? color.onMarigold : undefined} style={live && !muted && { backgroundColor: color.marigold }} onPress={live ? game.muteVoice : game.joinVoice} />;
}
/** At a friends table everyone stays in the call, so there is only Mute. */
export function VoiceBar({ game }) {
  const { live, joining, muted, count, failed, offered } = callAt(game);
  if (!offered) return null;
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
    <View style={{ flexGrow: 1, flexBasis: 120 }}><Text strong style={{ fontSize: 18 }}>Voice</Text><Text soft>{count ? `${count} in the call` : 'Nobody is in the call yet'}{failed ? `, ${failed} can’t connect` : ''}</Text></View>
    {live ? <><Button small kind="secondary" title={muted ? 'Unmute' : 'Mute'} onPress={game.muteVoice} />{!game.room.seats && <Button small kind="plain" title="Leave voice" onPress={game.leaveVoice} />}</>
      : <Button small kind="secondary" title="Join voice" busy={joining} onPress={game.joinVoice} />}
  </View>;
}
