# Deployment Guide: Race Timekeeping System

This document provides step-by-step instructions for deploying the race timekeeping app to **Render** (backend) and **Vercel** (frontend) using free tiers.

## Architecture Overview

- **Backend:** Node.js + Express on Render (with persistent disk for SQLite database)
- **Frontend:** React + Vite on Vercel (static hosting)
- **Database:** SQLite at `/app/data/race_timekeeping.sqlite`
- **Communication:** Frontend connects to Render backend via `VITE_API_URL` environment variable

## Prerequisites

1. **GitHub repository** with all code pushed
2. **Render account** (free tier available)
3. **Vercel account** (free tier available)
4. **Local development** fully tested (✅ done)

## Step 1: Push Code to GitHub

```bash
cd /home/bhuwan/Desktop/timekeeping
git init
git add .
git commit -m "Initial commit: race timekeeping system ready for deployment"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/race-timekeeping.git
git push -u origin main
```

Replace `YOUR_USERNAME` with your GitHub handle.

## Step 2: Deploy Backend to Render

### 2a. Create Service on Render

1. Go to [render.com](https://render.com) and sign in
2. Click **+ New +** → **Web Service**
3. Select **Deploy from a Git repository**
4. Click **Connect GitHub** and authorize Render to access your repositories
5. Find and select `race-timekeeping` repository
6. Configure:
   - **Name:** `race-timekeeping-backend`
   - **Runtime:** `Node`
   - **Build Command:** `npm install && npm run build`
   - **Start Command:** `npm start`
   - **Plan:** `Free` (includes 750 free compute hours/month)

### 2b. Add Persistent Disk

1. In the Render service dashboard, scroll down to **Disks**
2. Click **+ Add Disk**
3. Configure:
   - **Name:** `race-data`
   - **Mount Path:** `/app/data`
   - **Size:** `1 GB` (sufficient for large race datasets)
4. Click **Create Disk**

### 2c. Deploy

1. Click **Create Web Service**
2. Render will automatically build and deploy
3. Once deployed, you'll see a URL like: `https://race-timekeeping-backend.onrender.com`
4. **Note:** Free tier spins down after 15 minutes of inactivity. First request may take 30 seconds to wake up.

## Step 3: Deploy Frontend to Vercel

### 3a. Create Project on Vercel

1. Go to [vercel.com](https://vercel.com) and sign in
2. Click **Add New → Project**
3. Select **Import Git Repository**
4. Find and select `race-timekeeping` repository
5. Configure:
   - **Framework Preset:** `Vite`
   - **Project Name:** `race-timekeeping-frontend`

### 3b. Set Environment Variables

Before deploying, set the API URL:

1. In the Vercel project settings, go to **Settings → Environment Variables**
2. Add a new variable:
   - **Name:** `VITE_API_URL`
   - **Value:** `https://race-timekeeping-backend.onrender.com` (the Render URL from Step 2)
   - **Environments:** Select all (Production, Preview, Development)
3. Click **Save**

### 3c: Deploy

1. Click **Deploy**
2. Vercel will build the frontend with the Render backend URL injected
3. Once deployed, you'll see a URL like: `https://race-timekeeping-frontend.vercel.app`

## Step 4: Test Cloud Deployment

### From Desktop/Laptop

1. Open `https://race-timekeeping-frontend.vercel.app` in a browser
2. Admin dashboard should work as before
3. You can import rosters and create checkpoints

### From Marshal Device (Phone/Tablet)

1. Get a marshal token from Admin → Marshal Links
2. Open this URL on the device: `https://race-timekeeping-frontend.vercel.app?token=<TOKEN>#<TOKEN>`
   - Replace `<TOKEN>` with the actual token (e.g., `415cc8e8f4`)
3. Marshal interface should load
4. Record splits, and they should sync to the cloud backend

## Troubleshooting

### Frontend can't connect to backend

**Problem:** `fetch() error` or `Cannot reach API`

**Solution:**
1. Verify `VITE_API_URL` is set in Vercel environment variables
2. Verify the Render backend URL is correct and accessible: `curl https://race-timekeeping-backend.onrender.com/api/bootstrap`
3. Check browser console (F12 → Network tab) for actual request URL

### Render backend is slow on first request

**Problem:** Long delay on first access

**Cause:** Free tier spins down after inactivity. First request wakes the server.

**Solution:** This is expected behavior. Consider upgrading to a paid plan for production if speed is critical.

### Database lost after redeployment

**Problem:** Data disappeared after re-deploying

**Solution:**
1. Ensure persistent disk is mounted at `/app/data`
2. Verify disk hasn't been accidentally deleted
3. In Render dashboard, check **Disks** tab to confirm disk is still there

## Rollback / Manual Redeploy

### If something breaks:

1. **Render backend:** Go to Render dashboard → service → **Manual Deploy** → pick a previous deployment
2. **Vercel frontend:** Go to Vercel dashboard → project → **Deployments** → click a previous deployment and redeploy

## Environment Variables Reference

| Variable | Where | Example Value | Purpose |
|----------|-------|----------------|---------|
| `VITE_API_URL` | Vercel Env | `https://race-timekeeping-backend.onrender.com` | Frontend tells Vite which backend URL to use |
| `PORT` | Render auto | `3001` | Backend listens on this port (Render sets it) |
| `HOST` | Render auto | `0.0.0.0` | Backend binds to all interfaces (via render.yaml) |

## Scaling Beyond Free Tier

If you need production-grade hosting:

- **Render Paid:** $12/month for shared CPU instance + persistent storage
- **Vercel Paid:** $20/month for Enterprise (or Pro at $20)
- **Database:** Upgrade to PostgreSQL on Render or use Supabase for separate DB tier

## Next Steps (Optional Enhancements)

1. **Custom Domain:** Link your own domain on both Render and Vercel
2. **CORS:** Add frontend URL to backend CORS config if needed
3. **Monitoring:** Set up Render alerts for service restarts
4. **Backup:** Periodically download SQLite DB from Render disk for backup

---

**Deployment Status:**
- ✅ Local development: Working
- ✅ Build process: Verified
- ⏳ Cloud deployment: Ready (follow steps above)
