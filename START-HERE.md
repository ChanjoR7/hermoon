# Start here

You need Node 22.18 or newer (https://nodejs.org).

```bash
npm install
npm run dev      # opens the app for changing it; it works without any keys
npm test
```

- Pages are in `src/pages`, pieces in `src/components`, the health rules in `src/engine`, words and choices in `src/data`, the server in `server`.
- Accounts and Lutéa's typed questions need **your own** free keys: a MongoDB Atlas link (`npm run database`) and a Groq key (`npm run lutea:key`). They are kept in `.env.local`, which is never shared.
- `npm run host` publishes to whichever Cloudflare account you are logged in to. The live site belongs to Chanjo.
