# CivicAid — Open Agentic Community Relief Hub

Built for the **Open Agentic Web Challenge (Cognizant AI Lab + Mozilla + MIT Media Lab NANDA)**.

## Spec Conformance (Worldwide Agentic Web MVP 0.3)
- `agent-manifest.json` — public machine-readable manifest with network index, peer policy (`closed`), BYOK router metadata, and sample queries.
- `civicaid.network.json` — portable, data-only 3-agent network (`civicaid_coordinator` -> `shelter_dispatcher` + `supply_locator`) with typed site-action schemas.
- `runtime/runtime.js` — browser-native JS runtime with visitor BYOK (OpenAI-compatible / Otari) + zero-key grounded fallback, explicit write-action consent, and peer-origin policy enforcement.
- `site-actions.js` — explicitly registered local `read`/`write` site actions wired directly to live DOM updates.
- `agent-mcp.json` & `links.json` — static bundle metadata and peer link declarations.

## Run Locally
```bash
python -m http.server 8080
# Open http://localhost:8080
```

## Run Conformance Tests
```bash
node test/conformance.test.mjs
```

## Deploy to GitHub Pages (1-Click Public URL for Devpost Submission)
1. Push this directory to a public GitHub repository.
2. Go to **Settings -> Pages -> Deploy from branch (`main` / root)**.
3. Submit the live `https://<user>.github.io/<repo>/` URL on Devpost.
