import { describe, expect, it } from 'vitest';
import { createGame, defaultSetup } from '../src/shared/game.js';
import { isPersonalTable, lastTable, tableSummary } from '../src/client/features/lastTable.js';

const named = () => {
  const setup = defaultSetup(5);
  ['Mira', 'Jo', 'Sam', 'Ana', 'Lee'].forEach((name, i) => (setup.seats[i].name = name));
  return setup;
};
describe('same table again', () => {
  it('remembers a named table and lets a quick default game pass it by', () => {
    let n = 0;
    const id = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
    const regulars = named();
    expect(isPersonalTable(defaultSetup())).toBe(false);
    expect(isPersonalTable(regulars)).toBe(true);
    expect(lastTable(createGame(regulars, id, 1), undefined)?.seats.map((s) => s.name)).toEqual(
      regulars.seats.map((s) => s.name),
    );
    expect(lastTable(createGame(defaultSetup(), id, 1), regulars)).toBe(regulars);
    expect(lastTable(undefined, undefined)).toBeUndefined();
    const commanders = defaultSetup();
    commanders.seats[0].commanders = ['Atraxa'];
    expect(isPersonalTable(commanders)).toBe(true);
    expect(tableSummary(regulars)).toBe('Mira, Jo, Sam, 2 more · 40 life');
  });
});
