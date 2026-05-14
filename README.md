# Race Timekeeping MVP

Offline-first race checkpoint timing app for marshal entry, live dashboarding, roster import, and exports.

## Run locally

```bash
npm install
npm run dev
```

Open:

- `http://localhost:5173` for the app
- `http://localhost:3001/api/health` for the API

## What is included

- Marshal checkpoint screen with token-based CP assignment
- Bib capture with online save and offline IndexedDB queue
- Live dashboard with SSE updates
- Roster CSV import
- CSV and XLSX exports
- Editable checkpoint names and marshal links

## Notes

- This MVP currently uses a JSON-backed store in `data/state.json`.
- It can be swapped to SQLite later without changing the UI flow.
