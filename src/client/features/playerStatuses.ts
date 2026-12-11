import type { Game } from '../../shared/schema.js';
import { schemeCard } from '../../shared/schemes.js';

export type PlayerStatus = {
  kind: 'commander-damage' | 'poison' | 'tax' | 'scheme' | 'counter';
  key: string;
  label: string;
  value: string;
  description: string;
  warning: boolean;
  progress?: { source: string; percent: number; threshold: number };
};

/** Damage and tax shortcuts stay visible at zero; separate commanders never combine. */
export function playerStatuses(game: Game, playerId: string): PlayerStatus[] {
  const player = game.players[playerId];
  if (!player) return [];
  const statuses: PlayerStatus[] = [];
  if (game.archenemy?.playerId === playerId) {
    const { schemes, ongoing } = game.archenemy;
    const revealed = schemeCard(game.archenemy.revealed);
    statuses.push({
      kind: 'scheme',
      key: 'scheme',
      label: ongoing.length ? `ARCHENEMY · ${ongoing.length} ONGOING` : 'ARCHENEMY · SCHEMES',
      value: String(schemes),
      description: `${schemes} ${schemes === 1 ? 'scheme' : 'schemes'} set in motion.${revealed ? ` Latest: ${revealed.name}.` : ''}${ongoing.length ? ` Ongoing: ${ongoing.join(', ')}.` : ''}`,
      warning: false,
    });
  }
  const commanders = Object.values(game.commanders);
  if (game.settings.commander) {
    const received = commanders
      .map((commander) => ({ commander, amount: game.damageReceived[playerId]?.[commander.id] ?? 0 }))
      .filter(({ amount }) => amount > 0);
    const highest = Math.max(0, ...received.map(({ amount }) => amount));
    const sources = received
      .map(
        ({ commander, amount }) => `${game.players[commander.ownerId].name}'s ${commander.label}: ${amount}`,
      )
      .join('; ');
    statuses.push({
      kind: 'commander-damage',
      key: 'commander-damage',
      label: 'DAMAGE',
      value: String(highest),
      ...(highest
        ? {
            progress: {
              source: game.players[received.find((row) => row.amount === highest)!.commander.ownerId].color,
              percent: Math.min(100, (highest * 100) / game.settings.commanderThreshold),
              threshold: game.settings.commanderThreshold,
            },
          }
        : {}),
      description: `Highest commander damage received from one commander: ${highest}. ${sources ? `Recorded damage: ${sources}.` : 'No commander damage recorded.'} Warning at ${game.settings.commanderThreshold} from one commander.`,
      warning: highest >= game.settings.commanderThreshold,
    });
  }
  if (game.settings.poison && player.poison > 0) {
    statuses.push({
      kind: 'poison',
      key: 'poison',
      label: 'POISON',
      value: String(player.poison),
      description: `${player.name}: ${player.poison} poison counters. Warning at ${game.settings.poisonThreshold}.`,
      warning: player.poison >= game.settings.poisonThreshold,
    });
  }
  if (game.settings.commander) {
    const owned = commanders.filter((commander) => commander.ownerId === playerId);
    owned.forEach((commander, index) => {
      const tax = commander.casts * 2;
      statuses.push({
        kind: 'tax',
        key: `tax:${commander.id}`,
        label: owned.length === 1 ? 'TAX' : `TAX ${index === 0 ? 'I' : 'II'}`,
        value: `+${tax}`,
        description: `${commander.label}: next command-zone cast costs +${tax} additional generic mana (${commander.casts} previous command-zone ${commander.casts === 1 ? 'cast' : 'casts'}).`,
        warning: false,
      });
    });
  }
  // Optional counters stay out of the way until a player actually has some.
  for (const counter of game.settings.counters) {
    const value = player.counters[counter] ?? 0;
    if (value > 0)
      statuses.push({
        kind: 'counter',
        key: `counter:${counter}`,
        label: counter.toUpperCase(),
        value: String(value),
        description: `${player.name}: ${value} ${counter}.`,
        warning: false,
      });
  }
  return statuses;
}
