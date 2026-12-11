import { useState } from 'react';
import { act, canEdit, useApp } from '../app/store.js';
import { ask, Field, Icon, Sheet } from '../components/ui.js';
import { dungeon, dungeons, type Dungeon, type DungeonId } from '../../shared/dungeons.js';
import '../styles/extras.css';

/** The bundled decks list rooms in topological order. Shorter routes keep
 * their own column until the branches merge at the final room. */
function mapRooms({ rooms }: Dungeon) {
  const depths = rooms.map(() => 0);
  rooms.forEach((room, i) =>
    room.next.forEach((j) => {
      depths[j] = Math.max(depths[j], depths[i] + 1);
    }),
  );
  const last = Math.max(...depths);
  const positions = depths.map((depth, i) => {
    const peers = depths.flatMap((d, j) => (d === depth ? [j] : []));
    const x = ((peers.indexOf(i) + 0.5) * 100) / peers.length;
    return { x, y: depth * 63 + 27 };
  });
  return { positions, height: last * 63 + 54 };
}

function DungeonMap({
  current,
  here,
  editable,
  enter,
}: {
  current: Dungeon;
  here: number;
  editable: boolean;
  enter: (index: number) => void;
}) {
  const { positions, height } = mapRooms(current);
  const room = current.rooms[here];
  return (
    <>
      <div className="dungeon-path" style={{ height }} role="group" aria-label={current.name + ' paths'}>
        <svg aria-hidden="true" width="100%" height={height}>
          {current.rooms.flatMap((entry, i) =>
            entry.next.map((j) => (
              <line
                key={i + '-' + j}
                className={i === here ? 'lit' : ''}
                x1={positions[i].x + '%'}
                x2={positions[j].x + '%'}
                y1={positions[i].y}
                y2={positions[j].y}
              />
            )),
          )}
        </svg>
        {positions.map(({ x, y }, i) => {
          const name = current.rooms[i].name;
          const exit = room.next.includes(i);
          return (
            <button
              key={i}
              type="button"
              aria-current={i === here ? 'step' : undefined}
              className={exit ? 'exit' : ''}
              style={{ left: x + '%', top: y }}
              disabled={!exit || !editable}
              aria-label={`${i + 1} · ${exit ? 'Venture into ' : ''}${name}`}
              onClick={() => enter(i)}
            >
              {i + 1}
            </button>
          );
        })}
        <span
          className="dungeon-marker"
          style={{ left: positions[here].x + '%', top: positions[here].y }}
          aria-hidden="true"
        />
      </div>
      <p className="room-current" role="status">
        <strong>
          {here + 1} · {room.name}
        </strong>{' '}
        {room.text}
      </p>
    </>
  );
}

/** Venture into the dungeon: each player's marker, room by room. Players move their own. */
export function Dungeons({ onClose }: { onClose: () => void }) {
  const game = useApp((s) => s.game)!,
    pending = useApp((s) => s.pending),
    seatId = useApp((s) => s.room?.me.seatId);
  const [chosen, setChosen] = useState(() => seatId ?? game.turn.playerId ?? game.order[0]);
  const playerId = game.players[chosen] ? chosen : game.order[0];
  const player = game.players[playerId];
  const editable = canEdit(playerId) && game.status === 'active' && pending === 0;
  const current = dungeon(player.dungeon?.id);
  const room = current && player.dungeon ? current.rooms[player.dungeon.room] : undefined;
  const venture = (change: { dungeon?: DungeonId; room?: number } = {}) =>
    void act({ type: 'venture', playerId, ...change });
  const elsewhere = game.order.filter((id) => id !== playerId && game.players[id].dungeon);
  return (
    <Sheet
      title="Dungeons"
      description="Venture into the dungeon and keep each player’s place, room by room."
      onClose={onClose}
    >
      <Field label="Player">
        <select value={playerId} onChange={(event) => setChosen(event.target.value)}>
          {game.order.map((id) => (
            <option key={id} value={id}>
              {game.players[id].name}
            </option>
          ))}
        </select>
      </Field>
      <p className="hint" data-testid="dungeons-completed">
        {player.dungeonsCompleted
          ? `${player.name} has completed ${player.dungeonsCompleted} ${player.dungeonsCompleted === 1 ? 'dungeon' : 'dungeons'} this game.`
          : `${player.name} has not completed a dungeon this game.`}
      </p>
      {current && room ? (
        <>
          <section className="dungeon" aria-label={current.name}>
            <h3>{current.name}</h3>
            <p className="hint">The ring marks your room. Choose a gold path to venture.</p>
            <DungeonMap
              key={playerId + current.id}
              current={current}
              here={player.dungeon!.room}
              editable={editable}
              enter={(index) => venture({ room: index })}
            />
            <details>
              <summary>All rooms & rules</summary>
              <ol>
                {current.rooms.map((entry, index) => (
                  <li
                    key={entry.name}
                    className={
                      index === player.dungeon!.room ? 'here' : room.next.includes(index) ? 'next' : ''
                    }
                    aria-current={index === player.dungeon!.room ? 'step' : undefined}
                  >
                    <strong>
                      {index + 1} · {entry.name}
                    </strong>
                    <span>{entry.text}</span>
                  </li>
                ))}
              </ol>
            </details>
          </section>
          <div className="dungeon-actions" role="group" aria-label="Venture">
            {room.next.length ? (
              room.next.map((index) => (
                <button
                  key={index}
                  className="primary"
                  disabled={!editable}
                  onClick={() => venture({ room: index })}
                >
                  <span aria-hidden="true">{index + 1} · </span>
                  {current.rooms[index].name}
                </button>
              ))
            ) : (
              <button className="primary" disabled={!editable} onClick={() => venture()}>
                <Icon name="check" />
                Complete {current.name}
              </button>
            )}
          </div>
          <button
            className="text-button full"
            disabled={!editable}
            onClick={async () => {
              if (await ask('Leave this dungeon?', 'The marker is removed without completing the dungeon.'))
                void act({ type: 'leaveDungeon', playerId });
            }}
          >
            Leave without completing
          </button>
        </>
      ) : (
        <section className="detail-section first">
          <h3>Enter a dungeon</h3>
          <div className="dungeon-choices">
            {dungeons.map((entry) => (
              <button
                key={entry.id}
                className="secondary"
                disabled={!editable}
                onClick={() => venture({ dungeon: entry.id })}
              >
                <strong>{entry.name}</strong>
                <small>
                  {entry.id === 'undercity'
                    ? 'Only when you take the initiative'
                    : `${entry.rooms.length} rooms · starts at ${entry.rooms[0].name}`}
                </small>
              </button>
            ))}
          </div>
        </section>
      )}
      {!canEdit(playerId) && game.status === 'active' && (
        <p className="hint">Each player moves their own dungeon marker.</p>
      )}
      {elsewhere.length > 0 && (
        <section className="detail-section">
          <h3>
            <Icon name="people" />
            Around the table
          </h3>
          <ul className="dungeon-others">
            {elsewhere.map((id) => {
              const other = game.players[id];
              const where = dungeon(other.dungeon!.id)!;
              return (
                <li key={id}>
                  <button onClick={() => setChosen(id)}>
                    <strong>{other.name}</strong>
                    <span>
                      {where.name} · {where.rooms[other.dungeon!.room]?.name}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <button className="secondary full" onClick={onClose}>
        Back to game
      </button>
    </Sheet>
  );
}
