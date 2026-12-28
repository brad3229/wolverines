// A copy of obj without key, e.g. to drop a joined table used only for filtering.
export function omit<T extends object, K extends keyof T>(obj: T, key: K): Omit<T, K> {
  const copy = { ...obj }
  delete copy[key]
  return copy
}
