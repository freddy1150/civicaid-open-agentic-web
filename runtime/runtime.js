// Browser-native runtime for Worldwide Agentic Web MVP 0.3.
// Loads agent-manifest.json + resolved network JSON, enforces trust/consent boundaries,
// supports visitor BYOK OpenAI-compatible routers, and includes a zero-key local fallback.

export class AgenticWebRuntime {
  constructor({ manifest, network, store, onTrace = () => {}, requestConsent = async () => true }) {
    this.manifest = manifest;
    this.network = network;
    this.store = store;
    this.onTrace = onTrace;
    this.requestConsent = requestConsent;
    this.byok = { baseUrl: manifest?.llm_router?.byok_router || "", apiKey: "", model: network?.llm_config?.model_name || "gpt-4o-mini" };
  }

  configureByok({ baseUrl, apiKey, model }) {
    if (baseUrl !== undefined) this.byok.baseUrl = baseUrl.trim();
    if (apiKey !== undefined) this.byok.apiKey = apiKey.trim();
    if (model !== undefined) this.byok.model = model.trim();
  }

  trace(step) {
    this.onTrace({ ts: new Date().toISOString(), ...step });
  }

  async invokeSiteAction(name, args) {
    const action = this.store.actions[name];
    if (!action) throw new Error(`Unknown site action: ${name}`);

    if (action.requires_consent) {
      this.trace({ agent: "trust_boundary", type: "consent_request", action: name, args });
      const approved = await this.requestConsent({
        kind: "site_write",
        action: name,
        summary: `Allow agent to execute write action "${name}" with ${JSON.stringify(args)}?`,
      });
      if (!approved) {
        this.trace({ agent: "trust_boundary", type: "consent_denied", action: name });
        return { denied: true, message: "Visitor declined write action." };
      }
    }

    const result = action.handler(args);
    this.trace({ agent: "site_action", type: action.effect, action: name, args, result });
    return result;
  }

  async invokePeerCheck(peerUrl) {
    const allowed = this.manifest.allowed_peers || [];
    const origin = new URL(peerUrl).origin;
    if (!allowed.includes(origin)) {
      this.trace({ agent: "trust_boundary", type: "peer_blocked", origin });
      return { allowed: false, message: `Peer origin ${origin} is blocked by peer_policy (${this.manifest.peer_policy?.mode}).` };
    }
    const approved = await this.requestConsent({
      kind: "peer_link",
      action: "load_peer_network",
      summary: `Allow CivicAid to contact peer agentic site ${origin} (your BYOK credentials are never shared with the peer)?`,
    });
    if (!approved) return { allowed: false, message: "Visitor declined peer site contact." };
    this.trace({ agent: "civicaid_coordinator", type: "peer_approved", origin });
    return { allowed: true, origin, message: `Peer consent granted for ${origin}. Ready to delegate cross-site medical transport lookup.` };
  }

  async run(userMessage) {
    const msg = String(userMessage || "").trim();
    this.trace({ agent: "civicaid_coordinator", type: "receive", message: msg });

    // If visitor configured BYOK credentials, call their OpenAI-compatible router for natural synthesis
    // after grounding with deterministic site actions.
    const plan = this._routeIntent(msg);
    this.trace({ agent: "civicaid_coordinator", type: "delegate", to: plan.agent, action: plan.action });

    let toolResult;
    if (plan.action === "peer_check") {
      toolResult = await this.invokePeerCheck("https://worldwideagenticweb.org/agent-manifest.json");
    } else if (plan.action) {
      toolResult = await this.invokeSiteAction(plan.action, plan.args);
    } else {
      toolResult = { info: "No matching site action; provide grounded guidance." };
    }

    if (this.byok.apiKey && this.byok.baseUrl) {
      try {
        const reply = await this._callByokLlm(msg, plan, toolResult);
        this.trace({ agent: plan.agent, type: "reply", mode: "byok" });
        return { reply, agent: plan.agent, toolResult };
      } catch (err) {
        this.trace({ agent: plan.agent, type: "byok_fallback", error: String(err.message || err) });
      }
    }

    const reply = this._formatGroundedReply(plan, toolResult);
    this.trace({ agent: plan.agent, type: "reply", mode: "local_grounded" });
    return { reply, agent: plan.agent, toolResult };
  }

  _routeIntent(msg) {
    const low = msg.toLowerCase();

    if (low.includes("cancel") && /ca-\d+/i.test(msg)) {
      const code = msg.match(/ca-\d+/i)[0].toUpperCase();
      return { agent: "shelter_dispatcher", action: "website_cancel_reservation", args: { code } };
    }

    if (low.includes("reserve") || low.includes("book")) {
      const bedsM = msg.match(/(\d+)\s*bed/i);
      const beds = bedsM ? Number(bedsM[1]) : 1;
      let shelter_id = "harborview";
      if (low.includes("oakridge")) shelter_id = "oakridge";
      else if (low.includes("pinecrest")) shelter_id = "pinecrest";
      const nameM = msg.match(/for\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)/);
      const emailM = msg.match(/[\w.+-]+@[\w.-]+\.\w+/);
      return {
        agent: "shelter_dispatcher",
        action: "website_reserve_bed",
        args: {
          shelter_id,
          guest_name: nameM ? nameM[1] : "Walk-in Visitor",
          contact: emailM ? emailM[0] : "",
          beds,
        },
      };
    }

    if (low.includes("peer") || low.includes("transport") || low.includes("clinic network")) {
      return { agent: "civicaid_coordinator", action: "peer_check", args: {} };
    }

    if (low.includes("supply") || low.includes("formula") || low.includes("water") || low.includes("blanket") || low.includes("insulin") || low.includes("medical kit")) {
      const distM = msg.match(/district\s*\d+/i);
      let item = "";
      for (const kw of ["formula", "water", "blanket", "insulin", "medical"]) {
        if (low.includes(kw)) { item = kw; break; }
      }
      return {
        agent: "supply_locator",
        action: "website_list_supplies",
        args: { item, district: distM ? distM[0] : "" },
      };
    }

    return {
      agent: "shelter_dispatcher",
      action: "website_list_shelters",
      args: {
        wheelchair_accessible: low.includes("wheelchair") || low.includes("accessible") || low.includes("step-free") ? true : undefined,
        pet_friendly: low.includes("pet") || low.includes("dog") || low.includes("cat") ? true : undefined,
        min_beds: 1,
      },
    };
  }

  async _callByokLlm(userMsg, plan, toolResult) {
    const endpoint = `${this.byok.baseUrl.replace(/\/$/, "")}/chat/completions`;
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.byok.apiKey}`,
      },
      body: JSON.stringify({
        model: this.byok.model,
        messages: [
          { role: "system", content: "You are CivicAid Coordinator. Answer concisely using ONLY the grounded tool result JSON. Never invent numbers or IDs." },
          { role: "user", content: `Visitor request: ${userMsg}\nDelegated agent: ${plan.agent}\nGrounded tool result: ${JSON.stringify(toolResult)}` },
        ],
      }),
    });
    if (!res.ok) throw new Error(`Router HTTP ${res.status}`);
    const data = await res.json();
    return data.choices?.[0]?.message?.content?.trim() || this._formatGroundedReply(plan, toolResult);
  }

  _formatGroundedReply(plan, result) {
    if (result?.denied) return `Action cancelled: ${result.message}`;
    if (plan.action === "website_list_shelters") {
      if (!result.count) return "No shelters currently match all of those filters.";
      const lines = result.shelters.map(
        (s) => `• ${s.name} (${s.district}, ${s.address}) — ${s.beds_available} beds free | Wheelchair: ${s.wheelchair_accessible ? "Yes" : "No"} | Pets: ${s.pet_friendly ? "Yes" : "No"}`
      );
      return `Found ${result.count} matching shelter(s) (highlighted on the board):\n${lines.join("\n")}`;
    }
    if (plan.action === "website_list_supplies") {
      if (!result.count) return "No matching relief supplies found in that district.";
      const lines = result.supplies.map((s) => `• ${s.item}: ${s.units} units (${s.status}) at ${s.hub}`);
      return `Live supply inventory:\n${lines.join("\n")}`;
    }
    if (plan.action === "website_reserve_bed") {
      const r = result.reservation;
      return `Confirmed! Reservation ${r.code} for ${r.guest_name} (${r.beds} bed(s) at ${r.shelter_name}). Remaining beds updated live to ${result.remaining_beds}.`;
    }
    if (plan.action === "website_cancel_reservation") {
      return `Reservation ${result.cancelled} cancelled. ${result.returned_beds} bed(s) returned to ${result.shelter}.`;
    }
    if (plan.action === "peer_check") {
      return result.message;
    }
    return "I can help check accessible/pet-friendly shelters, locate emergency supplies, or reserve/cancel shelter beds.";
  }
}
