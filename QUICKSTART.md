# Quick Start Guide

## Running Locally

```bash
# Install dependencies
npm install

# Start dev server (frontend on :5173, backend on :3001)
npm run dev

# Access from your device on the network
# Frontend: http://192.168.100.128:5173
# Admin: Admin credentials from admin panel

# Get marshal tokens:
# 1. Open http://localhost:5173/admin
# 2. Go to "Marshal Links"
# 3. Copy token for desired checkpoint

# Marshal device URL:
# http://192.168.100.128:5173?token=<TOKEN>#<TOKEN>
```

## For Cloud Deployment

See [DEPLOYMENT.md](./DEPLOYMENT.md) for complete Render + Vercel setup.

### Quick Summary:
1. Push code to GitHub
2. Deploy backend to Render (free tier with persistent disk)
3. Deploy frontend to Vercel (free tier) with `VITE_API_URL` env var pointing to Render
4. Marshals access frontend from anywhere on internet

## Project Structure

```
.
├── src/                    # React frontend
│   ├── App.tsx
│   ├── config.ts          # API URL configuration
│   ├── lib/
│   │   ├── api.ts         # API client (uses apiUrl() helper)
│   │   ├── types.ts
│   │   └── offline.ts     # IndexedDB offline queue
│   ├── pages/
│   │   ├── AdminPage.tsx
│   │   ├── MarshalPage.tsx
│   │   └── DashboardPage.tsx
│   └── main.tsx
├── server/                 # Express backend
│   └── index.ts           # Main server (reads PORT/HOST env vars)
├── data/                   # SQLite database (Git-ignored for local, persistent disk on Render)
│   └── race_timekeeping.sqlite
├── dist/                   # Production build output (Vercel deploys this)
├── package.json
├── tsconfig.json
├── vite.config.ts         # Vite config (host: '0.0.0.0' for network access)
├── render.yaml            # Render deployment config
├── vercel.json            # Vercel build config
├── .env.example           # Template (copy to .env.local for dev)
├── .gitignore
├── DEPLOYMENT.md          # Detailed deployment guide
└── QUICKSTART.md          # This file
```

## Key Features

✅ **Offline-first:** Marshals can record splits offline; syncs when network returns  
✅ **Real-time dashboard:** Live race updates via Server-Sent Events (SSE)  
✅ **Data validation:** Unknown bibs rejected, duplicate entries prevented  
✅ **Flexible CSV import:** Supports various roster CSV formats  
✅ **PWA support:** Install as app on mobile  
✅ **Persistent storage:** SQLite on server, IndexedDB on devices  

## Common Tasks

### Import Runners
1. Go to Admin page
2. Click "Import Roster"
3. Upload CSV file with columns: Bib, Name (or First/Last), Gender, Country
4. Confirm import

### Create/Edit Checkpoints
1. Go to Admin → Checkpoints
2. Add new checkpoint with name and kilometer mark
3. Get marshal token for each checkpoint

### View Race Results
1. Go to Dashboard
2. See live split times as marshals record them
3. Export to Excel for official results

### Test Marshal Device
1. Copy a marshal token from Admin
2. On another device/browser, open: `https://your-domain?token=TOKEN#TOKEN`
3. Record splits for test bibs
4. Refresh dashboard to see updates

## Troubleshooting

**Q: Marshal device can't connect**  
A: Check that device is on same network. If on different network, need cloud deployment.

**Q: Changes don't persist after page refresh**  
A: Check browser console (F12) for errors. May need to import roster.

**Q: Offline splits not syncing**  
A: Ensure network connection is restored. Check IndexedDB in DevTools → Application tab.

**Q: Build fails**  
A: Run `npm install` to ensure all deps installed, then `npm run build`

## Support

For issues, check:
1. Browser console (F12 → Console tab)
2. Backend logs: `npm run dev` terminal output
3. Network requests: F12 → Network tab

---

**Status:** ✅ Ready for deployment. See DEPLOYMENT.md for cloud setup.
