import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import * as ScreenOrientation from 'expo-screen-orientation';
import { useFonts } from 'expo-font';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Onest_500Medium } from '@expo-google-fonts/onest/500Medium';
import { Onest_700Bold } from '@expo-google-fonts/onest/700Bold';
import { RozhaOne_400Regular } from '@expo-google-fonts/rozha-one/400Regular';
import { useAlerts } from './src/alerts.js';
import { useGame } from './src/useGame.js';
import { SignIn } from './src/SignIn.js';
import { Home } from './src/home/Home.js';
import { GameTable } from './src/games/GameTable.js';
import { InvitePopup } from './src/social/InvitePopup.js';
import { Table } from './src/table/Table.js';
import { WaitingRoom } from './src/table/WaitingRoom.js';
import { Button, Text, Toast } from './src/ui.js';
import { color } from './src/theme.js';

SplashScreen.preventAutoHideAsync();

function Game() {
  const game = useGame(), insets = useSafeAreaInsets(), atTable = !!game.room && !game.room.kind && game.room.status !== 'lobby', [tab, setTab] = useState('play');
  useAlerts(game);
  // The rummy table turns the phone sideways by itself, and back again when you leave it.
  useEffect(() => { ScreenOrientation.lockAsync(atTable ? ScreenOrientation.OrientationLock.LANDSCAPE : ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => { /* Tablets may choose for themselves. */ }); }, [atTable]);
  useEffect(() => { if (game.phase !== 'loading') SplashScreen.hideAsync(); }, [game.phase]);
  return <View style={{ flex: 1, backgroundColor: color.night }}>
    <StatusBar style="light" hidden={atTable} />
    {game.phase === 'loading' ? <ActivityIndicator style={{ flex: 1 }} color={color.marigold} size="large" />
      : game.phase === 'offline' ? <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 18 }}><Text display style={{ fontSize: 30, lineHeight: 40 }}>You’re offline</Text><Text style={{ textAlign: 'center' }}>M Rummy needs the internet to reach your table.</Text><Button title="Try again" onPress={game.open} /></View>
        : game.phase === 'signedOut' ? <SignIn game={game} /> : atTable ? <Table key={game.room.code} game={game} /> : game.room?.kind ? <GameTable key={game.room.code} game={game} /> : game.room ? <WaitingRoom key={game.room.code} game={game} /> : <Home game={game} tab={tab} onTab={setTab} />}
    {game.phase === 'ready' && <InvitePopup game={game} />}
    <Toast toast={game.toast} onDone={() => game.say('')} place={atTable ? { top: insets.top + 6 } : { bottom: insets.bottom + 76 }} />
  </View>;
}
export default function App() {
  const [loaded, error] = useFonts({ Onest: Onest_500Medium, OnestBold: Onest_700Bold, Rozha: RozhaOne_400Regular });
  if (!loaded && !error) return null;
  return <GestureHandlerRootView style={{ flex: 1 }}><SafeAreaProvider><Game /></SafeAreaProvider></GestureHandlerRootView>;
}
