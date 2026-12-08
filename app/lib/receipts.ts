import AsyncStorage from '@react-native-async-storage/async-storage'
import { Receipt } from './csv'

const KEY = 'bag-autopsy/receipts/v1'

export async function loadReceipts(): Promise<Receipt[]> {
  const raw = await AsyncStorage.getItem(KEY)
  return raw ? JSON.parse(raw) : []
}

export async function addReceipts(items: Receipt[]): Promise<void> {
  if (!items.length) return
  const all = await loadReceipts()
  await AsyncStorage.setItem(KEY, JSON.stringify([...items, ...all]))
}

export async function clearReceipts(): Promise<void> {
  await AsyncStorage.removeItem(KEY)
}
