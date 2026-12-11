import { describe, expect, it } from 'vitest';
import {
  createGame,
  defaultSetup,
  archenemySetup,
  twoHeadedGiantSetup,
  nextTurnPlayer,
  groupLifeTotals,
  reduceGame,
} from '../src/shared/game.js';
import { newId } from '../src/shared/random.js';
import { LIMIT, gameSchema, type Command, type Game } from '../src/shared/schema.js';
import { planes } from '../src/shared/planes.js';
import {
  correctResult,
  winnerOptions,
  statRecord,
  mergeStats,
  summarize,
} from '../src/client/features/stats.js';
import { lifeSummary } from '../src/client/features/gameRecap.js';

function apply(g: Game, command: Command, planarDeck?: string[]) {
  return reduceGame(g, command, {
    id: newId(),
    operationId: newId(),
    actorId: 'guest',
    actor: 'Alex',
    now: 5000,
    planarRoll: 1,
    planarDeck,
    newGameId: newId(),
  });
}

describe('turns and shared life', () => {
  it('advances from the original seat when the current player is out, skips seats and wraps', () => {
    const g = createGame(defaultSetup(), newId, 1000);
    const [a, b, c, d] = g.order;
    expect(nextTurnPlayer(g)).toBe(a);
    g.turn.playerId = b;
    g.players[b].eliminated = true;
    expect(nextTurnPlayer(g)).toBe(c);
    g.players[c].eliminated = true;
    expect(nextTurnPlayer(g)).toBe(d);
    g.players[d].eliminated = true;
    expect(nextTurnPlayer(g)).toBe(a);
    g.players[a].eliminated = true;
    expect(nextTurnPlayer(g)).toBeNull();
  });
  it('keeps the position of an eliminated team and alternates Archenemy turns', () => {
    const g = createGame(twoHeadedGiantSetup(6), newId, 1000);
    g.turn.playerId = g.order[3];
    const out = apply(g, { type: 'eliminate', playerId: g.order[2], eliminated: true });
    expect(nextTurnPlayer(out)).toBe(g.order[4]);
    expect(nextTurnPlayer(apply(out, { type: 'undo' }))).toBe(g.order[4]);
    const arch = createGame(archenemySetup(4, 2), newId, 1000);
    expect(nextTurnPlayer(arch)).toBe(arch.order[0]);
    arch.turn.playerId = arch.order[0];
    arch.players[arch.order[0]].eliminated = true;
    expect(nextTurnPlayer(arch)).toBe(arch.order[2]);
  });
  it('uses one total per pool for the preview, caster gain, validation and undo', () => {
    const g = createGame(twoHeadedGiantSetup(), newId, 1000);
    const [a, , c, d] = g.order;
    const command = { type: 'groupLife' as const, casterId: a, targetIds: [c, d], loss: 3, gain: 4 };
    expect(groupLifeTotals(g, { ...command, targetIds: [c] })[1].after).toBe(27);
    const preview = groupLifeTotals(g, command);
    expect(preview.map((row) => [row.name, row.after])).toEqual([
      ['Team A', 34],
      ['Team B', 24],
    ]);
    const result = apply(g, command);
    for (const row of preview) for (const id of row.ids) expect(result.players[id].life).toBe(row.after);
    expect(apply(result, { type: 'undo' }).players).toEqual(g.players);
    const overflow = { ...command, loss: LIMIT };
    expect(groupLifeTotals(g, overflow)[1].after).toBeLessThan(-LIMIT);
    expect(() => apply(g, overflow)).toThrow(/whole number/);
  });
});

describe('plane opening and rolls', () => {
  it('skips phenomena only on the opening draw, including a rematch', () => {
    const [x, y] = planes.filter((p) => p.phenomenon);
    const [a, b] = planes.filter((p) => !p.phenomenon);
    const deck = [x.id, y.id, a.id, b.id];
    const g = apply(createGame(defaultSetup(), newId, 1000), { type: 'shufflePlanes', sets: ['pca'] }, deck);
    for (const start of [g, apply(g, { type: 'rematch' }, deck)]) {
      expect(start.planechase?.current).toBe(a.id);
      const next = apply(start, { type: 'planeswalk' });
      expect(next.planechase?.current).toBe(b.id);
      expect(apply(next, { type: 'planeswalk' }).planechase?.current).toBe(x.id);
    }
    expect(() => apply(g, { type: 'shufflePlanes', sets: ['pca'] }, [x.id])).toThrow(/needs a plane/);
  });
  it('keeps costs through same-face effects, planeswalk and undo, with a host reset for untracked turns', () => {
    const g = apply(
      createGame(defaultSetup(), newId, 1000),
      { type: 'shufflePlanes', sets: ['pca'] },
      planes.slice(0, 8).map((p) => p.id),
    );
    let current = apply(apply(g, { type: 'planarDie' }), { type: 'planarDie' });
    current = apply(current, { type: 'planeswalk' });
    for (let i = 0; i < 2; i++) current = apply(current, { type: 'planarDie', effect: true });
    expect(current.planechase).toMatchObject({ rolls: 2, effectRolls: 2 });
    const reset = apply(current, { type: 'resetPlanarCost' });
    expect(reset.planechase?.rolls).toBe(0);
    expect(apply(reset, { type: 'undo' }).planechase).toEqual(current.planechase);
    const tracked = apply(current, { type: 'turnTracking', enabled: true });
    expect(() => apply(tracked, { type: 'resetPlanarCost' })).toThrow(/advance/i);
    expect(apply(tracked, { type: 'turn', playerId: g.order[0], advance: true }).planechase?.rolls).toBe(0);
  });
});
describe('stats and recap', () => {
  it('credits a whole side, including after export and import', () => {
    for (const setup of [twoHeadedGiantSetup(), archenemySetup(4, 0)]) {
      setup.seats[2].commanders = ['Atraxa'];
      const game = createGame(setup, newId, 1000);
      const record = statRecord(game, 'room', 5000);
      const { groups } = winnerOptions(record);
      expect(groups).toHaveLength(2);
      const corrected = correctResult(record, groups[1].seats.join(','));
      const saved = mergeStats([], JSON.parse(JSON.stringify([corrected]))).records[0];
      expect(winnerOptions(saved).groups).toEqual(groups);
      expect(summarize([saved]).players.filter((p) => p.wins)).toHaveLength(groups[1].seats.length);
      expect(summarize([saved]).commanders[0].wins).toBe(1);
      expect(correctResult(saved, 'draw').players.every((p) => !p.winner)).toBe(true);
      expect(correctResult(saved, '').draw).toBeUndefined();
    }
  });
  it('keeps legacy records editable by seat even when names repeat', () => {
    const old = statRecord(createGame(defaultSetup(), newId, 1000), 'local', 5000);
    old.players[1].name = old.players[0].name;
    const result = correctResult(old, '1,3');
    expect(winnerOptions(result)).toMatchObject({ value: '1,3', hasSides: false });
    expect(result.players.map((p) => p.winner)).toEqual([false, true, false, true]);
  });
  it('finds the largest recorded life change and fits negative totals', () => {
    const summary = lifeSummary({
      from: 0,
      to: 10,
      points: [
        { t: 0, l: [40, 40] },
        { t: 5, l: [43, 40] },
        { t: 8, l: [42, -2] },
      ],
    });
    expect(summary.swing).toEqual({ index: 1, delta: -42, t: 8, after: -2 });
    expect([summary.x(5), summary.y(-2), summary.y(43)]).toEqual([0.5, 1, 0]);
  });
  it('marks confirmed combat distinctly from corrections and undo', () => {
    const g = createGame(defaultSetup(), newId, 1000);
    const playerId = g.order[1],
      commanderId = Object.keys(g.commanders)[0];
    const hit = apply(g, { type: 'damage', playerId, commanderId, amount: 4, subtractLife: true });
    expect(gameSchema.parse(hit).history.at(-1)?.combat).toEqual({ playerId, commanderId });
    expect(
      apply(hit, { type: 'damageSet', playerId, commanderId, value: 8 }).history.at(-1)?.combat,
    ).toBeUndefined();
    expect(apply(hit, { type: 'undo' }).history.at(-1)?.combat).toBeUndefined();
  });
});
