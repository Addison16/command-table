import {
  commandSchema,
  gameSchema,
  setupSchema,
  LIMIT,
  MAX_LIFE_LOG,
  MAX_ONGOING_SCHEMES,
  palettes,
  type Change,
  type Command,
  type Game,
  type Roll,
  type Setup,
} from './schema.js';
import { nextSchemeIndex, schemeCard, schemeCards, shuffleSchemeDeck } from './schemes.js';
import { planarFaces, planeEntry, shufflePlanarDeck } from './planes.js';
import { dungeon } from './dungeons.js';

export type Context = {
  id: string;
  operationId: string;
  now: number;
  actorId: string;
  actor: string;
  groupId?: string;
  roll?: Roll;
  newGameId?: string;
  /** A freshly shuffled scheme deck, drawn by whoever applies the command (like a roll). */
  schemeDeck?: string[];
  /** A freshly shuffled planar deck, and the face a planar die landed on (0–5). */
  planarDeck?: string[];
  planarRoll?: number;
};
export const GAME_RECOVERY_MS = 24 * 60 * 60 * 1000;
export function recoveryDeadline(game: Game): number | null {
  return game.status === 'ended' && game.endedAt !== null ? game.endedAt + GAME_RECOVERY_MS : null;
}
export function defaultSetup(count = 4, commander = true): Setup {
  return {
    settings: {
      preset: commander ? 'Commander' : '20-life game',
      startingLife: commander ? 40 : 20,
      poison: true,
      commander,
      turnTracking: false,
      poisonThreshold: 10,
      commanderThreshold: 21,
      counters: [],
      markerTrackers: [],
    },
    seats: Array.from({ length: count }, (_, i) => ({
      name: `Player ${i + 1}`,
      color: palettes[i],
      commanders: ['Commander 1'],
    })),
  };
}
export const ARCHENEMY_LIFE = 60;
/**
 * Archenemy Commander: one seat plays alone against everyone else as a team.
 * Team players keep the usual 40 life; the archenemy starts at 60 by default.
 */
export function archenemySetup(count = 4, archenemySeat = 0): Setup {
  const setup = defaultSetup(count);
  setup.settings.preset = 'Archenemy';
  setup.settings.archenemyLife = ARCHENEMY_LIFE;
  setup.seats = setup.seats.map((seat, index) => ({ ...seat, archenemy: index === archenemySeat }));
  return setup;
}
export const GIANT_LIFE = 30;
export const GIANT_POISON = 15;
/** Two-Headed Giant: seats pair off in order, and each pair shares life, poison and a turn. */
export function twoHeadedGiantSetup(count = 4): Setup {
  const setup = defaultSetup(Math.max(4, count - (count % 2)));
  setup.settings.preset = 'Two-Headed Giant';
  setup.settings.startingLife = GIANT_LIFE;
  setup.settings.poisonThreshold = GIANT_POISON;
  setup.seats = setup.seats.map((seat, index) => ({ ...seat, team: Math.floor(index / 2) }));
  return setup;
}
/** Everyone who shares this player's life total, including the player. */
export function teammates(game: Pick<Game, 'teams'>, playerId: string): string[] {
  return game.teams?.find((team) => team.includes(playerId)) ?? [playerId];
}
export function teamIndex(game: Pick<Game, 'teams'>, playerId: string) {
  return game.teams ? game.teams.findIndex((team) => team.includes(playerId)) : -1;
}
export const teamName = (index: number) => `Team ${'ABCD'[index] ?? index + 1}`;
/** True while the turn belongs to this seat, its Two-Headed Giant team, or the Archenemy team. */
export function sharesTurn(game: Game, playerId: string) {
  const current = game.turn.playerId;
  if (!current) return false;
  if (current === playerId) return true;
  if (game.teams) return teammates(game, current).includes(playerId) && !game.players[playerId].eliminated;
  return isTeamTurn(game) && game.archenemy?.playerId !== playerId && !game.players[playerId].eliminated;
}
/**
 * Who has won, if the table's eliminations already settle it: the last player or
 * team standing, or the Archenemy outcome. Alternate wins are recorded by hand.
 */
export function standingWinners(game: Game): string[] {
  if (game.order.length < 2) return [];
  const outcome = archenemyOutcome(game);
  if (outcome === 'team') return teamOf(game);
  if (outcome === 'archenemy') return [game.archenemy!.playerId];
  if (game.archenemy) return [];
  const standing = game.order.filter((id) => !game.players[id].eliminated);
  if (!standing.length) return [];
  const side = teammates(game, standing[0]);
  return standing.every((id) => side.includes(id)) ? side : [];
}
export function isArchenemy(game: Game, playerId: string | null | undefined) {
  return !!game.archenemy && game.archenemy.playerId === playerId;
}
/** Players on the other side of the table. Without Archenemy, everyone else is an opponent. */
export function opponentsOf(game: Game, playerId: string) {
  if (game.teams) {
    const side = teammates(game, playerId);
    return game.order.filter((id) => !side.includes(id));
  }
  if (!game.archenemy) return game.order.filter((id) => id !== playerId);
  return isArchenemy(game, playerId) ? game.order.filter((id) => id !== playerId) : [game.archenemy.playerId];
}
export function teamOf(game: Game) {
  return game.archenemy ? game.order.filter((id) => id !== game.archenemy!.playerId) : [];
}
/** The team wins when the archenemy is out; the archenemy wins when every team member is out. */
export function archenemyOutcome(game: Game): 'team' | 'archenemy' | null {
  if (!game.archenemy) return null;
  if (game.players[game.archenemy.playerId].eliminated) return 'team';
  const team = teamOf(game);
  return team.length && team.every((id) => game.players[id].eliminated) ? 'archenemy' : null;
}
// Keep empty sides in the ring so an eliminated turn holder still has a position.
function turnSides(game: Game) {
  if (game.teams) return game.teams;
  if (game.archenemy) return [[game.archenemy.playerId], teamOf(game)];
  return game.order.map((id) => [id]);
}
export function turnOrder(game: Game) {
  return turnSides(game)
    .map((side) => side.find((id) => !game.players[id].eliminated))
    .filter((id): id is string => !!id);
}
export function nextTurnPlayer(game: Game) {
  const sides = turnSides(game);
  const current = sides.findIndex((side) => side.includes(game.turn.playerId ?? ''));
  for (let i = 1; i <= sides.length; i++) {
    const next = sides[(current + i) % sides.length].find((id) => !game.players[id].eliminated);
    if (next) return next;
  }
  return null;
}

/** One preview row per life pool. Loss applies per targeted player, gain only once. */
export function groupLifeTotals(
  game: Game,
  { casterId, targetIds, loss, gain = 0 }: Extract<Command, { type: 'groupLife' }>,
) {
  const pools = new Map<
    string,
    { ids: string[]; before: number; after: number; targets: number; name: string }
  >();
  for (const id of [casterId, ...targetIds]) {
    const ids = teammates(game, id);
    const before = game.players[id].life;
    const row = pools.get(ids[0]) ?? {
      ids,
      before,
      after: before,
      targets: 0,
      name: game.teams ? teamName(teamIndex(game, id)) : game.players[id].name,
    };
    if (id === casterId) row.after += gain;
    else {
      row.after -= loss;
      row.targets++;
    }
    pools.set(ids[0], row);
  }
  return [...pools.values()];
}

function openPlane(
  deck: string[],
  sets: NonNullable<Game['planechase']>['sets'],
): NonNullable<Game['planechase']> {
  // Rotate the shuffled deck without encountering any opening phenomena.
  const start = deck.findIndex((id) => planeEntry(id)?.phenomenon === false);
  if (start < 0) throw new Error('The planar deck needs a plane');
  return {
    deck: [...deck.slice(start), ...deck.slice(0, start)],
    position: 1 % deck.length,
    current: deck[start],
    sets,
    die: null,
    rolls: 0,
  };
}
export function isTeamTurn(game: Game) {
  return !!game.archenemy && !!game.turn.playerId && game.turn.playerId !== game.archenemy.playerId;
}
function startingLife(settings: Game['settings'], archenemy: boolean) {
  return archenemy ? (settings.archenemyLife ?? settings.startingLife) : settings.startingLife;
}
export function setupFromGame(game: Game): Setup {
  return {
    settings: structuredClone(game.settings),
    seats: game.order.map((id) => {
      const commanders = Object.values(game.commanders).filter((commander) => commander.ownerId === id);
      return {
        name: game.players[id].name,
        color: game.players[id].color,
        commanders: commanders.map((commander) => commander.label),
        ...(game.archenemy ? { archenemy: isArchenemy(game, id) } : {}),
        ...(game.teams ? { team: teamIndex(game, id) } : {}),
        ...(game.players[id].playmat ? { playmat: structuredClone(game.players[id].playmat) } : {}),
        ...(commanders.some((commander) => commander.card)
          ? {
              commanderCards: commanders.map((commander) =>
                commander.card ? structuredClone(commander.card) : null,
              ),
            }
          : {}),
      };
    }),
  };
}
export function createGame(input: Setup, id: () => string, now: number): Game {
  const setup = setupSchema.parse(input);
  const game: Game = {
    schemaVersion: 1,
    id: id(),
    revision: 0,
    settings: setup.settings,
    order: [],
    players: {},
    commanders: {},
    damageReceived: {},
    markers: { monarch: null, initiative: null },
    turn: { playerId: null, number: 0 },
    timer: { startedAt: now, pausedAt: null, pausedMs: 0 },
    status: 'active',
    endedAt: null,
    rolls: [],
    history: [],
    undo: [],
    redo: [],
  };
  const teamSlots = new Map<number, number>();
  for (const seat of setup.seats) {
    const pid = id();
    game.order.push(pid);
    game.players[pid] = {
      id: pid,
      name: seat.name,
      color: seat.color,
      life: startingLife(setup.settings, !!seat.archenemy),
      poison: 0,
      counters: {},
      eliminated: false,
      ...(seat.playmat ? { playmat: seat.playmat } : {}),
    };
    if (seat.team !== undefined) {
      // Team numbers may skip; teams keep the order in which they first appear.
      if (!teamSlots.has(seat.team)) teamSlots.set(seat.team, teamSlots.size);
      game.teams ??= [];
      (game.teams[teamSlots.get(seat.team)!] ??= []).push(pid);
    }
    // The archenemy always takes the first turn.
    if (seat.archenemy) {
      game.archenemy = { playerId: pid, schemes: 0, ongoing: [] };
      game.turn = { playerId: pid, number: 1, startedAt: now };
    }
    for (const [index, label] of seat.commanders.entries()) {
      const cid = id();
      const card = seat.commanderCards?.[index];
      game.commanders[cid] = { id: cid, ownerId: pid, label, casts: 0, ...(card ? { card } : {}) };
    }
  }
  game.lifeLog = [{ t: now, l: game.order.map((pid) => game.players[pid].life) }];
  return game;
}
function core(g: Game) {
  return {
    players: g.players,
    commanders: g.commanders,
    damageReceived: g.damageReceived,
    markers: g.markers,
    turn: g.turn,
    turnTime: g.turnTime,
    timer: g.timer,
    settings: g.settings,
    status: g.status,
    endedAt: g.endedAt,
    archenemy: g.archenemy,
    result: g.result,
    planechase: g.planechase,
  };
}
const equal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
function diff(a: unknown, b: unknown, path: string[] = []): Change[] {
  if (equal(a, b)) return [];
  if (
    a !== null &&
    b !== null &&
    typeof a === 'object' &&
    typeof b === 'object' &&
    !Array.isArray(a) &&
    !Array.isArray(b)
  ) {
    const aa = a as Record<string, unknown>,
      bb = b as Record<string, unknown>;
    return [...new Set([...Object.keys(aa), ...Object.keys(bb)])].flatMap((k) =>
      diff(aa[k], bb[k], [...path, k]),
    );
  }
  return [{ path, before: a as Change['before'], after: b as Change['after'] }];
}
function patch(g: Game, changes: Change[], forward: boolean) {
  for (const c of changes) {
    let node = g as unknown as Record<string, unknown>;
    for (const p of c.path.slice(0, -1)) {
      if (!node[p] || typeof node[p] !== 'object')
        throw new Error('This action can no longer be undone safely');
      node = node[p] as Record<string, unknown>;
    }
    const key = c.path.at(-1)!;
    if (!equal(node[key], forward ? c.before : c.after))
      throw new Error('This action can no longer be undone safely');
    const value = forward ? c.after : c.before;
    if (value === undefined) delete node[key];
    else node[key] = structuredClone(value);
  }
}
function bounded(n: number, min = 0) {
  if (!Number.isSafeInteger(n) || n < min || n > LIMIT)
    throw new Error(`Use a whole number between ${min.toLocaleString()} and ${LIMIT.toLocaleString()}`);
  return n;
}
/** Add the turn that is ending to its holder's total. Time spent paused does not count. */
function bankTurn(g: Game, now: number) {
  const { playerId, startedAt } = g.turn;
  // A turn only counts while the table is tracking turns.
  if (!g.settings.turnTracking || !playerId || startedAt === undefined) return;
  const end = g.timer.pausedAt ?? now;
  const spent = Math.max(0, end - startedAt);
  if (spent)
    g.turnTime = { ...g.turnTime, [playerId]: Math.min(LIMIT * 1000, (g.turnTime?.[playerId] ?? 0) + spent) };
  // Whatever happens next starts counting from here, so nothing is banked twice.
  g.turn.startedAt = Math.max(startedAt, end);
}
/** One point per change in anyone's life. Quick runs of taps collapse into their last value. */
function logLife(previous: Game, g: Game, now: number) {
  const life = g.order.map((id) => g.players[id].life);
  const log = g.lifeLog ?? [
    { t: Math.min(now, previous.timer.startedAt), l: previous.order.map((id) => previous.players[id].life) },
  ];
  const last = log.at(-1)!;
  if (equal(last.l, life)) {
    g.lifeLog = log;
    return;
  }
  if (log.length > 1 && now - last.t < 1500) log[log.length - 1] = { t: last.t, l: life };
  else log.push({ t: Math.max(now, last.t), l: life });
  // A very long game keeps its shape: thin the older half instead of dropping the start.
  if (log.length > MAX_LIFE_LOG) {
    const half = Math.floor(log.length / 2);
    g.lifeLog = [...log.slice(0, half).filter((_, index) => index % 2 === 0), ...log.slice(half)];
  } else g.lifeLog = log;
}
export function reduceGame(previous: Game, input: Command, ctx: Context): Game {
  const c = commandSchema.parse(input),
    g = structuredClone(previous),
    groupId = c.type === 'groupLife' ? undefined : ctx.groupId;
  if (
    g.status === 'ended' &&
    !['rematch', 'reopen', 'undo', 'redo', 'roll', 'declareWinner'].includes(c.type)
  )
    throw new Error('This game has ended. Start a rematch to play again.');
  const p = 'playerId' in c && c.playerId ? g.players[c.playerId] : undefined;
  if ('playerId' in c && c.playerId && !p) throw new Error('Unknown player');
  if (p?.eliminated && ['adjust', 'set', 'damage', 'damageSet', 'cast', 'castSet'].includes(c.type))
    throw new Error('Restore this player before editing');
  const commander = 'commanderId' in c ? g.commanders[c.commanderId] : undefined;
  if ('commanderId' in c && !commander) throw new Error('Unknown commander');
  if (commander && ['cast', 'castSet'].includes(c.type) && g.players[commander.ownerId].eliminated)
    throw new Error('Restore this player before recording casts');
  let summary = '';
  switch (c.type) {
    case 'adjust':
    case 'set': {
      const target = c.field === 'life' || c.field === 'poison' ? p! : p!.counters;
      if (!['life', 'poison'].includes(c.field) && !g.settings.counters.includes(c.field))
        throw new Error('Enable this counter in Utilities first');
      const values = target as unknown as Record<string, number>,
        old = values[c.field] ?? 0;
      const next = bounded(c.type === 'adjust' ? old + c.delta : c.value, c.field === 'life' ? -LIMIT : 0);
      values[c.field] = next;
      // A Two-Headed Giant team has one life total and one poison total.
      if (c.field === 'life' || c.field === 'poison')
        for (const id of teammates(g, p!.id)) g.players[id][c.field] = next;
      summary =
        c.type === 'set'
          ? `${p!.name} set ${c.field} to ${next}`
          : `${p!.name} ${next >= old ? 'gained' : 'lost'} ${Math.abs(next - old)} ${c.field}`;
      break;
    }
    case 'groupLife': {
      const caster = g.players[c.casterId];
      if (!caster) throw new Error('Unknown caster');
      if (caster.eliminated) throw new Error('Restore the caster before changing life');
      const targets = c.targetIds.map((id) => {
        const target = g.players[id];
        if (!target) throw new Error('Unknown opponent');
        if (g.archenemy && !opponentsOf(g, c.casterId).includes(id))
          throw new Error('Teammates are not opponents in Archenemy. Choose the archenemy.');
        if (g.teams && !opponentsOf(g, c.casterId).includes(id))
          throw new Error('Teammates are not opponents. Choose players on another team.');
        if (target.eliminated) throw new Error('Choose opponents still in the game');
        return target;
      });
      for (const row of groupLifeTotals(g, c)) {
        const life = bounded(row.after, -LIMIT);
        for (const id of row.ids) g.players[id].life = life;
      }
      summary = `${caster.name}: ${targets.length} opponent${targets.length === 1 ? '' : 's'} lost ${c.loss} life each${c.gain ? `; gained ${c.gain} life` : ''}`;
      break;
    }
    case 'damage':
    case 'damageSet': {
      g.damageReceived[p!.id] ??= {};
      const old = g.damageReceived[p!.id][commander!.id] ?? 0;
      g.damageReceived[p!.id][commander!.id] = bounded(c.type === 'damage' ? old + c.amount : c.value);
      if (c.type === 'damage' && c.subtractLife) {
        const life = bounded(p!.life - c.amount, -LIMIT);
        for (const id of teammates(g, p!.id)) g.players[id].life = life;
      }
      summary =
        c.type === 'damage'
          ? `${p!.name} took ${c.amount} combat damage from ${g.players[commander!.ownerId].name}'s ${commander!.label}${c.subtractLife ? `; life −${c.amount}` : ''}`
          : `${p!.name} corrected ${commander!.label} damage to ${c.value}`;
      break;
    }
    case 'cast':
    case 'castSet':
      commander!.casts = bounded(c.type === 'cast' ? commander!.casts + 1 : c.value);
      summary = `${g.players[commander!.ownerId].name}: ${commander!.label} command-zone casts ${commander!.casts}`;
      break;
    case 'customize':
      p!.name = c.name;
      p!.color = c.color;
      summary = `${c.name} updated their seat`;
      break;
    case 'editPlayer': {
      const existing = Object.values(g.commanders).filter((entry) => entry.ownerId === c.playerId);
      if (
        existing.length !== c.commanders.length ||
        new Set(c.commanders.map((entry) => entry.id)).size !== existing.length ||
        c.commanders.some((entry) => g.commanders[entry.id]?.ownerId !== c.playerId)
      )
        throw new Error('Save all of this player’s current commanders. Reopen their details and try again.');
      p!.name = c.name;
      p!.color = c.color;
      for (const entry of c.commanders) {
        const target = g.commanders[entry.id];
        target.label = entry.label;
        if (entry.card) target.card = entry.card;
        else delete target.card;
      }
      if (c.playmat) p!.playmat = c.playmat;
      else if (c.playmat === null) delete p!.playmat;
      summary = `${c.name} updated their player and commanders`;
      break;
    }
    case 'commanderName':
      commander!.label = c.label;
      if (c.card) commander!.card = c.card;
      else delete commander!.card;
      summary = `Commander renamed to ${c.label}`;
      break;
    case 'eliminate': {
      // Both heads of a Two-Headed Giant team leave, and return, together.
      const side = teammates(g, p!.id);
      for (const id of side) g.players[id].eliminated = c.eliminated;
      summary = `${side.map((id) => g.players[id].name).join(' & ')} ${
        c.eliminated ? (side.length > 1 ? 'were eliminated' : 'was eliminated') : 'returned to the game'
      }`;
      const outcome = c.eliminated ? archenemyOutcome(g) : null;
      if (outcome === 'team') summary += '. The team defeated the archenemy!';
      if (outcome === 'archenemy') summary += '. The archenemy has conquered the team!';
      break;
    }
    case 'scheme': {
      if (!g.archenemy) throw new Error('Schemes are used only in Archenemy games');
      const villain = g.players[g.archenemy.playerId];
      if (villain.eliminated) throw new Error('Restore the archenemy before setting schemes in motion');
      if (c.ongoing && g.archenemy.ongoing.length >= MAX_ONGOING_SCHEMES)
        throw new Error('Abandon an ongoing scheme before adding another');
      g.archenemy.schemes = bounded(g.archenemy.schemes + 1);
      const name = c.name ?? `Scheme ${g.archenemy.schemes}`;
      if (c.ongoing) g.archenemy.ongoing.push(name);
      summary = `${villain.name} set ${name} in motion${c.ongoing ? ' (ongoing)' : ''}`;
      break;
    }
    case 'shuffleSchemes': {
      if (!g.archenemy) throw new Error('Schemes are used only in Archenemy games');
      if (!ctx.schemeDeck?.length) throw new Error('Missing shuffled scheme deck');
      g.archenemy.deck = ctx.schemeDeck;
      g.archenemy.position = 0;
      g.archenemy.revealed = null;
      g.archenemy.sets = c.sets;
      summary = `${g.players[g.archenemy.playerId].name} shuffled a ${ctx.schemeDeck.length}-card scheme deck`;
      break;
    }
    case 'revealScheme': {
      if (!g.archenemy) throw new Error('Schemes are used only in Archenemy games');
      const villain = g.players[g.archenemy.playerId];
      if (villain.eliminated) throw new Error('Restore the archenemy before setting schemes in motion');
      if (!g.archenemy.deck?.length) throw new Error('Shuffle the scheme deck first');
      const index = nextSchemeIndex(g.archenemy);
      const card = index === null ? undefined : schemeCard(g.archenemy.deck[index]);
      if (index === null || !card) throw new Error('Every scheme in the deck is ongoing. Abandon one first.');
      if (card.ongoing && g.archenemy.ongoing.length >= MAX_ONGOING_SCHEMES)
        throw new Error('Abandon an ongoing scheme before adding another');
      g.archenemy.schemes = bounded(g.archenemy.schemes + 1);
      g.archenemy.position = (index + 1) % g.archenemy.deck.length;
      g.archenemy.revealed = card.id;
      if (card.ongoing) g.archenemy.ongoing.push(card.name);
      summary = `${villain.name} set ${card.name} in motion${card.ongoing ? ' (ongoing)' : ''}`;
      break;
    }
    case 'abandonScheme': {
      if (!g.archenemy) throw new Error('Schemes are used only in Archenemy games');
      const [name] = g.archenemy.ongoing.splice(c.index, 1);
      if (name === undefined) throw new Error('That scheme is no longer ongoing');
      // An abandoned card from the deck goes to the bottom: just behind the current top.
      const { deck } = g.archenemy;
      const card = schemeCards.find((entry) => entry.name === name);
      const from = card && deck ? deck.indexOf(card.id) : -1;
      if (deck && from >= 0) {
        let position = g.archenemy.position ?? 0;
        deck.splice(from, 1);
        if (from < position) position--;
        deck.splice(position, 0, card!.id);
        g.archenemy.position = (position + 1) % deck.length;
      }
      summary = `${g.players[g.archenemy.playerId].name} abandoned ${name}`;
      break;
    }
    case 'marker':
      if (p?.eliminated) throw new Error('Choose a player still in the game');
      g.markers[c.marker] = c.playerId;
      summary = p
        ? `${p.name} ${c.marker === 'monarch' ? 'became the monarch' : 'took the initiative'}`
        : `${c.marker === 'monarch' ? 'The monarch' : 'The initiative'} was cleared`;
      break;
    case 'venture': {
      if (!p) throw new Error('Unknown player');
      let at = p.dungeon ? dungeon(p.dungeon.id) : undefined;
      const here = at && p.dungeon ? at.rooms[p.dungeon.room] : undefined;
      if (at && here && !here.next.length) {
        // The last room is behind them: the dungeon is complete and leaves the table.
        p.dungeonsCompleted = bounded((p.dungeonsCompleted ?? 0) + 1);
        delete p.dungeon;
        summary = `${p.name} completed ${at.name}`;
        at = undefined;
        if (!c.dungeon) break;
      }
      if (!at || !here) {
        const entered = dungeon(c.dungeon);
        if (!entered) throw new Error('Choose a dungeon to enter');
        p.dungeon = { id: entered.id, room: 0 };
        summary = `${p.name} entered ${entered.name}: ${entered.rooms[0].name}`;
        break;
      }
      const room = c.room ?? (here.next.length === 1 ? here.next[0] : undefined);
      if (room === undefined || !here.next.includes(room)) throw new Error('Choose the next room');
      p.dungeon = { id: at.id, room };
      summary = `${p.name} ventured into ${at.rooms[room].name}`;
      break;
    }
    case 'leaveDungeon':
      if (!p?.dungeon) throw new Error('That player is not in a dungeon');
      delete p.dungeon;
      summary = `${p.name} left the dungeon`;
      break;
    case 'dayNight':
      if (c.value) g.markers.dayNight = c.value;
      else delete g.markers.dayNight;
      summary = c.value ? `It became ${c.value}` : 'Day and night were cleared';
      break;
    case 'declareWinner': {
      if (c.winners.some((id) => !g.players[id])) throw new Error('Unknown player');
      if (!c.winners.length && !c.draw) delete g.result;
      else g.result = { winners: c.draw ? [] : c.winners, ...(c.draw ? { draw: true } : {}) };
      summary = c.draw
        ? 'The game was recorded as a draw'
        : c.winners.length
          ? `${c.winners.map((id) => g.players[id].name).join(' & ')} recorded as the winner${c.winners.length > 1 ? 's' : ''}`
          : 'The recorded winner was cleared';
      break;
    }
    case 'shufflePlanes': {
      if (!ctx.planarDeck?.length) throw new Error('Missing shuffled planar deck');
      g.planechase = openPlane(ctx.planarDeck, c.sets);
      summary = `Planechase began on ${planeEntry(g.planechase.current)?.name ?? 'a new plane'} (${ctx.planarDeck.length}-card planar deck)`;
      break;
    }
    case 'planeswalk': {
      if (!g.planechase) throw new Error('Shuffle the planar deck first');
      const { deck, position } = g.planechase;
      // The plane left behind is already at the bottom: the deck is a cycle.
      g.planechase.current = deck[position % deck.length];
      g.planechase.position = (position + 1) % deck.length;
      g.planechase.die = null;
      summary = `The table planeswalked to ${planeEntry(g.planechase.current)?.name ?? 'a new plane'}`;
      break;
    }
    case 'resetPlanarCost':
      if (!g.planechase) throw new Error('Shuffle the planar deck first');
      if (g.settings.turnTracking) throw new Error('Advance the turn to reset the roll cost');
      g.planechase.rolls = 0;
      delete g.planechase.effectRolls;
      g.planechase.die = null;
      summary = 'New turn · planar die cost reset';
      break;
    case 'planarDie': {
      if (!g.planechase) throw new Error('Shuffle the planar deck first');
      if (ctx.planarRoll === undefined) throw new Error('Missing recorded planar die roll');
      const face = planarFaces[ctx.planarRoll % planarFaces.length];
      g.planechase.die = face;
      // A second identical face must still produce a distinct, undoable roll.
      if (c.effect) g.planechase.effectRolls = bounded((g.planechase.effectRolls ?? 0) + 1);
      else g.planechase.rolls = bounded(g.planechase.rolls + 1);
      summary = `${ctx.actor === 'This device' ? 'The planar die' : `${ctx.actor}’s planar die`} came up ${
        face === 'blank' ? 'blank' : face === 'chaos' ? 'chaos' : 'planeswalk'
      }${c.effect ? ' (card effect)' : ''}`;
      break;
    }
    case 'endPlanechase':
      if (!g.planechase) throw new Error('Planechase is not in use');
      delete g.planechase;
      summary = 'The planar deck was put away';
      break;
    case 'turn':
      if (p?.eliminated) throw new Error('Choose a player still in the game');
      bankTurn(g, ctx.now);
      g.turn = {
        playerId: c.playerId,
        number: c.advance ? bounded(g.turn.number + 1) : c.playerId ? Math.max(1, g.turn.number) : 0,
        ...(c.playerId ? { startedAt: ctx.now } : {}),
      };
      // Each turn starts with a fresh count of planar die rolls.
      if (g.planechase && c.advance) {
        g.planechase.rolls = 0;
        delete g.planechase.effectRolls;
        g.planechase.die = null;
      }
      summary = `Turn ${g.turn.number}: ${p?.name ?? 'cleared'}`;
      break;
    case 'turnTracking':
      // Time is counted only while tracking is on: close the interval, or open a fresh one.
      if (!c.enabled) bankTurn(g, ctx.now);
      else if (!g.settings.turnTracking && g.turn.playerId) g.turn.startedAt = ctx.now;
      g.settings.turnTracking = c.enabled;
      summary = `Turn tracking ${c.enabled ? 'enabled' : 'disabled'}`;
      break;
    case 'timer':
      if (c.action === 'pause' && g.timer.pausedAt === null) g.timer.pausedAt = ctx.now;
      if (c.action === 'resume' && g.timer.pausedAt !== null) {
        g.timer.pausedMs += Math.max(0, ctx.now - g.timer.pausedAt);
        // The turn clock stops with the timer, so the pause is not part of the turn.
        if (g.turn.startedAt !== undefined)
          g.turn.startedAt = Math.min(
            ctx.now,
            g.turn.startedAt + Math.max(0, ctx.now - Math.max(g.timer.pausedAt, g.turn.startedAt)),
          );
        g.timer.pausedAt = null;
      }
      summary = `Timer ${c.action === 'pause' ? 'paused' : 'resumed'}`;
      break;
    case 'trackers':
      g.settings.counters = [...new Set(c.counters)];
      g.settings.markerTrackers = [...new Set(c.markerTrackers)];
      summary = 'Manual trackers updated';
      break;
    case 'end':
      bankTurn(g, ctx.now);
      g.status = 'ended';
      g.endedAt = ctx.now;
      g.timer.pausedAt ??= ctx.now;
      summary = 'Game ended';
      break;
    case 'reopen':
      if ((recoveryDeadline(g) ?? 0) <= ctx.now)
        throw new Error('This game’s 24-hour recovery window has ended.');
      g.status = 'active';
      g.endedAt = null;
      summary = 'Game reopened';
      break;
    case 'rematch':
      if (!ctx.newGameId) throw new Error('Missing new game identity');
      g.id = ctx.newGameId;
      g.status = 'active';
      g.endedAt = null;
      for (const player of Object.values(g.players)) {
        player.life = startingLife(g.settings, isArchenemy(g, player.id));
        player.poison = 0;
        player.counters = {};
        player.eliminated = false;
        delete player.dungeon;
        delete player.dungeonsCompleted;
      }
      for (const cmdr of Object.values(g.commanders)) cmdr.casts = 0;
      g.damageReceived = {};
      g.markers = { monarch: null, initiative: null };
      g.turn = g.archenemy
        ? { playerId: g.archenemy.playerId, number: 1, startedAt: ctx.now }
        : { playerId: null, number: 0 };
      delete g.result;
      delete g.turnTime;
      if (g.planechase) {
        const { sets } = g.planechase;
        if (ctx.planarDeck?.length) g.planechase = openPlane(ctx.planarDeck, sets);
        else delete g.planechase;
      }
      g.lifeLog = [{ t: ctx.now, l: g.order.map((id) => startingLife(g.settings, isArchenemy(g, id))) }];
      if (g.archenemy) {
        const { playerId, sets } = g.archenemy;
        // A rematch reshuffles the same sets when the caller supplied a fresh deck.
        g.archenemy =
          sets && ctx.schemeDeck?.length
            ? { playerId, schemes: 0, ongoing: [], deck: ctx.schemeDeck, position: 0, revealed: null, sets }
            : { playerId, schemes: 0, ongoing: [] };
      }
      g.timer = { startedAt: ctx.now, pausedAt: null, pausedMs: 0 };
      g.rolls = [];
      g.history = [];
      g.undo = [];
      g.redo = [];
      summary = 'A new game began';
      break;
    case 'undo':
    case 'redo': {
      const stack = c.type === 'undo' ? g.undo : g.redo,
        frame = stack.pop();
      if (!frame) throw new Error(`Nothing to ${c.type}`);
      patch(g, frame.changes, c.type === 'redo');
      if (
        previous.status === 'ended' &&
        g.status === 'active' &&
        previous.endedAt !== null &&
        (recoveryDeadline(previous) ?? 0) <= ctx.now
      )
        throw new Error('This game’s 24-hour recovery window has ended.');
      (c.type === 'undo' ? g.redo : g.undo).push(frame);
      summary = `${c.type === 'undo' ? 'Undid' : 'Redid'}: ${frame.summary}`;
      break;
    }
    case 'roll':
      if (!ctx.roll) throw new Error('Missing recorded roll');
      g.rolls = [ctx.roll, ...g.rolls].slice(0, 30);
      summary = '';
      break;
  }
  g.revision++;
  if (c.type !== 'rematch') logLife(previous, g, ctx.now);
  if (!['undo', 'redo', 'rematch', 'roll'].includes(c.type)) {
    const changes = diff(core(previous), core(g));
    if (!changes.length) throw new Error('No change to record');
    const last = g.undo.at(-1);
    if (
      groupId &&
      last?.groupId === groupId &&
      last.actorId === ctx.actorId &&
      last.revision === previous.revision
    ) {
      const original = structuredClone(previous);
      patch(original, last.changes, false);
      last.changes = diff(core(original), core(g));
      last.revision = g.revision;
      if (c.type === 'adjust') {
        const beforePlayer = original.players[c.playerId];
        const before =
          c.field === 'life' || c.field === 'poison'
            ? beforePlayer[c.field]
            : (beforePlayer.counters[c.field] ?? 0);
        const after = c.field === 'life' || c.field === 'poison' ? p![c.field] : (p!.counters[c.field] ?? 0);
        summary = `${p!.name} ${after >= before ? 'gained' : 'lost'} ${Math.abs(after - before)} ${c.field}`;
      }
      last.summary = summary;
      if (g.history.at(-1)?.groupId === groupId) g.history.pop();
    } else
      g.undo = [...g.undo, { changes, actorId: ctx.actorId, groupId, summary, revision: g.revision }].slice(
        -60,
      );
    g.redo = [];
  }
  if (c.type === 'roll') g.redo = [];
  if (summary)
    g.history = [
      ...g.history,
      {
        id: ctx.id,
        actorId: ctx.actorId,
        actor: ctx.actor,
        operationId: ctx.operationId,
        ...(c.type === 'damage' && c.amount > 0
          ? { combat: { playerId: c.playerId, commanderId: c.commanderId } }
          : {}),
        summary,
        at: ctx.now,
        revision: g.revision,
        groupId,
      },
    ].slice(-200);
  return gameSchema.parse(g);
}
export function warnings(g: Game, playerId: string): string[] {
  const p = g.players[playerId];
  return [
    p.life <= 0 ? 'Life ≤ 0' : '',
    g.settings.poison && p.poison >= g.settings.poisonThreshold ? `${p.poison} poison` : '',
    g.settings.commander &&
    Object.values(g.damageReceived[playerId] ?? {}).some((amount) => amount >= g.settings.commanderThreshold)
      ? 'Commander damage'
      : '',
  ].filter(Boolean);
}
export function elapsed(g: Game, now: number) {
  return Math.max(0, (g.timer.pausedAt ?? now) - g.timer.startedAt - g.timer.pausedMs);
}
/** The shuffled deck a command needs, if any. Like rolls, the applier draws it once and records it. */
export function makeSchemeDeck(g: Game, c: Command, rng: (max: number) => number): string[] | undefined {
  if (c.type === 'shuffleSchemes') return shuffleSchemeDeck(c.sets, rng);
  if (c.type === 'rematch' && g.archenemy?.sets) return shuffleSchemeDeck(g.archenemy.sets, rng);
  return undefined;
}
export function makePlanarDeck(g: Game, c: Command, rng: (max: number) => number): string[] | undefined {
  if (c.type === 'shufflePlanes') return shufflePlanarDeck(c.sets, rng);
  if (c.type === 'rematch' && g.planechase) return shufflePlanarDeck(g.planechase.sets, rng);
  return undefined;
}
export function makePlanarRoll(c: Command, rng: (max: number) => number): number | undefined {
  return c.type === 'planarDie' ? rng(planarFaces.length) : undefined;
}
export function makeRoll(
  g: Game,
  c: Extract<Command, { type: 'roll' }>,
  ctx: Pick<Context, 'id' | 'now' | 'actor'>,
  rng: (max: number) => number,
): Roll {
  if (c.playerId && !g.players[c.playerId]) throw new Error('Unknown player');
  const candidates = g.order.filter((id) => !g.players[id].eliminated);
  const roll: Roll = {
    id: ctx.id,
    kind: c.kind,
    sides: c.sides,
    values: [],
    candidates: [],
    rounds: [],
    winner: null,
    at: ctx.now,
    actor: ctx.actor,
    ...((c.kind === 'dice' || c.kind === 'coin' || c.kind === 'opponent') && c.playerId
      ? { playerId: c.playerId }
      : {}),
  };
  if (c.kind === 'opponent') {
    if (!c.playerId) throw new Error('Choose who is picking an opponent');
    const opponents = opponentsOf(g, c.playerId).filter((id) => !g.players[id].eliminated);
    if (!opponents.length) throw new Error('No opponents are left to choose from');
    roll.sides = 20;
    roll.candidates = opponents;
    roll.winner = opponents[rng(opponents.length)];
    return roll;
  }
  if (c.kind === 'dice') roll.values = Array.from({ length: c.count }, () => rng(c.sides) + 1);
  if (c.kind === 'coin') {
    roll.sides = 2;
    roll.values = [rng(2) + 1];
  }
  if (c.kind === 'first' || c.kind === 'd20-each') {
    if (!candidates.length) throw new Error('Restore a player before choosing who starts');
    roll.candidates = candidates;
    if (c.kind === 'first') roll.winner = candidates[rng(candidates.length)];
    else {
      let tied = candidates;
      do {
        const round = tied.map((playerId) => ({ playerId, value: rng(20) + 1 }));
        roll.rounds.push(round);
        const high = Math.max(...round.map((r) => r.value));
        tied = round.filter((r) => r.value === high).map((r) => r.playerId);
      } while (tied.length > 1 && roll.rounds.length < 64);
      if (tied.length > 1) throw new Error('Too many ties. Roll again.');
      roll.winner = tied[0];
    }
  }
  return roll;
}
export function isRelative(c: Command) {
  return ['adjust', 'damage', 'cast', 'roll', 'scheme', 'revealScheme', 'planarDie'].includes(c.type);
}
export function commandSeat(g: Game, c: Command): string | undefined {
  if (['scheme', 'revealScheme', 'shuffleSchemes', 'abandonScheme'].includes(c.type))
    return g.archenemy?.playerId;
  return 'playerId' in c && c.playerId
    ? c.playerId
    : 'commanderId' in c
      ? g.commanders[c.commanderId]?.ownerId
      : undefined;
}
