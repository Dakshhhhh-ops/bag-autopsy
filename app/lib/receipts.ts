import AsyncStorage from '@react-native-async-storage/async-storage'
import { Receipt } from './csv'

const KEY = 'bag-autopsy/receipts/v1'
export const MAX_RECEIPTS = 500

function parse(raw: string | null): Receipt[] | null {
  try {
    const list = raw ? JSON.parse(raw) : []
    return Array.isArray(list) ? list : null
  } catch {
    return null
  }
}

/** A corrupt store reads as empty; the key is left alone. */
export async function loadReceipts(): Promise<Receipt[]> {
  return parse(await AsyncStorage.getItem(KEY)) ?? []
}

export async function addReceipts(items: Receipt[]): Promise<void> {
  if (!items.length) return
  const raw = await AsyncStorage.getItem(KEY)
  const all = parse(raw)
  // keep the unreadable copy aside instead of overwriting it
  if (!all) await AsyncStorage.setItem(`${KEY}/corrupt`, raw!)
  await AsyncStorage.setItem(KEY, JSON.stringify([...items, ...(all ?? [])].slice(0, MAX_RECEIPTS)))
}

export async function clearReceipts(): Promise<void> {
  await AsyncStorage.removeItem(KEY)
}
