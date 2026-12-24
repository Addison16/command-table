import type { Game } from './schema.js';

/**
 * A shared-room update that carries only what changed. A long game is mostly
 * history and undo frames, so one life tap would otherwise resend all of it.
 * Every change is relative to the previous game sent on the same socket.
 */
type Run = {
  /** Copy `keep` items of the previous list, starting at `from`. */
  from: number;
  keep: number;
  before?: unknown[];
  after?: unknown[];
};
type Change =
  | { key: string; op: 'set'; value: unknown }
  | { key: string; op: 'unset' }
  | { key: string; op: 'list'; run: Run }
  | { key: string; op: 'record'; set: Record<string, unknown>; unset: string[] };
export type GamePatch = { gameId: string; from: number; to: number; changes: Change[] };

// Broadcasts compare the same two immutable games for every recipient.
const encoded = new WeakMap<object, string>();
const encode = (value: unknown): string => {
  if (typeof value !== 'object' || value === null) return JSON.stringify(value) ?? '';
  let text = encoded.get(value);
  if (text === undefined) encoded.set(value, (text = JSON.stringify(value)));
  return text;
};
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The longest stretch of the previous list that survives, allowing for a trimmed front or a new first item. */
function listRun(previous: unknown[], next: unknown[]): Run {
  const a = previous.map(encode),
    b = next.map(encode);
  let best = { from: 0, start: 0, keep: 0 };
  const consider = (from: number, start: number) => {
    let keep = 0;
    while (from + keep < a.length && start + keep < b.length && a[from + keep] === b[start + keep]) keep++;
    if (keep > best.keep) best = { from, start, keep };
  };
  consider(0, 0);
  for (let i = 1; i < a.length && a.length - i > best.keep; i++) consider(i, 0);
  for (let i = 1; i < b.length && b.length - i > best.keep; i++) consider(0, i);
  const before = next.slice(0, best.start),
    after = next.slice(best.start + best.keep);
  return {
    from: best.from,
    keep: best.keep,
    ...(before.length ? { before } : {}),
    ...(after.length ? { after } : {}),
  };
}

/** Undefined when the two states belong to different games, which always needs a full copy. */
export function diffGame(previous: Game, next: Game): GamePatch | undefined {
  if (previous.id !== next.id) return undefined;
  const a = previous as Record<string, unknown>,
    b = next as Record<string, unknown>;
  const changes: Change[] = [];
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const was = a[key],
      now = b[key];
    if (was === now) continue;
    if (now === undefined) {
      changes.push({ key, op: 'unset' });
      continue;
    }
    if (encode(was) === encode(now)) continue;
    if (Array.isArray(was) && Array.isArray(now)) changes.push({ key, op: 'list', run: listRun(was, now) });
    else if (isRecord(was) && isRecord(now)) {
      const set: Record<string, unknown> = {};
      for (const id of Object.keys(now))
        if (now[id] !== undefined && encode(was[id]) !== encode(now[id])) set[id] = now[id];
      const unset = Object.keys(was).filter((id) => was[id] !== undefined && now[id] === undefined);
      changes.push({ key, op: 'record', set, unset });
    } else changes.push({ key, op: 'set', value: now });
  }
  return { gameId: next.id, from: previous.revision, to: next.revision, changes };
}

/** Rebuild the next state. Throws when the patch does not follow from this exact game. */
export function applyGamePatch(previous: Game | undefined, patch: GamePatch): Game {
  if (!previous || previous.id !== patch.gameId || previous.revision !== patch.from)
    throw new Error('This update does not follow the last one received.');
  const game: Record<string, unknown> = { ...previous };
  for (const change of patch.changes) {
    if (change.op === 'unset') delete game[change.key];
    else if (change.op === 'set') game[change.key] = change.value;
    else if (change.op === 'list') {
      const { from, keep, before = [], after = [] } = change.run;
      const kept = (game[change.key] as unknown[]).slice(from, from + keep);
      game[change.key] = [...before, ...kept, ...after];
    } else {
      const record = { ...(game[change.key] as Record<string, unknown>), ...change.set };
      for (const id of change.unset) delete record[id];
      game[change.key] = record;
    }
  }
  if (game.revision !== patch.to) throw new Error('This update is incomplete.');
  return game as Game;
}
