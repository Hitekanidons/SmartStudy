# HitekaniSmartStudy

Personal academic management system for Hitekani Ngobeni — BICT, University of Mpumalanga, 2027.

## Stack
React 18 · Vite 5 · Tailwind 3 · React Router 6 · Recharts · Lucide React · Supabase (auth + Postgres + Storage) · Vercel

## Setup
1. `npm install`
2. Create a Supabase project
3. Run `supabase/schema.sql` in the SQL Editor
4. Create your auth user in Supabase → Authentication → Users → Add user
5. Disable public sign-ups (Authentication → Providers → Email → turn off "Enable sign ups")
6. `cp .env.example .env.local` and fill in your Supabase URL + anon key
7. `npm run dev`

## Commands
- `npm run dev` — start dev server (http://localhost:5173)
- `npm run build` — production build → `dist/`
- `npm run preview` — serve production build locally
- `npm test` — run unit tests

## Deploy
Push to GitHub → import on Vercel → add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` env vars → Deploy.

## iPhone PWA
Open the Vercel URL in **Safari** → Share → Add to Home Screen → turn on "Open as Web App" → Add.