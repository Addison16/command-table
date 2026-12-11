import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useApp } from '../app/store.js';

type Trail = { revision: number; color: string; style: CSSProperties };

/** Only the latest confirmed combat command can fire a trail. A correction, history
 * replay, reconnect or an optimistic edit never produces a second hit. */
export function BoardEffects() {
  const game = useApp((s) => s.confirmed);
  const previous = useRef(game);
  const [trail, setTrail] = useState<Trail>();
  useEffect(() => {
    const prior = previous.current;
    previous.current = game;
    const entry = game?.history.at(-1);
    if (
      !game ||
      !prior ||
      prior.id !== game.id ||
      prior.revision + 1 !== game.revision ||
      !entry?.combat ||
      entry.revision !== game.revision ||
      document.hidden ||
      document.documentElement.dataset.effects !== 'full' ||
      matchMedia('(prefers-reduced-motion: reduce)').matches
    )
      return;
    const { playerId, commanderId } = entry.combat;
    const commander = game.commanders[commanderId];
    if (!commander || !game.players[playerId]) return;
    // Let the quick damage sheet close before measuring the board.
    const timer = window.setTimeout(() => {
      if (document.hidden || document.querySelector('[role="dialog"]')) return;
      const tile = (id: string) => document.querySelector<HTMLElement>(`.board [data-player-id="${id}"]`);
      const start = tile(commander.ownerId)?.querySelector('.seat-index')?.getBoundingClientRect();
      const end = tile(playerId)?.querySelector('[data-status="commander-damage"]')?.getBoundingClientRect();
      const box = tile(playerId)?.closest('.board')?.getBoundingClientRect();
      if (
        !start ||
        !end ||
        !box ||
        [start, end].some(
          (r) =>
            !r.width || r.top < box.top || r.bottom > box.bottom || r.left < box.left || r.right > box.right,
        )
      )
        return;
      const x = start.x + start.width / 2,
        y = start.y + start.height / 2;
      const dx = end.x + end.width / 2 - x,
        dy = end.y + end.height / 2 - y;
      setTrail({
        revision: game.revision,
        color: game.players[commander.ownerId].color,
        style: {
          left: x,
          top: y,
          width: Math.hypot(dx, dy),
          transform: `rotate(${Math.atan2(dy, dx)}rad)`,
        } as CSSProperties,
      });
    }, 180);
    return () => clearTimeout(timer);
  }, [game]);
  useEffect(() => {
    if (!trail) return;
    const clear = () => setTrail(undefined);
    const timer = setTimeout(clear, 820);
    document.addEventListener('scroll', clear, true);
    document.addEventListener('visibilitychange', clear);
    window.addEventListener('resize', clear);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('scroll', clear, true);
      document.removeEventListener('visibilitychange', clear);
      window.removeEventListener('resize', clear);
    };
  }, [trail]);
  if (!trail) return null;
  return (
    <div
      key={trail.revision}
      aria-hidden="true"
      className={`combat-trail ${trail.color}`}
      style={trail.style}
    >
      <i className="combat-beam" />
      <i className="combat-impact" />
    </div>
  );
}
