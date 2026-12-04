/* Recently deleted: what you delete (a saved route, a walk or ride) is kept for 30 days so it can be restored.
   Pure list logic; the phone storage and account backup are in js/saved.js. Newest first, at most 50 kept. */

export type Kind = 'route' | 'walk';
export interface Item {
  /** unique within the bin */
  id: string;
  kind: Kind;
  /** what the list shows, e.g. the route or walk name */
  name: string;
  /** when it was deleted (ms) */
  at: number;
  /** the deleted thing itself, put back as it was */
  data: unknown;
}

export const DAYS = 30;
export const MAX = 50;

/** the bin without anything older than 30 days, and no more than 50 items */
export function prune(bin: Item[], now = Date.now()): Item[] {
  const cut = now - DAYS * 864e5;
  return bin.filter(x => x && x.at > cut).slice(0, MAX);
}

/** the bin with a newly deleted thing at the top */
export function add(bin: Item[], kind: Kind, name: string, data: unknown, now = Date.now()): Item[] {
  const id = kind + '-' + now.toString(36) + '-' + Math.random().toString(36).slice(2, 6);
  return prune([{id, kind, name, at: now, data}, ...bin], now);
}

/** takes one item out of the bin to restore it */
export function take(bin: Item[], id: string): {item: Item | null; rest: Item[]} {
  const item = bin.find(x => x.id === id) || null;
  return {item, rest: bin.filter(x => x.id !== id)};
}

/** two bins put together (this phone's and the account copy), without duplicates, newest first */
export function merge(a: Item[], b: Item[], now = Date.now()): Item[] {
  const seen = new Set<string>(),
    out: Item[] = [];
  for (const x of [...a, ...b].sort((p, q) => q.at - p.at))
    if (x && x.id && !seen.has(x.id)) {
      seen.add(x.id);
      out.push(x);
    }
  return prune(out, now);
}

/** "Today 18:20", "Yesterday 09:05" or "Wed 2 Dec", for the list */
export function when(at: number, now = Date.now()): string {
  const d = new Date(at),
    day = (x: Date) => x.toDateString(),
    t = d.toLocaleTimeString('en-GB', {hour: '2-digit', minute: '2-digit'});
  if (day(d) === day(new Date(now))) return 'Today ' + t;
  if (day(d) === day(new Date(now - 864e5))) return 'Yesterday ' + t;
  return d.toLocaleDateString('en-GB', {weekday: 'short', day: 'numeric', month: 'short'});
}
