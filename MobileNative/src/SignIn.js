import { useRef, useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Text } from './ui.js';
import { color, font } from './theme.js';

export function SignIn({ game }) {
  const insets = useSafeAreaInsets(), [create, setCreate] = useState(false), [form, setForm] = useState({ name: '', username: '', password: '' }), [visible, setVisible] = useState(false), [problem, setProblem] = useState('');
  const username = useRef(null), password = useRef(null);
  const submit = () => {
    const issue = create && form.name.trim().length < 2 ? 'Enter your name, at least 2 characters.' : !/^[a-z0-9_]{3,24}$/i.test(form.username.trim()) ? 'Your username is 3–24 letters, numbers or underscores.' : form.password.length < 10 ? 'Your password has at least 10 characters.' : '';
    setProblem(issue); if (!issue) game.signIn(create, { ...form, username: form.username.trim() });
  };
  const field = (key, label, props) => <View style={{ gap: 6 }}><Text strong nativeID={`${key}-label`} style={{ fontSize: 14 }}>{label}</Text>
    <TextInput testID={key} accessibilityLabelledBy={`${key}-label`} accessibilityLabel={label} defaultValue={form[key]} onChangeText={text => setForm(old => ({ ...old, [key]: text }))} style={styles.input} selectionColor={color.marigold} submitBehavior="submit" {...props} /></View>;
  return <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.page, { paddingTop: insets.top + 40, paddingBottom: insets.bottom + 24 }]}><View style={styles.form}>
    <Text display style={styles.title}>M Rummy</Text>
    <Text style={{ color: color.muted }}>{create ? 'Create an account to sit down with your friends.' : 'Sign in with the account you use on the website.'}</Text>
    {create && field('name', 'Your name', { autoComplete: 'name', maxLength: 24, returnKeyType: 'next', onSubmitEditing: () => username.current?.focus() })}
    {field('username', 'Username', { ref: username, autoCapitalize: 'none', autoCorrect: false, autoComplete: 'username', maxLength: 24, returnKeyType: 'next', onSubmitEditing: () => password.current?.focus() })}
    {field('password', 'Password', { ref: password, secureTextEntry: !visible, autoCapitalize: 'none', autoCorrect: false, autoComplete: create ? 'new-password' : 'current-password', maxLength: 128, returnKeyType: 'go', submitBehavior: 'blurAndSubmit', onSubmitEditing: submit })}
    <Pressable accessibilityRole="button" onPress={() => setVisible(!visible)} hitSlop={10} style={{ alignSelf: 'flex-start' }}><Text style={{ color: color.muted }}>{visible ? 'Hide password' : 'Show password'}</Text></Pressable>
    {!!problem && <Text accessibilityLiveRegion="polite" style={{ color: color.danger }}>{problem}</Text>}
    <Button title={create ? 'Create account' : 'Sign in'} busy={game.busy} onPress={submit} />
    <Button kind="plain" title={create ? 'I already have an account' : 'Create an account'} onPress={() => { setCreate(!create); setProblem(''); }} />
  </View></ScrollView></KeyboardAvoidingView>;
}
const styles = StyleSheet.create({
  page: { flexGrow: 1, paddingHorizontal: 24 }, form: { width: '100%', maxWidth: 420, alignSelf: 'center', gap: 16 },
  title: { fontSize: 44, lineHeight: 54 },
  input: { minHeight: 50, borderRadius: 12, paddingHorizontal: 14, backgroundColor: color.surface, borderWidth: 1, borderColor: color.line, color: color.text, fontFamily: font.body, fontSize: 17 },
});
