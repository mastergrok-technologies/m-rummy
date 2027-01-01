import { useRef, useState } from 'react';
import { gameKey, games } from '../../../public/ui/games/catalog.js';
import { settings } from '../settings.js';
import { inviteCode } from '../../../public/ui/invite.js';
import { Button, Choice, Input, Sheet, Text } from '../ui.js';
import { PickFriends } from '../social/InviteFriends.js';
import { deals, fromKey, modeDescription, modeKey, modes, seatChoices, valueChoices, valueText } from '../modes.js';

const SITE = process.env.EXPO_PUBLIC_SERVER || 'https://m.trecx.us';
/** Create table for the game chosen on the Play tab. */
export function CreateTable(props) { const kind = gameKey(settings().game); return kind === 'rummy' ? <CreateRummy {...props} /> : <CreateGame {...props} kind={kind} />; }
/** Games besides rummy need only friends and perhaps a password; the host starts when they are there. */
function CreateGame({ game, kind, onClose }) {
  const [needsKey, setNeedsKey] = useState(false), [picked, setPicked] = useState([]), form = useRef({ password: '', accessKey: '' });
  const create = async () => { const result = await game.create({ game: kind, ...(picked.length && { invite: picked }), password: form.current.password, ...(form.current.accessKey && { accessKey: form.current.accessKey }) }); if (result === 'made') onClose(); else if (result === 'key') setNeedsKey(true); };
  return <Sheet title={`${games[kind].name} table`} onClose={onClose} footer={<Button title="Create table" busy={game.busy} onPress={create} />}>
    <Text soft>{games[kind].players}. You start the game when everyone is here.</Text>
    <Text strong>Invite friends (optional)</Text><PickFriends game={game} picked={picked} onChange={setPicked} />
    <Secrets form={form} needsKey={needsKey} />
  </Sheet>;
}
function Secrets({ form, needsKey }) {
  return <><Text strong>Table password (optional)</Text>
    <Input accessibilityLabel="Table password, optional" secureTextEntry autoCapitalize="none" maxLength={64} onChangeText={text => { form.current.password = text; }} />
    <Text soft>Friends you invite from the app don’t need it.</Text>
    {needsKey && <><Text strong>Host access code</Text><Input accessibilityLabel="Host access code" secureTextEntry autoCapitalize="none" onChangeText={text => { form.current.accessKey = text; }} /></>}</>;
}
function CreateRummy({ game, onClose }) {
  const [mode, setMode] = useState({ mode: 'points', target: 0 }), [seats, setSeats] = useState(2), [value, setValue] = useState(1), [needsKey, setNeedsKey] = useState(false), [picked, setPicked] = useState([]), form = useRef({ password: '', accessKey: '' });
  const create = async () => { const result = await game.create({ ...mode, seats, value, ...(picked.length && { invite: picked }), password: form.current.password, ...(form.current.accessKey && { accessKey: form.current.accessKey }) }); if (result === 'made') onClose(); else if (result === 'key') setNeedsKey(true); };
  const pick = names => { setPicked(names); if (seats < names.length + 1) setSeats(names.length + 1); }; // Everyone you ask needs a seat.
  return <Sheet title="Create a table" onClose={onClose} footer={<Button title="Create table" busy={game.busy} onPress={create} />}>
    <Choice label="Game" choices={modes} value={modeKey(mode)} onChange={key => setMode(fromKey(key, mode))} />
    {mode.mode === 'deals' && <Choice label="Number of deals" choices={deals} value={mode.target} onChange={target => setMode({ mode: 'deals', target })} />}
    <Text soft>{modeDescription(mode.mode, mode.target)}</Text>
    <Text strong>How many players, with you?</Text>
    <Choice label="Number of players" choices={seatChoices} value={seats} onChange={setSeats} />
    <Text soft>The cards are dealt when everyone has joined. No bots.</Text>
    <Text strong>Invite friends (optional)</Text>
    <PickFriends game={game} picked={picked} onChange={pick} />
    <Text strong>Points value</Text>
    <Choice label="Points value" choices={valueChoices} value={value} onChange={setValue} />
    <Text soft>{valueText(value)}</Text>
    <Secrets form={form} needsKey={needsKey} />
  </Sheet>;
}
export function JoinTable({ game, onClose }) {
  const [code, setCode] = useState(''), password = useRef('');
  return <Sheet title="Join a table" onClose={onClose} footer={<Button title="Join table" disabled={!code} busy={game.busy} onPress={async () => { if (await game.join(code, { password: password.current })) onClose(); }} />}>
    <Text strong>Table code or invite link</Text>
    <Input testID="code" accessibilityLabel="Table code or invite link" placeholder="5 digits" autoFocus autoCapitalize="none" onChangeText={text => setCode(inviteCode(text, SITE))} />
    <Text strong>Table password, if it has one</Text>
    <Input testID="table-password" accessibilityLabel="Table password, if it has one" secureTextEntry autoCapitalize="none" onChangeText={text => { password.current = text; }} />
  </Sheet>;
}
