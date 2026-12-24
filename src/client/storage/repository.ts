import { openDB, type IDBPDatabase } from 'idb';
import { z } from 'zod';
import {
  commanderNameSchema,
  gameSchema,
  nameSchema,
  palettes,
  setupSchema,
  recentRoomSchema,
  type RecentRoom,
  type Game,
  type Envelope,
  type RoomView,
} from '../../shared/schema.js';
import { newId } from '../../shared/random.js';
import { recoveryDeadline, reduceGame, type Context } from '../../shared/game.js';
import { commanderCardSchema } from '../../shared/cards.js';
import { MAX_STAT_RECORDS, mergeStats, statRecordSchema, type StatRecord } from '../features/stats.js';
import {
  accentColors,
  colorThemes,
  defaultAppearance,
  tableFinishes,
} from '../features/appearancePresets.js';

/** A regular at this table: one tap fills their seat in a new game. */
export const savedPlayerSchema = z.object({
  id: z.string().uuid(),
  name: nameSchema,
  color: z.enum(palettes),
  commanders: z.array(commanderNameSchema).min(1).max(2),
  commanderCards: z.array(commanderCardSchema.nullable()).min(1).max(2).optional(),
  playmat: commanderCardSchema.optional(),
});
export type SavedPlayer = z.infer<typeof savedPlayerSchema>;
export const MAX_SAVED_PLAYERS = 24;
const preferencesSchema = z
  .object({
    schemaVersion: z.literal(1),
    installationId: z.string().uuid(),
    theme: z.enum(['system', 'light', 'dark']).default('system'),
    colorTheme: z.enum(colorThemes.map((option) => option.id)).default(defaultAppearance.colorTheme),
    accentColor: z.enum(accentColors.map((option) => option.id)).default(defaultAppearance.accentColor),
    tableFinish: z.enum(tableFinishes.map((option) => option.id)).default(defaultAppearance.tableFinish),
    effects: z.enum(['full', 'reduced', 'off']),
    favoriteTools: z
      .array(z.enum(['group-life', 'card-lookup', 'turn-tools', 'dungeons', 'planechase', 'coin']))
      .max(2)
      .default([])
      .catch([]),
    audio: z.boolean(),
    haptics: z.boolean(),
    wake: z.boolean(),
    rotations: z.record(z.string(), z.boolean()),
    artPositions: z
      .record(
        z.string().uuid(),
        z
          .union([
            z.number().min(0).max(100),
            z.object({ x: z.number().min(0).max(100), y: z.number().min(0).max(100) }),
          ])
          .transform((position) => (typeof position === 'number' ? { x: 50, y: position } : position)),
      )
      .default({})
      .transform((positions) => Object.fromEntries(Object.entries(positions).slice(-64))),
    tableLayout: z.enum(['upright', 'shared']).default('upright'),
    autoTableLayout: z.boolean().default(true),
    rotationDefaultsVersion: z.literal(1).optional(),
    lastMode: z.enum(['local', 'room']).nullable(),
    roomId: z.string().nullable(),
    displayName: z.string().max(40),
    view: z.enum(['table', 'mine']),
    mySeat: z.string().nullable(),
    setup: setupSchema.optional(),
    /** The latest table with real names or commanders, for "Same table again". */
    lastTable: setupSchema.optional().catch(undefined),
    // One unreadable entry must not lock the player out of their preferences.
    savedPlayers: z.array(savedPlayerSchema).max(MAX_SAVED_PLAYERS).default([]).catch([]),
  })
  .transform((profile) => ({
    ...profile,
    // Adopt device rotation for existing browsers once. Subsequent manual choices
    // save this marker with the profile and continue to survive reloads.
    autoTableLayout: profile.rotationDefaultsVersion === 1 ? profile.autoTableLayout : true,
    rotationDefaultsVersion: 1 as const,
  }));
export type Profile = z.infer<typeof preferencesSchema>;
export const initialProfile = (): Profile => ({
  schemaVersion: 1,
  installationId: newId(),
  ...defaultAppearance,
  effects: 'full',
  favoriteTools: [],
  audio: false,
  haptics: false,
  wake: false,
  rotations: {},
  artPositions: {},
  tableLayout: 'upright',
  autoTableLayout: true,
  rotationDefaultsVersion: 1,
  lastMode: null,
  roomId: null,
  displayName: '',
  view: 'table',
  mySeat: null,
  savedPlayers: [],
});
export class ConflictError extends Error {}
type Stored = { game: Game; owner: string; until: number };
export class Repository {
  db?: IDBPDatabase;
  memory = false;
  warning = '';
  corrupt: unknown;
  private fallback = new Map<string, unknown>();
  private savedRoomSignatures = new Map<string, string>();
  private lastRoomPrune = 0;
  constructor(
    public tabId: string,
    public databaseName = 'mtg-util',
  ) {}
  async open() {
    try {
      this.db = await openDB(this.databaseName, 1, {
        upgrade(db) {
          if (!db.objectStoreNames.contains('records')) db.createObjectStore('records');
        },
        blocked: () => {
          this.warning = 'Close older Command Table tabs to finish the storage update.';
        },
      });
    } catch {
      this.memory = true;
      this.warning = 'Changes aren’t being saved. Browser storage is unavailable. Export before leaving.';
    }
  }
  async get<T>(key: string): Promise<T | undefined> {
    return this.memory ? (this.fallback.get(key) as T | undefined) : this.db!.get('records', key);
  }
  async put(key: string, value: unknown) {
    if (this.memory) this.fallback.set(key, structuredClone(value));
    else await this.db!.put('records', value, key);
  }
  async profile(): Promise<Profile> {
    const stored = await this.get('profile');
    if (!stored) {
      const p = initialProfile();
      await this.put('profile', p);
      return p;
    }
    const result = preferencesSchema.safeParse(stored);
    if (!result.success)
      throw new Error(
        'Saved preferences are unreadable or from a newer version. Export recovery data before resetting.',
      );
    return result.data;
  }
  async active(): Promise<{ game?: Game; readOnly: boolean }> {
    const stored = await this.get<Stored>('active');
    if (!stored) return { readOnly: false };
    const parsed = gameSchema.safeParse(stored.game);
    if (!parsed.success) {
      this.corrupt = stored;
      throw new Error(
        'This saved game is damaged or needs a newer app. Its data has been preserved. Export recovery data or restore the previous checkpoint.',
      );
    }
    return { game: parsed.data, readOnly: stored.owner !== this.tabId && stored.until > Date.now() };
  }
  async commit(
    game: Game,
    expected?: Game,
    replace = false,
    takeover = false,
    resumeId?: string,
    reopen?: Context,
  ) {
    if (this.corrupt && !replace) throw new Error('Resolve saved-data recovery before saving a new game');
    const now = Date.now();
    const tx = this.memory ? undefined : this.db!.transaction('records', 'readwrite');
    // A failed request can reject before we reach the final completion await.
    // Observe that rejection now; awaiting the original promise still throws.
    void tx?.done.catch(() => {});
    const records = tx?.store ?? {
      get: (key: string) => this.get(key),
      put: (value: unknown, key: string) => this.put(key, value),
    };
    const old = (await records.get('active')) as Stored | undefined;
    const standby = ((await records.get('standby')) as Game[] | undefined) ?? [];
    if (resumeId) {
      const unfinished = (await records.get('unfinished')) as Game[] | undefined;
      const archive = (await records.get('archive')) as Game[] | undefined;
      const saved = [old?.game, ...standby, ...(unfinished ?? []), ...(archive ?? [])].find(
        (g) => g?.id === resumeId,
      );
      if (!saved) {
        tx?.abort();
        await tx?.done.catch(() => {});
        throw new Error('This saved game is no longer available.');
      }
      game = gameSchema.parse(saved);
      if (reopen) {
        try {
          game = reduceGame(game, { type: 'reopen' }, { ...reopen, now });
        } catch (error) {
          tx?.abort();
          await tx?.done.catch(() => {});
          throw error;
        }
      }
    }
    if (!takeover && old && old.owner !== this.tabId && old.until > now) {
      tx?.abort();
      await tx?.done.catch(() => {});
      throw new ConflictError('Another tab is editing this game. Take over here to continue.');
    }
    if (
      !replace &&
      expected &&
      (!old || old.game.id !== expected.id || old.game.revision !== expected.revision)
    ) {
      tx?.abort();
      await tx?.done.catch(() => {});
      throw new ConflictError(
        'Another tab saved a newer game. The committed game has been reloaded; your change was not applied.',
      );
    }
    if (old && gameSchema.safeParse(old.game).success) {
      await records.put(old.game, 'checkpoint');
      if (replace || old.game.id !== game.id) {
        const archive = ((await records.get('archive')) as Game[] | undefined) ?? [];
        const rematch = !replace && old.game.id !== game.id;
        const snapshot = rematch ? { ...old.game, status: 'ended' as const } : old.game;
        await records.put(
          [snapshot, ...archive.filter((g) => g.id !== old.game.id && g.id !== game.id)].slice(0, 10),
          'archive',
        );
        const unfinished = ((await records.get('unfinished')) as Game[] | undefined) ?? archive;
        await records.put(
          [
            ...(snapshot.status === 'active' ? [snapshot] : []),
            ...unfinished.filter((g) => g.id !== old.game.id && g.id !== game.id && g.status === 'active'),
          ].slice(0, 10),
          'unfinished',
        );
      }
    }
    await records.put({ game: structuredClone(game), owner: this.tabId, until: now + 18000 }, 'active');
    await records.put(
      [
        ...((recoveryDeadline(game) ?? 0) > now ? [game] : []),
        ...standby.filter((g) => g.id !== game.id && (recoveryDeadline(g) ?? 0) > now),
      ].slice(0, 10),
      'standby',
    );
    await tx?.done;
    this.corrupt = undefined;
  }
  async lease() {
    if (!this.db) return;
    const tx = this.db.transaction('records', 'readwrite');
    const stored = (await tx.store.get('active')) as Stored | undefined;
    if (stored?.owner === this.tabId) {
      stored.until = Date.now() + 18000;
      await tx.store.put(stored, 'active');
    }
    await tx.done;
  }
  async archive() {
    return ((await this.get<Game[]>('archive')) ?? []).filter((g) => gameSchema.safeParse(g).success);
  }
  async deleteArchive(id: string) {
    const tx = this.memory ? undefined : this.db!.transaction('records', 'readwrite');
    const records = tx?.store ?? {
      get: (key: string) => this.get(key),
      put: (value: unknown, key: string) => this.put(key, value),
    };
    // Updating both indexes in one transaction prevents another tab's save or
    // deletion from being replaced by the list read before that change.
    for (const key of ['archive', 'unfinished']) {
      const games = ((await records.get(key)) as Game[] | undefined) ?? [];
      await records.put(
        games.filter((g) => g.id !== id),
        key,
      );
    }
    await tx?.done;
  }
  async recentLocal() {
    const stored = await this.get<Stored>('active');
    const unfinished = (await this.get<Game[]>('unfinished')) ?? [];
    const all = [...(stored ? [stored.game] : []), ...unfinished, ...(await this.archive())];
    const seen = new Set<string>();
    return all
      .filter((g) => {
        if (!gameSchema.safeParse(g).success || seen.has(g.id)) return false;
        seen.add(g.id);
        return g.status === 'active';
      })
      .slice(0, 10)
      .map((g) => gameSchema.parse(g));
  }
  async recentEnded() {
    return ((await this.get<Game[]>('standby')) ?? [])
      .filter((g) => gameSchema.safeParse(g).success && (recoveryDeadline(g) ?? 0) > Date.now())
      .slice(0, 10)
      .map((g) => gameSchema.parse(g));
  }
  async reopenSaved(id: string, context: Context) {
    const saved = (await this.recentEnded()).find((g) => g.id === id);
    if (!saved) throw new Error('This game’s 24-hour recovery window has ended.');
    // Select and reopen the freshest snapshot in the same transaction that
    // checks the editor lease and saves the outgoing game.
    await this.commit(saved, undefined, true, false, id, context);
    return this.active();
  }
  async resumeSaved(id: string) {
    const current = await this.active();
    if (current.game?.id === id) return current;
    const saved =
      (await this.recentEnded()).find((g) => g.id === id) ??
      ((await this.get<Game[]>('unfinished')) ?? []).find((g) => g.id === id) ??
      (await this.archive()).find((g) => g.id === id);
    if (!saved || (saved.status !== 'active' && (recoveryDeadline(saved) ?? 0) <= Date.now()))
      throw new Error('This saved game is no longer available.');
    // commit checks the current editor lease in the replacement transaction.
    await this.commit(saved, undefined, true, false, id);
    return this.active();
  }
  async stats(): Promise<StatRecord[]> {
    const stored = await this.get<unknown[]>('stats');
    return Array.isArray(stored)
      ? stored.flatMap((entry) => {
          const parsed = statRecordSchema.safeParse(entry);
          return parsed.success ? [parsed.data] : [];
        })
      : [];
  }
  /** Add or replace one finished game, or remove it, in a single transaction. */
  async updateStats(change: { record?: StatRecord; remove?: string; clear?: boolean }) {
    const tx = this.memory ? undefined : this.db!.transaction('records', 'readwrite');
    const records = tx?.store ?? {
      get: (key: string) => this.get(key),
      put: (value: unknown, key: string) => this.put(key, value),
    };
    const stored = change.clear ? [] : (((await records.get('stats')) as StatRecord[] | undefined) ?? []);
    const id = change.record?.id ?? change.remove;
    const next = [
      ...(change.record ? [change.record] : []),
      ...(Array.isArray(stored) ? stored : []).filter((entry) => entry?.id !== id),
    ]
      .sort((a, b) => b.endedAt - a.endedAt)
      .slice(0, MAX_STAT_RECORDS);
    await records.put(next, 'stats');
    await tx?.done;
  }
  /** Add games exported from another device. Returns how many were new. */
  async importStats(incoming: unknown) {
    // One transaction, so a game recorded in another tab mid-import is not overwritten.
    const tx = this.memory ? undefined : this.db!.transaction('records', 'readwrite');
    const records = tx?.store ?? {
      get: (key: string) => this.get(key),
      put: (value: unknown, key: string) => this.put(key, value),
    };
    const stored = (await records.get('stats')) as unknown;
    const existing = (Array.isArray(stored) ? stored : []).flatMap((entry) => {
      const parsed = statRecordSchema.safeParse(entry);
      return parsed.success ? [parsed.data] : [];
    });
    const merged = mergeStats(existing, incoming);
    if (merged.added) await records.put(merged.records, 'stats');
    await tx?.done;
    return merged.added;
  }
  /** Photos used as seat backgrounds on this device only, keyed by player name. */
  async playmats(): Promise<Record<string, string>> {
    const stored = await this.get<Record<string, string>>('playmats');
    return stored && typeof stored === 'object'
      ? Object.fromEntries(
          Object.entries(stored).filter(
            ([, value]) => typeof value === 'string' && value.startsWith('data:image/'),
          ),
        )
      : {};
  }
  async checkpoint() {
    const value = await this.get('checkpoint');
    return value ? gameSchema.parse(value) : undefined;
  }
  async saveRoom(view: RoomView) {
    // Presence and server clock frames are useful live, but do not change the
    // recoverable game. Never rewrite its large snapshot for those frames.
    const signature = JSON.stringify(view, (key, value: unknown) =>
      ['game', 'serverTime', 'connected'].includes(key) ? undefined : value,
    );
    if (this.savedRoomSignatures.get(view.id) === signature) return;
    const tx = this.memory ? undefined : this.db!.transaction('records', 'readwrite');
    const records = tx?.store ?? {
      get: (key: string) => this.get(key),
      put: (value: unknown, key: string) => this.put(key, value),
      getAllKeys: async () => [...this.fallback.keys()],
      delete: async (key: string) => {
        this.fallback.delete(key);
      },
    };
    const previous = (await records.get(`room:${view.id}`)) as RoomView | undefined;
    if (
      previous &&
      (previous.revision > view.revision ||
        (previous.revision === view.revision && previous.serverTime > view.serverTime))
    ) {
      await tx?.done;
      return;
    }
    if (
      previous &&
      JSON.stringify(previous, (key, value: unknown) =>
        ['game', 'serverTime', 'connected'].includes(key) ? undefined : value,
      ) === signature
    ) {
      await tx?.done;
      this.savedRoomSignatures.set(view.id, signature);
      return;
    }
    const parsed = recentRoomSchema.array().safeParse((await records.get('recentRooms')) ?? []);
    const recent = parsed.success
      ? parsed.data.filter(
          (room) =>
            room.expiresAt > view.serverTime &&
            (room.status === 'active' || (room.recoverUntil ?? 0) > view.serverTime),
        )
      : [];
    const item: RecentRoom = {
      id: view.id,
      gameId: view.gameId,
      names: view.seats.map((s) => s.name),
      preset: view.game?.settings.preset ?? 'Shared room',
      updatedAt: Date.now(),
      expiresAt: view.expiresAt,
      approved: view.me.status === 'approved' || view.me.status === 'spectator',
      status: view.game?.status ?? 'active',
      recoverUntil: view.game ? recoveryDeadline(view.game) : null,
      canReopen: view.hostId === view.me.id,
    };
    await records.put(view, `room:${view.id}`);
    const nextRecent = [
      ...(item.status === 'ended' && (item.recoverUntil ?? 0) <= view.serverTime ? [] : [item]),
      ...recent.filter((r) => r.id !== view.id),
    ].slice(0, 10);
    await records.put(nextRecent, 'recentRooms');
    if (!previous || Date.now() - this.lastRoomPrune > 60_000) {
      const profile = (await records.get('profile')) as Profile | undefined;
      const keep = new Set([
        view.id,
        ...nextRecent.map((room) => room.id),
        ...(profile?.lastMode === 'room' && profile.roomId ? [profile.roomId] : []),
      ]);
      for (const key of await records.getAllKeys()) {
        if (typeof key !== 'string' || !key.startsWith('room:') || keep.has(key.slice(5))) continue;
        const pending = await records.get(`pending:${key.slice(5)}`);
        // Keep unreadable pending records too: cleanup must never lose a change
        // that still needs reconciliation with the server.
        if (Array.isArray(pending) ? pending.length > 0 : !!pending) continue;
        await records.delete(key);
        await records.delete(`pending:${key.slice(5)}`);
        this.savedRoomSignatures.delete(key.slice(5));
      }
      this.lastRoomPrune = Date.now();
    }
    await tx?.done;
    this.savedRoomSignatures.delete(view.id);
    this.savedRoomSignatures.set(view.id, signature);
    if (this.savedRoomSignatures.size > 32)
      this.savedRoomSignatures.delete(this.savedRoomSignatures.keys().next().value!);
  }
  async recentRooms(): Promise<RecentRoom[]> {
    const result = recentRoomSchema.array().safeParse((await this.get('recentRooms')) ?? []);
    return result.success
      ? result.data
          .filter(
            (r) => r.expiresAt > Date.now() && (r.status === 'active' || (r.recoverUntil ?? 0) > Date.now()),
          )
          .slice(0, 10)
      : [];
  }
  async pending(roomId: string): Promise<Envelope[]> {
    return (await this.get<Envelope[]>(`pending:${roomId}`)) ?? [];
  }
  async savePending(roomId: string, envelopes: Envelope[]) {
    if (envelopes.length > 80)
      throw new Error('Too many unconfirmed changes. Wait for the connection to catch up.');
    await this.put(`pending:${roomId}`, envelopes);
  }
}
export function parseImport(text: string): Game {
  if (new TextEncoder().encode(text).length > 2_000_000)
    throw new Error('Backup is too large (maximum 2 MB)');
  const data = JSON.parse(text) as { format?: unknown; version?: unknown; game?: unknown };
  if (data.format !== 'mtg-util-game' || data.version !== 1)
    throw new Error('Unsupported backup format/version. Use a Command Table game export.');
  return gameSchema.parse(data.game);
}
export function gameExport(game: Game) {
  return JSON.stringify({ format: 'mtg-util-game', version: 1, game }, null, 2);
}
