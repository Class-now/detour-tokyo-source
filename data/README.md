# data/

Built by `scripts/build-data.mjs` and gitignored (see `docs/data-licenses.md`): `stations.json`, `graph.json`, `facilities.json`, `bus.json`.

- `npm run data` builds from ODPT when `ODPT_CONSUMER_KEY` is set (plus challenge operators with `ODPT_CHALLENGE_KEY`), otherwise from the synthetic `fixtures/odpt/` (served as sample data). `npm run deploy` runs it first.
- `node scripts/build-data.mjs --fixtures` forces the fixtures (used by `npm run dev`); `--live-public` uses only the keyless api-public host (Toei rail, Toei GTFS-Pathways, Toei Bus GTFS).
- `npm run build`, `npm test` and `npm run typecheck` create the files from the fixtures when they are missing.
