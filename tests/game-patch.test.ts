import { describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { createGame, defaultSetup, makeRoll, reduceGame } from '../src/shared/game.js';
import { applyGamePatch, diffGame } from '../src/shared/gamePatch.js';
import { gameSchema, type Command, type Game } from '../src/shared/schema.js';

const wire = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const step = (game: Game, command: Command, at: number, groupId?: string) =>
  // The server reparses the stored game, so no object is shared between two states.
  wire(
    reduceGame(game, command, {
      id: randomUUID(),
      operationId: randomUUID(),
      now: at,
      actorId: 'host',
      actor: 'Host',
      groupId,
      roll:
        command.type === 'roll'
          ? makeRoll(game, command, { id: randomUUID(), now: at, actor: 'Host' }, () => 3)
          : undefined,
    }),
  );

describe('shared-room game patches', () => {
  it('rebuilds every state of a long game exactly, past the history and undo limits', () => {
    let game = wire(createGame(defaultSetup(), randomUUID, 1000));
    let phone = game;
    let full = 0,
      sent = 0;
    const group = randomUUID();
    for (let i = 0; i < 320; i++) {
      const playerId = game.order[i % 4];
      const command: Command =
        i % 17 === 5
          ? { type: 'undo' }
          : i % 17 === 6
            ? { type: 'redo' }
            : i % 13 === 0
              ? { type: 'roll', kind: 'dice', sides: 20, count: 2 }
              : i % 11 === 0
                ? { type: 'marker', marker: 'monarch', playerId }
                : i % 29 === 0
                  ? { type: 'turn', playerId, advance: true }
                  : { type: 'adjust', playerId, field: i % 3 ? 'life' : 'poison', delta: 1 };
      const next = step(game, command, 2000 + i * 900, i % 5 ? undefined : group);
      const patch = wire(diffGame(game, next)!);
      phone = applyGamePatch(phone, patch);
      expect(phone).toEqual(next);
      if (i > 250) {
        full += JSON.stringify(next).length;
        sent += JSON.stringify(patch).length;
      }
      game = next;
    }
    expect(gameSchema.safeParse(phone).success).toBe(true);
    expect(game.history).toHaveLength(200);
    expect(sent).toBeLessThan(full / 10);
  });
  it('covers added and removed optional fields and refuses a patch for another state', () => {
    const base = wire(createGame(defaultSetup(), randomUUID, 1000));
    const won: Game = { ...base, revision: 1, result: { winners: [base.order[0]] } };
    expect(applyGamePatch(base, wire(diffGame(base, won)!))).toEqual(won);
    const cleared: Game = { ...base, revision: 2 };
    const patch = wire(diffGame(won, cleared)!);
    expect(applyGamePatch(won, patch)).toEqual(cleared);
    expect(() => applyGamePatch(base, patch)).toThrow('does not follow');
    expect(() => applyGamePatch(undefined, patch)).toThrow('does not follow');
    expect(diffGame(base, wire(createGame(defaultSetup(), randomUUID, 1000)))).toBeUndefined();
  });
});
