import { useEffect, useMemo, useState } from 'react';
import { notify, report, repository, useApp } from '../app/store.js';
import { ask, downloadText, Field, Icon, Sheet } from '../components/ui.js';
import { recapDuration } from './gameRecap.js';
import { winnerOptions, correctResult, summarize, winRate, type StatRecord, type Tally } from './stats.js';
import '../styles/extras.css';

function Table({ label, rows }: { label: string; rows: Tally[] }) {
  return (
    <table className="stats-table">
      <thead>
        <tr>
          <th scope="col">{label}</th>
          <th scope="col">Games</th>
          <th scope="col">Wins</th>
          <th scope="col">Win rate</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.name.toLowerCase()}>
            <td>{row.name}</td>
            <td>{row.games}</td>
            <td>{row.wins}</td>
            <td>{winRate(row)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const outcome = (record: StatRecord) => {
  const winners = record.players.filter((player) => player.winner).map((player) => player.name);
  return record.draw ? 'Draw' : winners.length ? `${winners.join(' & ')} won` : 'No winner recorded';
};

function ResultEditor({ record, save }: { record: StatRecord; save: (record: StatRecord) => void }) {
  const { groups, value, hasSides, winners } = winnerOptions(record);
  const [selected, setSelected] = useState<number[] | null>(null);
  return (
    <div>
      <Field label="Result">
        <select
          aria-label={`Result of the ${new Date(record.endedAt).toLocaleDateString()} game`}
          value={selected ? 'custom' : value}
          onChange={(event) => {
            const choice = event.target.value;
            if (choice === 'custom') setSelected(winners);
            else {
              setSelected(null);
              save(correctResult(record, choice));
            }
          }}
        >
          <option value="">No winner recorded</option>
          <option value="draw">Draw</option>
          {groups.map((group) => (
            <option key={group.seats.join(',')} value={group.seats.join(',')}>
              {group.label}
            </option>
          ))}
          {!hasSides && <option value="custom">Choose multiple winners…</option>}
        </select>
      </Field>
      {selected && (
        <fieldset className="stat-winners">
          <legend>Winning players</legend>
          {record.players.map((p, i) => (
            <label key={i}>
              <input
                type="checkbox"
                checked={selected.includes(i)}
                onChange={(e) =>
                  setSelected(e.target.checked ? [...selected, i] : selected.filter((index) => index !== i))
                }
              />
              {p.name}
            </label>
          ))}
          <button
            className="secondary"
            disabled={!selected.length}
            onClick={() => {
              save(correctResult(record, selected.join(',')));
              setSelected(null);
            }}
          >
            Save winners
          </button>
          <button className="text-button" onClick={() => setSelected(null)}>
            Cancel
          </button>
        </fieldset>
      )}
    </div>
  );
}

/** Every finished game this browser has seen, and who tends to win them. */
export function StatsSheet({ onClose }: { onClose: () => void }) {
  const version = useApp((s) => s.statsVersion);
  const [records, setRecords] = useState<StatRecord[] | null>(null);
  useEffect(() => {
    let current = true;
    void repository
      .stats()
      .then((stored) => {
        if (current) setRecords(stored);
      })
      .catch(report);
    return () => {
      current = false;
    };
  }, [version]);
  const summary = useMemo(() => summarize(records ?? []), [records]);
  const change = (update: Parameters<typeof repository.updateStats>[0]) =>
    void repository
      .updateStats(update)
      .then(() => useApp.setState((s) => ({ statsVersion: s.statsVersion + 1 })))
      .catch(report);
  const importFile = (file: File | undefined) => {
    if (!file) return;
    if (file.size > 2_000_000) return report(new Error('Maximum stats file size is 2 MB'));
    void file
      .text()
      .then((text) => repository.importStats(JSON.parse(text)))
      .then((added) => {
        useApp.setState((s) => ({ statsVersion: s.statsVersion + 1 }));
        notify(added ? `${added} ${added === 1 ? 'game' : 'games'} added` : 'No new games in that file');
      })
      .catch(() => report(new Error('That file is not a Command Table stats export.')));
  };
  const importStats = (
    <label className="file-label">
      Import stats from another device
      <input
        aria-label="Import stats from another device"
        type="file"
        accept=".json,application/json"
        onChange={(event) => {
          importFile(event.target.files?.[0]);
          event.target.value = '';
        }}
      />
    </label>
  );
  return (
    <Sheet
      title="Playgroup stats"
      description="Finished games are counted in this browser. Nothing is sent anywhere."
      onClose={onClose}
    >
      {records === null ? (
        <p role="status">Counting your games…</p>
      ) : !records.length ? (
        <div className="empty-state">
          <Icon name="crown" size={36} />
          <p>No finished games yet.</p>
          <span>
            End a game, or start a rematch, and it is counted here. Use “Record winner” in the game menu when
            someone wins another way.
          </span>
          {importStats}
        </div>
      ) : (
        <>
          <div className="stat-tiles" role="group" aria-label="Totals">
            <div>
              <strong data-testid="stats-games">{summary.games}</strong>
              <span>{summary.games === 1 ? 'Game played' : 'Games played'}</span>
            </div>
            <div>
              <strong>{summary.decided}</strong>
              <span>With a result</span>
            </div>
            <div>
              <strong>{recapDuration(summary.averageMs)}</strong>
              <span>Average length</span>
            </div>
          </div>
          <section className="detail-section">
            <h3>
              <Icon name="people" />
              Players
            </h3>
            <Table label="Player" rows={summary.players} />
            <p className="hint">Players are matched by name, so keep names the same from game to game.</p>
          </section>
          {summary.commanders.length > 0 && (
            <section className="detail-section">
              <h3>
                <Icon name="crown" />
                Commanders
              </h3>
              <Table label="Commander" rows={summary.commanders} />
            </section>
          )}
          <details>
            <summary>
              Recorded games <span>{records.length}</span>
            </summary>
            <p className="hint">
              Fix a result that was recorded wrong, or remove a game that should not count.
            </p>
            {records.map((record) => (
              <div className="stat-record" key={record.id}>
                <strong>
                  {new Date(record.endedAt).toLocaleDateString()} · {record.preset} · {outcome(record)}
                </strong>
                <small>
                  {record.players.map((player) => player.name).join(', ')} ·{' '}
                  {recapDuration(record.durationMs)}
                </small>
                <div className="stat-record-actions">
                  <ResultEditor record={record} save={(updated) => change({ record: updated })} />
                  <button
                    aria-label={`Remove the ${new Date(record.endedAt).toLocaleDateString()} game from stats`}
                    onClick={async () => {
                      if (
                        await ask(
                          'Remove this game from your stats?',
                          'Only the stats entry is removed. Saved games and backups are not touched.',
                        )
                      )
                        change({ remove: record.id });
                    }}
                  >
                    <Icon name="close" />
                  </button>
                </div>
              </div>
            ))}
          </details>
          <button
            className="secondary full"
            onClick={() => {
              downloadText(JSON.stringify(records, null, 2), 'command-table-stats.json');
              notify('Stats exported');
            }}
          >
            <Icon name="download" />
            Export stats
          </button>
          {importStats}
          <button
            className="text-button full"
            onClick={async () => {
              if (
                await ask(
                  'Clear all stats?',
                  'Every counted game is forgotten on this browser. Export first to keep a copy.',
                )
              )
                change({ clear: true });
            }}
          >
            Clear all stats
          </button>
        </>
      )}
    </Sheet>
  );
}
