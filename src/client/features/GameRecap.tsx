import { useEffect, useMemo, useState } from 'react';
import type { Game } from '../../shared/schema.js';
import { useApp } from '../app/store.js';
import { Field, Icon, Sheet, Toggle } from '../components/ui.js';
import { teamName } from '../../shared/game.js';
import { createRecap, recordedResult, renderRecap, lifeSummary, type Recap } from './gameRecap.js';
import '../styles/game-recap.css';

type ImageAsset = { file: File; url: string; recap: Recap; includeTurns: boolean };

function LifeReplay({ players, life }: { players: Recap['players']; life: NonNullable<Recap['life']> }) {
  const [run, replay] = useState(0);
  const full = useApp((s) => s.profile.effects === 'full');
  const { x, y, high, low, swing } = lifeSummary(life);
  const px = (t: number) => 10 + x(t) * 396;
  const py = (n: number) => 10 + y(n) * 118;
  const name = players[swing.index].name;
  return (
    <section className="life-replay" aria-label="Life summary">
      <div>
        <h3>Life over time</h3>
        {full && (
          <button className="secondary" onClick={() => replay((n) => n + 1)}>
            Replay life changes
          </button>
        )}
      </div>
      <svg
        role="img"
        aria-label={`Life totals from start to ${life.to === life.from ? 'now' : 'last snapshot'}, range ${low} to ${high}`}
        viewBox="0 0 416 138"
      >
        {[0, 0.5, 1].map((p) => (
          <line key={p} x1="10" x2="406" y1={10 + p * 118} y2={10 + p * 118} stroke="var(--line)" />
        ))}
        <g key={run} className={run ? 'replaying' : ''}>
          {players.map((p, i) => (
            <path
              key={p.id}
              className={p.color}
              stroke="var(--player-ink,var(--player))"
              strokeWidth={swing.index === i ? 3 : 2}
              fill="none"
              d={`M10 ${py(life.points[0].l[i])} ${life.points
                .slice(1)
                .map((point) => `H${px(point.t)} V${py(point.l[i])}`)
                .join(' ')} H406`}
            />
          ))}
          {!!swing.delta && (
            <circle
              cx={px(swing.t)}
              cy={py(swing.after)}
              r="5"
              stroke="var(--text)"
              strokeWidth="2"
              fill="var(--surface-inset)"
            />
          )}
        </g>
      </svg>
      <div className="replay-names">
        {players.map((p) => (
          <span key={p.id} className={p.color}>
            {p.name}
          </span>
        ))}
      </div>
      {!!swing.delta && (
        <p>
          Largest recorded change ·{' '}
          <strong>
            {name} {swing.delta > 0 ? '+' : ''}
            {swing.delta}
          </strong>{' '}
          to {swing.after} life.
        </p>
      )}
      <small>Rapid changes are grouped in this summary.</small>
    </section>
  );
}

function canShare(file: File) {
  try {
    return !!navigator.share && !!navigator.canShare?.({ files: [file] });
  } catch {
    return false;
  }
}

export function GameRecapSheet({
  game,
  capturedAt,
  onClose,
}: {
  game: Game;
  capturedAt?: number;
  onClose: () => void;
}) {
  const [at] = useState(() => capturedAt ?? Date.now());
  // A winner recorded during the game is the starting choice.
  const [result, setResult] = useState(() => recordedResult(game));
  const [attempt, setAttempt] = useState(0);
  const [asset, setAsset] = useState<ImageAsset | null>(null);
  const [error, setError] = useState('');
  const [sharing, setSharing] = useState(false);
  const [includeTurns, setIncludeTurns] = useState(false);
  const recap = useMemo(() => createRecap(game, at, result), [game, at, result]);
  const ready = asset?.recap === recap && asset.includeTurns === includeTurns ? asset : null;
  useEffect(() => {
    let active = true;
    let url: string | undefined;
    setError('');
    void renderRecap(recap, includeTurns)
      .then((blob) => {
        if (!active) return;
        url = URL.createObjectURL(blob);
        setAsset({
          file: new File([blob], `command-table-recap-${game.id.slice(0, 8)}.png`, { type: 'image/png' }),
          url,
          recap,
          includeTurns,
        });
      })
      .catch((cause: unknown) => {
        if (active)
          setError(cause instanceof Error ? cause.message : 'The recap could not be created. Try again.');
      });
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [recap, game.id, attempt, includeTurns]);

  const share = async () => {
    if (!ready || sharing) return;
    setSharing(true);
    setError('');
    try {
      // The PNG already exists before this click so mobile browsers keep their
      // required user activation when the native share sheet opens.
      await navigator.share({ title: 'Command Table · Game recap', files: [ready.file] });
    } catch (cause) {
      if (!(cause instanceof DOMException && cause.name === 'AbortError'))
        setError(
          'Sharing did not complete. You can download the image and share it from your photos or files.',
        );
    } finally {
      setSharing(false);
    }
  };

  const download = () => {
    if (!ready) return;
    // Give the download its own URL lifetime so closing the sheet does not
    // revoke a pending browser download (especially on mobile Safari).
    const url = URL.createObjectURL(ready.file);
    const link = document.createElement('a');
    link.href = url;
    link.download = ready.file.name;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  return (
    <Sheet
      title="Game recap"
      description={
        recap.final
          ? 'Your final table, ready to share. Choosing a winner here only changes this image.'
          : 'A snapshot of your table right now. End the game for a final recap and optional winner.'
      }
      onClose={onClose}
    >
      {recap.final && (
        <Field label="Game result" hint="Optional. Choose a winner or draw for this recap.">
          <select
            aria-label="Game result"
            value={result}
            onChange={(event) => setResult(event.target.value)}
            disabled={sharing}
          >
            <option value="">Leave result off</option>
            <option value="draw">Draw</option>
            {game.archenemy && <option value="team">The team wins</option>}
            {game.teams?.map((team, index) => (
              <option key={index} value={`team:${index}`}>
                {teamName(index)} wins ({team.map((id) => game.players[id].name).join(' & ')})
              </option>
            ))}
            {result === 'recorded' && <option value="recorded">Recorded winners</option>}
            {recap.players.map((player) => (
              <option key={player.id} value={player.id}>
                {player.name}
                {player.archenemy ? ' (archenemy)' : ''} wins
              </option>
            ))}
          </select>
        </Field>
      )}
      {recap.life && <LifeReplay players={recap.players} life={recap.life} />}
      {recap.turns && (
        <Toggle checked={includeTurns} onChange={setIncludeTurns} disabled={sharing}>
          Include turn times in PNG
        </Toggle>
      )}
      <div className="recap-preview" aria-busy={!ready && !error}>
        {ready ? (
          <img
            src={ready.url}
            alt={`${recap.final ? 'Final game' : 'In-progress game'} recap for ${recap.players.length} players. A text version is available below.`}
          />
        ) : (
          <p role="status">{error ? 'Preview unavailable' : 'Creating your recap…'}</p>
        )}
      </div>
      {error && (
        <div className="recap-error" role="alert">
          <p>{error}</p>
          {!ready && (
            <button className="secondary" onClick={() => setAttempt((value) => value + 1)}>
              Try again
            </button>
          )}
        </div>
      )}
      <div className="recap-actions">
        {ready && canShare(ready.file) && (
          <button className="primary" disabled={sharing} onClick={() => void share()}>
            <Icon name="link" /> {sharing ? 'Sharing…' : 'Share image'}
          </button>
        )}
        <button
          className={ready && canShare(ready.file) ? 'secondary' : 'primary'}
          disabled={!ready || sharing}
          onClick={download}
        >
          <Icon name="download" /> Download PNG
        </button>
      </div>
      {recap.turns && (
        <section className="detail-section" data-testid="recap-turns">
          <h3>
            <Icon name="history" />
            Time on turns
          </h3>
          <ul className="recap-turns">
            {recap.turns.map((share) => (
              <li key={share.key}>
                <span>{share.name}</span>
                <strong>{share.time}</strong>
              </li>
            ))}
          </ul>
        </section>
      )}
      <details className="recap-text">
        <summary>Text version</summary>
        <p>
          {recap.preset} · {recap.final ? 'Final' : 'In progress'} · {recap.duration}
          {recap.result ? ` · ${recap.result}` : ''}
        </p>
        <ul>
          {recap.players.map((player) => (
            <li key={player.id}>
              <strong>{player.name}</strong> · {player.life} life
              {player.winner ? ' · Winner' : player.eliminated ? ' · Eliminated' : ''}
              {player.commanders.length > 0 && <span>{player.commanders.join(' / ')}</span>}
            </li>
          ))}
        </ul>
        {recap.life && <p>The image includes a graph of each player’s life total over the game.</p>}
      </details>
    </Sheet>
  );
}
