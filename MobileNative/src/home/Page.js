import { KeyboardAvoidingView, RefreshControl, ScrollView, View } from 'react-native';
import { useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { color } from '../theme.js';
/** A scrolling page with the phone's own pull-to-refresh. */
export function Page({ children, onRefresh }) {
  const insets = useSafeAreaInsets(), [refreshing, setRefreshing] = useState(false);
  const refresh = async () => { setRefreshing(true); try { await onRefresh(); } finally { setRefreshing(false); } };
  return <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}><ScrollView keyboardShouldPersistTaps="handled" refreshControl={onRefresh && <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={color.marigold} colors={[color.night]} />}
    contentContainerStyle={{ paddingTop: insets.top + 14, paddingBottom: 28, paddingLeft: insets.left + 18, paddingRight: insets.right + 18 }}><View style={{ width: '100%', maxWidth: 560, alignSelf: 'center', gap: 24 }}>{children}</View></ScrollView></KeyboardAvoidingView>;
}
