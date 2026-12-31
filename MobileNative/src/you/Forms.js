import { useRef, useState } from 'react';
import { View } from 'react-native';
import { newId } from '../client.js';
import { Button, Choice, Input, Sheet, Switch, Text } from '../ui.js';
import { passwordIssue } from './words.js';
import { color } from '../theme.js';

export function ChangeUsername({ game, onClose }) {
  const form = useRef({ username: game.account?.username || '', password: '' }), [problem, setProblem] = useState('');
  const save = async () => {
    const username = form.current.username.trim(), issue = !/^[a-z0-9_]{3,24}$/i.test(username) ? 'Your username is 3–24 letters, numbers or underscores.' : !form.current.password ? 'Enter your password to confirm it’s you.' : '';
    setProblem(issue); if (!issue && await game.changeUsername(username, form.current.password)) onClose();
  };
  return <Sheet title="Change username" onClose={onClose} footer={<Button title="Save username" busy={game.busy} onPress={save} />}>
    <Text soft>Use it the next time you sign in, here and on the website. Your name, points and friends stay the same.</Text>
    <Text strong>New username</Text><Input testID="new-username" accessibilityLabel="New username" defaultValue={form.current.username} autoCapitalize="none" maxLength={24} onChangeText={text => { form.current.username = text; }} />
    <Text strong>Your password</Text><Input testID="confirm-password" accessibilityLabel="Your password" secureTextEntry autoCapitalize="none" autoComplete="current-password" maxLength={128} onChangeText={text => { form.current.password = text; }} onSubmitEditing={save} />
    {!!problem && <Text accessibilityLiveRegion="polite" style={{ color: color.danger }}>{problem}</Text>}
  </Sheet>;
}
export function ChangePassword({ game, onClose }) {
  const form = useRef({ current: '', next: '', again: '' }), [problem, setProblem] = useState(''), [visible, setVisible] = useState(false);
  const save = async () => {
    const { current, next, again } = form.current, issue = passwordIssue(current, next, again);
    setProblem(issue); if (!issue && await game.changePassword(current, next)) onClose();
  };
  const field = (key, label, autoComplete) => <><Text strong>{label}</Text><Input testID={`password-${key}`} accessibilityLabel={label} secureTextEntry={!visible} autoCapitalize="none" autoComplete={autoComplete} maxLength={128} onChangeText={text => { form.current[key] = text; }} onSubmitEditing={key === 'again' ? save : undefined} /></>;
  return <Sheet title="Change password" onClose={onClose} footer={<Button title="Save password" busy={game.busy} onPress={save} />}>
    <Text soft>You stay signed in here. Every other phone or browser is signed out.</Text>
    {field('current', 'Current password', 'current-password')}{field('next', 'New password', 'new-password')}
    <Text soft style={{ fontSize: 13 }}>At least 10 characters.</Text>
    {field('again', 'New password again', 'new-password')}
    <Switch title="Show passwords" value={visible} onChange={setVisible} />
    {!!problem && <Text accessibilityLiveRegion="polite" style={{ color: color.danger }}>{problem}</Text>}
  </Sheet>;
}
export function DeleteAccount({ game, onClose }) {
  const password = useRef(''), [sure, setSure] = useState(false), [problem, setProblem] = useState('');
  const remove = async () => {
    setProblem(password.current ? '' : 'Enter your password to confirm it’s you.');
    if (password.current) await game.deleteAccount(password.current); // The start screen replaces this sheet.
  };
  return <Sheet title="Delete account" onClose={onClose} footer={<Button kind="secondary" title="Delete account" busy={game.busy} disabled={!sure} onPress={remove} style={{ borderColor: color.danger }} />}>
    <Text>This deletes <Text strong>@{game.account?.username}</Text> for good, here and on the website. It cannot be undone.</Text>
    <Text soft>Your points, history, stats, badges, friends and feedback are deleted. Rounds you already played stay in the other players’ history, with your player name.{game.tables.length ? ' You leave your table now.' : ''}</Text>
    <Text strong>Your password</Text><Input testID="delete-password" accessibilityLabel="Your password" secureTextEntry autoCapitalize="none" autoComplete="current-password" maxLength={128} onChangeText={text => { password.current = text; }} />
    <Switch title="Yes, delete my account" value={sure} onChange={setSure} />
    {!!problem && <Text accessibilityLiveRegion="polite" style={{ color: color.danger }}>{problem}</Text>}
  </Sheet>;
}
const kinds = [['idea', 'Idea'], ['issue', 'Problem'], ['other', 'Other']];
export function Feedback({ game, onClose }) {
  // One reference per message, so sending it again after a lost reply never makes a second copy.
  const [category, setCategory] = useState('idea'), [message, setMessage] = useState(''), id = useRef(newId());
  const change = set => value => { id.current = newId(); set(value); };
  const send = async () => { if (await game.sendFeedback({ id: id.current, category, message: message.trim() })) onClose(); };
  return <Sheet title="Send feedback" onClose={onClose} footer={<Button title="Send" busy={game.busy} disabled={!message.trim()} onPress={send} />}>
    <Text soft>Your host can read this. Don’t include passwords.</Text>
    <Choice label="About" choices={kinds} value={category} onChange={change(setCategory)} />
    <Input testID="feedback" accessibilityLabel="Your message" multiline autoCorrect maxLength={1000} placeholder="What should we fix or add?" onChangeText={change(setMessage)} style={{ minHeight: 140, paddingTop: 14, textAlignVertical: 'top' }} />
    <View style={{ alignItems: 'flex-end' }}><Text soft style={{ fontSize: 13 }}>{message.length} of 1000</Text></View>
  </Sheet>;
}
