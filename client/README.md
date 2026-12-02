# BookNest website (React + Vite)

See the project [README](../README.md) for setup. Short version:

```bash
cp .env.example .env     # VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, VITE_API_URL
npm install
npm run dev              # http://localhost:5173
npm run build            # type check + production build into dist/
npm run lint
```

`vercel.json` holds the single-page-app rewrite and the security headers (including the Content-Security-Policy that the browser tests also run under).
