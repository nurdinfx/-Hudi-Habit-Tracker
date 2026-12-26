# -Hudi-Habit-Tracker

**Hudi-Habit-Tracker** is a multi-user, offline-capable, installable Progressive Web App (PWA) powered by **Supabase PostgreSQL**, **Node.js + Express 5**, **React 19 + TypeScript**, **Tailwind CSS v4**, **Framer Motion**, and **real Web Push (VAPID)**.

- **Multi-User Isolation**: Every user registers a private account with `scrypt` password hashing and HttpOnly session cookies. All data is strictly scoped by `user_id` inside Supabase PostgreSQL.
- **Zero Mock Data**: All habits, streaks, XP, goals, challenges, reminders, and notifications run on real dates in each user's real IANA timezone.
- **Installable PWA**: Full Web App Manifest, custom **Hudi-Habit-Tracker** glassmorphic "H" icon in 14 PNG sizes, `apple-touch-icon.png`, maskable icons (`192x192`, `512x512`), 7 iOS/iPadOS startup splash screens, app shortcuts, and versioned Service Worker (`hudi-v2.0.0`).
- **Real Web Push & Scheduler**: Auto-generated server-side VAPID keys, HTTPS endpoint validation, quiet hours, deduplication, and a server-side scheduler (no browser `setTimeout`).
- **Offline Sync**: Per-user IndexedDB snapshots + persistent pending action queue with idempotent `/api/sync/batch` replay.

## Environment Variables

Copy `.env.example` to `.env` and fill in your Supabase PostgreSQL URL:

```env
DATABASE_URL=postgresql://postgres.[PROJECT-REF]:[YOUR-PASSWORD]@aws-0-eu-north-1.pooler.supabase.com:6543/postgres
PORT=3001
NODE_ENV=production
```

*(Never commit `.env` to GitHub — it is already listed in `.gitignore`.)*

## Run Locally

```bash
npm install
npm run build
npm start
```

Open `http://localhost:3001`.
