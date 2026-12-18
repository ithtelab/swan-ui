// Only public, parsed list data lives here. No query, account or source files.
type Entry = { revision: number; time: number; data: unknown }
export function siteIndexMemory(now = Date.now) {
  const entries = new Map<string, Entry>()
  const index = (url: string) => url === '/api/sites' || url === '/api/community'
  return {
    read<T>(url: string, revision?: number) {
      if (revision === undefined || !index(url)) return
      const entry = entries.get(url)
      if (!entry) return
      if (revision !== entry.revision || now() - entry.time >= 300_000) {
        entries.delete(url)
        return
      }
      return {data: entry.data as T, fresh: now() - entry.time < 20_000}
    },
    save(url: string, revision: number | undefined, data: unknown) {
      if (revision !== undefined && index(url)) entries.set(url, {revision, data, time:now()})
    },
    clear(url: string) { entries.delete(url) },
  }
}

export const siteIndexes = siteIndexMemory()
