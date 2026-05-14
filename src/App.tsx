import { useEffect, useMemo, useRef, useState } from 'react';
import { ApiError, deleteSplit, getBootstrap, importCps, importRoster, login, saveSplit, updateSplit } from './lib/api';
import type { Bootstrap, CP, Split } from './lib/types';
import { listQueuedSplits, queueSplit, removeQueuedSplit } from './lib/offlineQueue';

type View = 'home' | 'marshal' | 'dashboard' | 'admin';

const sampleRoster = `Bib,Name,Gender,Country
101,Priya Sharma,Female,NP
102,Rajan Thapa,Male,NP
203,Sarah Jones,Female,GB
204,Dev Karki,Male,NP`;

function parseHash() {
  const hash = window.location.hash.replace(/^#/, '');
  if (hash.startsWith('/marshal/')) return { view: 'marshal' as View, token: hash.split('/')[2] };
  if (hash === '/dashboard') return { view: 'dashboard' as View };
  if (hash === '/admin') return { view: 'admin' as View };
  return { view: 'home' as View };
}

function formatTime(value: string) {
  return new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(new Date(value));
}

export default function App() {
  const [route, setRoute] = useState(parseHash());
  const [bootstrap, setBootstrap] = useState<Bootstrap | null>(null);
  const [selectedToken, setSelectedToken] = useState(route.token ?? '');
  const [marshalCp, setMarshalCp] = useState<CP | null>(null);
  const [bib, setBib] = useState('');
  const [notes, setNotes] = useState('');
  const [status, setStatus] = useState('');
  const [queueCount, setQueueCount] = useState(0);
  const [dashboardState, setDashboardState] = useState<Bootstrap | null>(null);
  const [rosterText, setRosterText] = useState(sampleRoster);
  const [cpDrafts, setCpDrafts] = useState<CP[]>([]);
  const [importingRoster, setImportingRoster] = useState(false);
  const [selectedRosterFile, setSelectedRosterFile] = useState('');
  const rosterFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onHashChange = () => setRoute(parseHash());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    if (route.view !== 'marshal') return;
    setSelectedToken(route.token ?? '');
    setMarshalCp(null);
    setStatus('');
  }, [route.view, route.token]);

  useEffect(() => {
    getBootstrap()
      .then((data) => {
        setBootstrap(data);
        setDashboardState(data);
        setCpDrafts(data.cps);
      })
      .catch(() => {
        setStatus('Bootstrap data unavailable. Open once online to cache the app shell and race data.');
      });
  }, []);

  useEffect(() => {
    if (route.view !== 'marshal' || !selectedToken) return;
    login(selectedToken)
      .then(({ cp }) => {
        setMarshalCp(cp);
        setStatus(`Unlocked ${cp.id} — ${cp.name}.`);
      })
      .catch(() => setStatus('Invalid marshal token. Use one from Admin.'));
  }, [route.view, selectedToken]);

  useEffect(() => {
    const refreshQueue = async () => {
      const queued = await listQueuedSplits();
      setQueueCount(queued.length);
    };
    refreshQueue();
    const interval = window.setInterval(refreshQueue, 4000);
    const onOnline = () => flushQueue();
    window.addEventListener('online', onOnline);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('online', onOnline);
    };
  }, [marshalCp]);

  useEffect(() => {
    const eventSource = new EventSource('/events');
    eventSource.addEventListener('split', (event) => {
      const split = JSON.parse((event as MessageEvent).data) as Split;
      setDashboardState((prev) => prev ? { ...prev, splits: [...prev.splits.filter((item) => item.id !== split.id), split] } : prev);
    });
    eventSource.addEventListener('state', () => {
      getBootstrap().then((data) => {
        setBootstrap(data);
        setDashboardState(data);
        setCpDrafts(data.cps);
      }).catch(() => undefined);
    });
    return () => eventSource.close();
  }, []);

  useEffect(() => {
    if (!marshalCp) return;
    const tick = window.setInterval(() => void flushQueue(), 15000);
    return () => window.clearInterval(tick);
  }, [marshalCp]);

  async function flushQueue() {
    const queued = await listQueuedSplits();
    for (const item of queued) {
      try {
        await saveSplit(item.payload as Parameters<typeof saveSplit>[0]);
        await removeQueuedSplit(item.id);
      } catch {
        break;
      }
    }
    setQueueCount((await listQueuedSplits()).length);
  }

  const recentSplits = useMemo(() => (bootstrap?.splits ?? []).slice(-10).reverse(), [bootstrap]);
  const allSplits = dashboardState?.splits ?? [];
  const currentRacer = bootstrap?.racers.find((item) => item.bib_number === bib);

  async function submitSplit() {
    if (!marshalCp || !bib.trim()) return;
    const payload = {
      bib_number: bib.trim(),
      cp_id: marshalCp.id,
      marshal_id: marshalCp.marshalToken,
      notes: notes.trim() || undefined,
      device_timestamp: new Date().toISOString(),
      is_offline_sync: false,
    };
    try {
      const result = await saveSplit(payload);
      setStatus(currentRacer ? `✓ ${currentRacer.first_name} ${currentRacer.last_name} saved at ${formatTime(result.split.server_timestamp)}` : `✓ Bib ${bib} saved at ${formatTime(result.split.server_timestamp)}`);
    } catch (error) {
      if (error instanceof ApiError) {
        setStatus(error.message);
        return;
      }
      await queueSplit(payload);
      setQueueCount((await listQueuedSplits()).length);
      setStatus(`Saved offline for sync later.`);
    }
    setBib('');
    setNotes('');
  }

  async function importRosterHandler() {
    setImportingRoster(true);
    try {
      const result = await importRoster(rosterText);
      setStatus(`Imported ${result.count} racers.`);
      const fresh = await getBootstrap();
      setBootstrap(fresh);
      setDashboardState(fresh);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Roster import failed.');
    } finally {
      setImportingRoster(false);
    }
  }

  async function handleRosterFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }
    const text = await file.text();
    setRosterText(text);
    setSelectedRosterFile(file.name);
    setStatus(`Loaded ${file.name}. Click Import CSV to save it.`);
    event.target.value = '';
  }

  async function saveCps() {
    await importCps(cpDrafts);
    setStatus('Checkpoint names updated.');
    const fresh = await getBootstrap();
    setBootstrap(fresh);
    setDashboardState(fresh);
  }

  if (route.view === 'home') {
    return (
      <div className="page shell">
        <header className="hero">
          <span className="badge">Race Timekeeping MVP</span>
          <h1>Fast, offline-first checkpoint timing.</h1>
          <p>Marshal entry, roster import, live dashboard, and exports in one place.</p>
        </header>
        <div className="grid cards">
          <a className="card action" href="#/marshal/">
            <h2>Marshal View</h2>
            <p>Enter a checkpoint token and start recording bibs.</p>
          </a>
          <a className="card action" href="#/dashboard">
            <h2>Dashboard</h2>
            <p>Watch live splits and checkpoint progress.</p>
          </a>
          <a className="card action" href="#/admin">
            <h2>Admin</h2>
            <p>Import roster, edit checkpoints, and download exports.</p>
          </a>
        </div>
      </div>
    );
  }

  if (route.view === 'marshal') {
    return (
      <div className="page shell">
        <nav className="topbar">
          <a href="#/">Home</a>
          <a href="#/dashboard">Dashboard</a>
          <a href="#/admin">Admin</a>
        </nav>
        <section className="card">
          <div className="row space-between">
            <div>
              <span className={`pill ${navigator.onLine ? 'live' : 'offline'}`}>{navigator.onLine ? `Live` : `Offline`} • {queueCount} queued</span>
              <h1>{marshalCp ? `${marshalCp.id} — ${marshalCp.name}` : 'Enter Marshal Token'}</h1>
              <p>{marshalCp ? `Token accepted: ${marshalCp.marshalToken}` : 'Use the token assigned in Admin to unlock this checkpoint.'}</p>
            </div>
            <div className="stack end">
              <input value={selectedToken} onChange={(e) => setSelectedToken(e.target.value)} placeholder="Marshal token" />
              <button onClick={() => login(selectedToken).then(({ cp }) => { setMarshalCp(cp); setStatus(`Unlocked ${cp.id} — ${cp.name}.`); }).catch(() => setStatus('Invalid token.'))}>Unlock</button>
            </div>
          </div>
        </section>

        {marshalCp && (
          <section className="card stack">
            <label>
              Bib Number
              <input autoFocus value={bib} onChange={(e) => setBib(e.target.value.replace(/\D/g, ''))} placeholder="Enter bib number" />
            </label>
            <label>
              Notes
              <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional note" />
            </label>
            <button className="primary" onClick={submitSplit}>RECORD BIB</button>
            <div className="status">{status || 'Ready.'}</div>
          </section>
        )}

        <section className="grid two">
          <div className="card">
            <h2>Recent Entries</h2>
            <div className="list">
              {recentSplits.map((split) => (
                <div className="list-item" key={split.id}>
                  <div>
                    <strong>Bib {split.bib_number}</strong>
                    <div>{split.cp_name}</div>
                  </div>
                  <div className="muted">{formatTime(split.server_timestamp)}</div>
                </div>
              ))}
            </div>
          </div>
          <div className="card">
            <h2>Quick Summary</h2>
            <p>Roster match: {currentRacer ? `${currentRacer.first_name} ${currentRacer.last_name}` : 'Unknown bib'}</p>
            <p>Entries saved: {bootstrap?.splits.length ?? 0}</p>
            <p>Checkpoint: {marshalCp?.name ?? '—'}</p>
          </div>
        </section>
      </div>
    );
  }

  if (route.view === 'dashboard') {
    return (
      <div className="page shell">
        <nav className="topbar">
          <a href="#/">Home</a>
          <a href="#/marshal/">Marshal</a>
          <a href="#/admin">Admin</a>
        </nav>
        <section className="card">
          <h1>Live Dashboard</h1>
          <p>{bootstrap?.raceName}</p>
          <div className="stats">
            <div><strong>{bootstrap?.racers.length ?? 0}</strong><span>Racers</span></div>
            <div><strong>{allSplits.length}</strong><span>Splits</span></div>
            <div><strong>{bootstrap?.cps.length ?? 0}</strong><span>CPs</span></div>
          </div>
        </section>
        <section className="card table-wrap">
          <table>
            <thead>
              <tr>
                <th>Bib</th>
                <th>Name</th>
                {bootstrap?.cps.map((cp) => <th key={cp.id}>{cp.id}</th>)}
              </tr>
            </thead>
            <tbody>
              {bootstrap?.racers.map((racer) => (
                <tr key={racer.bib_number}>
                  <td>{racer.bib_number}</td>
                  <td>{racer.first_name} {racer.last_name}</td>
                  {bootstrap.cps.map((cp) => {
                    const split = allSplits.find((item) => item.bib_number === racer.bib_number && item.cp_id === cp.id && !item.is_deleted);
                    return <td key={cp.id}>{split ? formatTime(split.server_timestamp) : '—'}</td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    );
  }

  return (
    <div className="page shell">
      <nav className="topbar">
        <a href="#/">Home</a>
        <a href="#/marshal/">Marshal</a>
        <a href="#/dashboard">Dashboard</a>
      </nav>
      <section className="card">
        <h1>Admin</h1>
        <p>Import roster, edit checkpoint names, and export results.</p>
      </section>

      <div className="grid two">
        <section className="card stack">
          <h2>Roster Import</h2>
          <input ref={rosterFileInputRef} type="file" accept=".csv,text/csv" onChange={handleRosterFileChange} style={{ display: 'none' }} />
          <button type="button" className="secondary" onClick={() => rosterFileInputRef.current?.click()}>Choose CSV from Device</button>
          <div className="note">{selectedRosterFile ? `Selected file: ${selectedRosterFile}` : 'No CSV selected yet. You can still paste CSV below.'}</div>
          <textarea rows={10} value={rosterText} onChange={(e) => setRosterText(e.target.value)} />
          <div className="note">Supports your runner list format (`Bib`, `Name`, `Gender`, `Country`) and the full race roster template.</div>
          <button className="primary" type="button" onClick={importRosterHandler} disabled={importingRoster}>{importingRoster ? 'Importing…' : 'Import CSV'}</button>
          <div className="status">{status || 'Ready to import roster.'}</div>
          <a className="secondary" href={`data:text/csv;charset=utf-8,${encodeURIComponent(sampleRoster)}`} download="roster_template.csv">Download Template</a>
        </section>

        <section className="card stack">
          <h2>Exports</h2>
          <a className="secondary" href="/api/export/csv">Download CSV</a>
          <a className="secondary" href="/api/export/xlsx">Download XLSX</a>
          <div className="note">CSV and XLSX are generated from the stored splits and roster.</div>
        </section>
      </div>

      <section className="card stack">
        <h2>Checkpoint Configuration</h2>
        <div className="grid cp-grid">
          {cpDrafts.map((cp, index) => (
            <label key={cp.id} className="cp-card">
              <span>{cp.id}</span>
              <input value={cp.name} onChange={(e) => setCpDrafts((prev) => prev.map((item, itemIndex) => itemIndex === index ? { ...item, name: e.target.value } : item))} />
              <small>Marshal token: {cp.marshalToken}</small>
            </label>
          ))}
        </div>
        <button className="primary" onClick={saveCps}>Save CP Setup</button>
      </section>

      <section className="card stack">
        <h2>Marshal Links</h2>
        <div className="list">
          {bootstrap?.cps.map((cp) => (
            <div className="list-item" key={cp.id}>
              <div>
                <strong>{cp.id}</strong>
                <div>{cp.name}</div>
              </div>
              <div className="muted">#/marshal/{cp.marshalToken}</div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
