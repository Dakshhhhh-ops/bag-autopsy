import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { useFonts } from 'expo-font'
import 'react-native-reanimated'
import { AppProviders } from '@/components/app-providers'
import { colors, fonts } from '@/constants/app-styles'

export default function RootLayout() {
  const [loaded, error] = useFonts({
    [fonts.sans]: require('../assets/fonts/InstrumentSans-Regular.ttf'),
    [fonts.sansMedium]: require('../assets/fonts/InstrumentSans-Medium.ttf'),
    [fonts.sansSemi]: require('../assets/fonts/InstrumentSans-SemiBold.ttf'),
    [fonts.sansBold]: require('../assets/fonts/InstrumentSans-Bold.ttf'),
    [fonts.mono]: require('../assets/fonts/IBMPlexMono-Regular.ttf'),
    [fonts.monoMedium]: require('../assets/fonts/IBMPlexMono-Medium.ttf'),
    [fonts.monoSemi]: require('../assets/fonts/IBMPlexMono-SemiBold.ttf'),
  })
  // bundled fonts load in milliseconds; if they ever fail, render anyway in the system font
  if (!loaded && !error) return null
  return (
    <AppProviders>
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.bg },
          headerTintColor: colors.text,
          headerTitleStyle: { fontFamily: fonts.sansSemi, fontSize: 18 },
          headerShadowVisible: false,
          contentStyle: { backgroundColor: colors.bg },
        }}
      >
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="positions" options={{ title: 'Autopsy' }} />
        <Stack.Screen name="receipts" options={{ title: 'Receipts' }} />
      </Stack>
      <StatusBar style="light" />
    </AppProviders>
  )
}
