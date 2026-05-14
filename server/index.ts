import express from 'express';
import cors from 'cors';
import crypto from 'node:crypto';
import { readState, writeState, nextAuditId, nextSplitId, type Split } from './store.js';
import { parseCsv, toCsv } from './csv.js';
import { buildWorkbook } from './xlsx.js';

const app = express();
app.use(cors());
app.use(express.json({ limit: '2mb' }));

const clients = new Set<express.Response>();

function nowIso() {
  return new Date().toISOString();
}

function pushEvent(type: string, payload: unknown) {
  for (const res of clients) {
    res.write(`event: ${type}\n`);
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  }
}

function sanitize(text: unknown) {
  return String(text ?? '').trim();
}

function normalizeHeader(text: string) {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '');
}

function getRowValue(row: Record<string, string>, ...candidates: string[]) {
  const lookup = new Map(Object.entries(row).map(([key, value]) => [normalizeHeader(key), value]));
  for (const candidate of candidates) {
    const value = lookup.get(normalizeHeader(candidate));
    if (value != null && String(value).trim() !== '') {
      return sanitize(value);
    }
  }
  return '';
}

function splitFullName(fullName: string) {
  const parts = sanitize(fullName).split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return { firstName: '', lastName: '' };
  }
  if (parts.length === 1) {
    return { firstName: parts[0], lastName: '' };
  }
  return { firstName: parts[0], lastName: parts.slice(1).join(' ') };
}

function currentState() {
  return readState();
}

app.get('/api/bootstrap', (_req, res) => {
  const state = currentState();
  res.json({
    raceName: state.raceName,
    cps: state.cps,
    racers: state.racers,
    splits: state.splits.filter((split) => !split.is_deleted),
    audits: state.audits.slice(-20),
  });
});

app.get('/api/state', (_req, res) => {
  const state = currentState();
  res.json(state);
});

app.get('/api/login', (req, res) => {
  const token = sanitize(req.query.token);
  const state = currentState();
  const cp = state.cps.find((item) => item.marshalToken === token);
  if (!cp) {
    res.status(404).json({ message: 'Invalid marshal token.' });
    return;
  }
  res.json({ cp });
});

app.get('/events', (_req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();
  res.write('event: connected\n');
  res.write(`data: ${JSON.stringify({ ok: true })}\n\n`);
  clients.add(res);
  _req.on('close', () => {
    clients.delete(res);
  });
});

app.post('/api/admin/roster/import', (req, res) => {
  try {
    const csvText = sanitize(req.body?.csvText);
    if (!csvText) {
      res.status(400).json({ message: 'csvText is required.' });
      return;
    }
    const rows = parseCsv(csvText);
    if (rows.length === 0) {
      res.status(400).json({ message: 'Roster file is empty.' });
      return;
    }

    const seen = new Set<string>();
    const racers = rows.flatMap((row) => {
      const bib = getRowValue(row, 'bib_number', 'bib', 'bib no', 'bib no.', 'bib#');
      const fullName = getRowValue(row, 'name', 'runner_name', 'full_name');
      const firstNameInput = getRowValue(row, 'first_name', 'firstname');
      const lastNameInput = getRowValue(row, 'last_name', 'lastname', 'surname');
      const { firstName, lastName } = fullName ? splitFullName(fullName) : { firstName: firstNameInput, lastName: lastNameInput };
      const country = getRowValue(row, 'country', 'nation');
      const category = getRowValue(row, 'category') || 'Open';
      const emergencyPhone = getRowValue(row, 'emergency_phone', 'phone', 'mobile');

      if (!bib || (!firstName && !lastName)) {
        return [];
      }
      if (seen.has(bib)) throw new Error(`Duplicate bib_number: ${bib}`);
      seen.add(bib);
      return [{
        bib_number: bib,
        first_name: firstName,
        last_name: lastName,
        category,
        team: getRowValue(row, 'team') || country || undefined,
        emergency_phone: emergencyPhone,
        gender: getRowValue(row, 'gender', 'sex'),
        dns: ['true', '1', 'yes'].includes(getRowValue(row, 'dns').toLowerCase()),
        notes: getRowValue(row, 'notes', 'note'),
        imported_at: nowIso(),
      }];
    });

    if (racers.length === 0) {
      res.status(400).json({ message: 'No valid runner rows found in the roster file.' });
      return;
    }

    const state = currentState();
    state.racers = racers;
    state.audits.push({
      id: nextAuditId(state),
      action: 'import_roster',
      entity: 'racers',
      after: { count: racers.length },
      at: nowIso(),
    });
    writeState(state);
    pushEvent('state', { type: 'roster_imported', count: racers.length });
    res.json({ count: racers.length, racers });
  } catch (error) {
    res.status(400).json({ message: error instanceof Error ? error.message : 'Roster import failed.' });
  }
});

app.post('/api/admin/cps', (req, res) => {
  const cps = req.body?.cps as Array<{ id: string; name: string; kmMark?: string; expectedGap?: string }>;
  if (!Array.isArray(cps) || cps.length !== 11) {
    res.status(400).json({ message: 'Exactly 11 checkpoints are required.' });
    return;
  }
  const state = currentState();
  state.cps = cps.map((cp) => {
    const existing = state.cps.find((item) => item.id === cp.id);
    return {
      id: cp.id,
      name: sanitize(cp.name) || existing?.name || cp.id,
      kmMark: sanitize(cp.kmMark) || existing?.kmMark,
      expectedGap: sanitize(cp.expectedGap) || existing?.expectedGap,
      marshalToken: existing?.marshalToken ?? crypto.randomBytes(5).toString('hex'),
    };
  });
  state.audits.push({
    id: nextAuditId(state),
    action: 'update_cps',
    entity: 'cps',
    after: state.cps,
    at: nowIso(),
  });
  writeState(state);
  pushEvent('state', { type: 'cps_updated' });
  res.json({ cps: state.cps });
});

app.post('/api/splits', (req, res) => {
  const state = currentState();
  const bib_number = sanitize(req.body?.bib_number);
  const cp_id = sanitize(req.body?.cp_id);
  const marshal_id = sanitize(req.body?.marshal_id);
  const notes = sanitize(req.body?.notes);
  const device_timestamp = sanitize(req.body?.device_timestamp) || undefined;
  const is_offline_sync = Boolean(req.body?.is_offline_sync);
  const original_bib = sanitize(req.body?.original_bib) || undefined;

  if (!bib_number || !cp_id || !marshal_id) {
    res.status(400).json({ message: 'bib_number, cp_id, and marshal_id are required.' });
    return;
  }

  const cp = state.cps.find((item) => item.id === cp_id);
  if (!cp) {
    res.status(400).json({ message: 'Unknown checkpoint.' });
    return;
  }

  const runner = state.racers.find((item) => item.bib_number === bib_number);
  if (!runner) {
    res.status(400).json({ message: `Unknown bib number: ${bib_number}` });
    return;
  }

  const duplicate = state.splits.find((split) => split.cp_id === cp_id && split.bib_number === bib_number && !split.is_deleted);
  if (duplicate) {
    res.status(409).json({ message: `Bib ${bib_number} is already recorded at ${cp.name}.` });
    return;
  }
  const split: Split = {
    id: nextSplitId(state),
    bib_number,
    cp_id,
    cp_name: cp.name,
    server_timestamp: nowIso(),
    device_timestamp,
    is_offline_sync,
    marshal_id,
    notes: notes || undefined,
    is_deleted: false,
    original_bib,
  };

  state.splits.push(split);
  state.audits.push({
    id: nextAuditId(state),
    action: 'create_split',
    entity: 'splits',
    after: split,
    at: nowIso(),
  });
  writeState(state);
  pushEvent('split', split);

  res.json({ split, duplicate: false, runner });
});

app.patch('/api/splits/:id', (req, res) => {
  const id = Number(req.params.id);
  const state = currentState();
  const split = state.splits.find((item) => item.id === id);
  if (!split) {
    res.status(404).json({ message: 'Split not found.' });
    return;
  }

  const before = { ...split };
  const bib_number = sanitize(req.body?.bib_number);
  const notes = sanitize(req.body?.notes);
  const original_bib = split.original_bib ?? split.bib_number;
  if (bib_number && bib_number !== split.bib_number) {
    split.original_bib = original_bib;
    split.bib_number = bib_number;
  }
  if (notes) {
    split.notes = notes;
  }
  state.audits.push({
    id: nextAuditId(state),
    action: 'update_split',
    entity: 'splits',
    before,
    after: split,
    at: nowIso(),
  });
  writeState(state);
  pushEvent('split', split);
  res.json({ split });
});

app.delete('/api/splits/:id', (req, res) => {
  const id = Number(req.params.id);
  const state = currentState();
  const split = state.splits.find((item) => item.id === id);
  if (!split) {
    res.status(404).json({ message: 'Split not found.' });
    return;
  }
  split.is_deleted = true;
  state.audits.push({
    id: nextAuditId(state),
    action: 'delete_split',
    entity: 'splits',
    after: split,
    at: nowIso(),
  });
  writeState(state);
  pushEvent('split', split);
  res.json({ ok: true });
});

app.get('/api/export/csv', (_req, res) => {
  const state = currentState();
  const racersByBib = new Map(state.racers.map((racer) => [racer.bib_number, racer]));
  const rows = state.splits
    .filter((split) => !split.is_deleted)
    .sort((a, b) => a.bib_number.localeCompare(b.bib_number) || a.server_timestamp.localeCompare(b.server_timestamp))
    .map((split) => ({
      bib_number: split.bib_number,
      cp_id: split.cp_id,
      cp_name: split.cp_name,
      timestamp_utc: split.server_timestamp,
      timestamp_local: split.device_timestamp ?? '',
      marshal_id: split.marshal_id,
      notes: split.notes ?? '',
      first_name: racersByBib.get(split.bib_number)?.first_name ?? '',
      last_name: racersByBib.get(split.bib_number)?.last_name ?? '',
      category: racersByBib.get(split.bib_number)?.category ?? '',
    }));
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', `attachment; filename="race_splits_${Date.now()}.csv"`);
  res.send(toCsv(rows));
});

app.get('/api/export/xlsx', async (_req, res) => {
  const state = currentState();
  const racersByBib = new Map(state.racers.map((racer) => [racer.bib_number, racer]));
  const allSplits = state.splits.filter((split) => !split.is_deleted).map((split) => ({
    bib_number: split.bib_number,
    cp_id: split.cp_id,
    cp_name: split.cp_name,
    timestamp_utc: split.server_timestamp,
    timestamp_local: split.device_timestamp ?? '',
    marshal_id: split.marshal_id,
    notes: split.notes ?? '',
    first_name: racersByBib.get(split.bib_number)?.first_name ?? '',
    last_name: racersByBib.get(split.bib_number)?.last_name ?? '',
    category: racersByBib.get(split.bib_number)?.category ?? '',
  }));
  const byCp = Object.fromEntries(state.cps.map((cp) => [cp.id, state.splits.filter((split) => split.cp_id === cp.id && !split.is_deleted)]));
  const summary = state.racers.map((racer) => {
    const row: Record<string, unknown> = {
      bib_number: racer.bib_number,
      first_name: racer.first_name,
      last_name: racer.last_name,
      category: racer.category,
    };
    for (const cp of state.cps) {
      const split = state.splits.find((item) => item.bib_number === racer.bib_number && item.cp_id === cp.id && !item.is_deleted);
      row[cp.id] = split ? split.server_timestamp : '';
    }
    return row;
  });

  const workbook = await buildWorkbook({
    'All Splits': allSplits,
    ...Object.fromEntries(state.cps.map((cp) => [cp.id, byCp[cp.id].map((split) => ({ ...split }))])),
    Summary: summary,
    'DNF / DNS': state.racers.filter((racer) => racer.dns).map((racer) => ({ bib_number: racer.bib_number, name: `${racer.first_name} ${racer.last_name}`, status: 'DNS' })),
  });
  const buffer = await workbook.xlsx.writeBuffer();
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="race_splits_${Date.now()}.xlsx"`);
  res.send(Buffer.from(buffer));
});

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

const port = Number(process.env.PORT || 3001);
const host = process.env.HOST || 'localhost';
app.listen(port, () => {
  console.log(`Race Timekeeping API running on http://${host}:${port}`);
});

setInterval(() => undefined, 60_000);
