import { setupFromGame } from '../../shared/game.js';
import type { Game, Setup } from '../../shared/schema.js';

/** True once someone has named a player, chosen a commander or picked artwork. */
export const isPersonalTable = (setup: Setup) =>
  setup.seats.some(
    (seat) =>
      !/^Player \d$/.test(seat.name) ||
      seat.commanders.some((name) => !/^Commander \d$/.test(name)) ||
      !!seat.playmat ||
      !!seat.commanderCards?.some(Boolean),
  );

/** The table to offer again: this device's latest game if it was personal, else the remembered one. */
export function lastTable(game: Game | undefined, remembered: Setup | undefined): Setup | undefined {
  const current = game && setupFromGame(game);
  return current && isPersonalTable(current) ? current : remembered;
}

export function tableSummary(setup: Setup) {
  const names = setup.seats.map((seat) => seat.name);
  const shown = names.length > 4 ? [...names.slice(0, 3), `${names.length - 3} more`] : names;
  return `${shown.join(', ')} · ${setup.settings.startingLife} life`;
}
