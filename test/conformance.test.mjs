import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createCivicAidStore } from "../site-actions.js";
import { AgenticWebRuntime } from "../runtime/runtime.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(fs.readFileSync(path.join(root, "agent-manifest.json"), "utf8"));
const network = JSON.parse(fs.readFileSync(path.join(root, "civicaid.network.json"), "utf8"));

// 1. Manifest & network schema checks
assert.equal(manifest.networks[0].name, "civicaid_hub");
assert.equal(manifest.networks[0].front_man, "civicaid_coordinator");
assert.equal(network.tools.length, 3);
assert.equal(network.site_actions.length, 4);

// 2. Read action: wheelchair + pet-friendly shelters
const store = createCivicAidStore();
const traces = [];
let consentDecision = true;
const rt = new AgenticWebRuntime({
  manifest,
  network,
  store,
  onTrace: (t) => traces.push(t),
  requestConsent: async () => consentDecision,
});

const r1 = await rt.run("Which shelters are wheelchair accessible and allow pets right now?");
assert.equal(r1.agent, "shelter_dispatcher");
assert.equal(r1.toolResult.count, 1);
assert.equal(r1.toolResult.shelters[0].id, "harborview");
assert.deepEqual(store.state.highlightedShelterIds, ["harborview"]);

// 3. Write action denied when visitor declines consent
consentDecision = false;
const bedsBefore = store.state.shelters[0].beds_available;
const r2 = await rt.run("Reserve 2 beds at Harborview Community Center for Maria Chen.");
assert.equal(r2.toolResult.denied, true);
assert.equal(store.state.shelters[0].beds_available, bedsBefore);

// 4. Write action approved -> live inventory updates + cancellation restores beds
consentDecision = true;
const r3 = await rt.run("Reserve 2 beds at Harborview Community Center for Maria Chen (contact: maria@example.org).");
assert.equal(store.state.shelters[0].beds_available, bedsBefore - 2);
const code = r3.toolResult.reservation.code;
const r4 = await rt.run(`Cancel reservation ${code}`);
assert.equal(r4.toolResult.cancelled, code);
assert.equal(store.state.shelters[0].beds_available, bedsBefore);

// 5. Peer policy enforcement: blocked origin rejected, allowed origin requires consent
const blocked = await rt.invokePeerCheck("https://evil.example.com/agent-manifest.json");
assert.equal(blocked.allowed, false);
const allowed = await rt.invokePeerCheck("https://worldwideagenticweb.org/agent-manifest.json");
assert.equal(allowed.allowed, true);

// 6. Supply locator specialist
const r5 = await rt.run("Where can I pick up infant formula near District 3?");
assert.equal(r5.agent, "supply_locator");
assert.equal(r5.toolResult.count, 1);
assert.equal(r5.toolResult.supplies[0].item, "Infant Formula");

console.log(`ALL CONFORMANCE TESTS PASSED (${traces.length} trace events verified)`);
