# Smart Maps — Repository Instructions

## Documentation Sync After Every Push

After every push or meaningful code update to this repository:

1. Update `README.md` so features, API routes, project structure, setup instructions, and verified benchmark numbers match the actual code.
2. Append a concise entry to `CHANGELOG.md` describing what changed (and what was removed, if applicable).
3. Update `package.json` `description` if the app's core scope changes.
4. Update the **Smart Maps** row/summary in the GitHub profile README (`harshatula/harshatula`) whenever major features, live links, or project descriptions change.

## Architecture Principles

- Keep the app focused on **Satellite Maps, Directions, and Weather Along the Route**.
- Use real external APIs (Esri World Imagery, OSRM, Open-Meteo, RainViewer, Nominatim) and never fabricate coordinates, weather values, or routes.
- Preserve zero-key out-of-the-box deployment on Vercel.
