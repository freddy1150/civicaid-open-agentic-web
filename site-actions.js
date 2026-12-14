// Explicitly registered local site actions conforming to Worldwide Agentic Web MVP 0.3.
// Pure ES module: runs in both browser and Node.js conformance tests.

export function createCivicAidStore() {
  const state = {
    shelters: [
      {
        id: "harborview",
        name: "Harborview Community Center",
        district: "District 1",
        address: "420 Pier Ave",
        beds_available: 18,
        wheelchair_accessible: true,
        pet_friendly: true,
        medical_staff: true,
      },
      {
        id: "oakridge",
        name: "Oakridge High School Gym",
        district: "District 2",
        address: "88 Oakridge Blvd",
        beds_available: 42,
        wheelchair_accessible: true,
        pet_friendly: false,
        medical_staff: true,
      },
      {
        id: "pinecrest",
        name: "Pinecrest Library Annex",
        district: "District 3",
        address: "15 Pine St",
        beds_available: 9,
        wheelchair_accessible: false,
        pet_friendly: true,
        medical_staff: false,
      },
    ],
    supplies: [
      { hub: "District 3 Civic Depot", district: "District 3", item: "Infant Formula", units: 64, status: "In Stock" },
      { hub: "District 3 Civic Depot", district: "District 3", item: "Clean Water (5L)", units: 210, status: "In Stock" },
      { hub: "Harborview Relief Desk", district: "District 1", item: "First-Aid Medical Kits", units: 38, status: "In Stock" },
      { hub: "Oakridge Supply Van", district: "District 2", item: "Thermal Blankets", units: 120, status: "In Stock" },
      { hub: "Oakridge Supply Van", district: "District 2", item: "Insulin Cool Packs", units: 14, status: "Low Stock" },
    ],
    reservations: [
      { code: "CA-1042", shelter_id: "oakridge", shelter_name: "Oakridge High School Gym", guest_name: "David Lin", contact: "david@example.org", beds: 2, status: "confirmed" },
    ],
    highlightedShelterIds: [],
    nextSeq: 1043,
  };

  const listeners = new Set();
  const notify = () => listeners.forEach((fn) => fn(state));

  const actions = {
    website_list_shelters: {
      effect: "read",
      requires_consent: false,
      handler({ wheelchair_accessible, pet_friendly, min_beds = 1 } = {}) {
        const matches = state.shelters.filter((s) => {
          if (wheelchair_accessible === true && !s.wheelchair_accessible) return false;
          if (pet_friendly === true && !s.pet_friendly) return false;
          if (s.beds_available < Number(min_beds || 1)) return false;
          return true;
        });
        state.highlightedShelterIds = matches.map((m) => m.id);
        notify();
        return { count: matches.length, shelters: matches };
      },
    },

    website_list_supplies: {
      effect: "read",
      requires_consent: false,
      handler({ item = "", district = "" } = {}) {
        const itemQ = String(item).toLowerCase().trim();
        const distQ = String(district).toLowerCase().trim();
        const matches = state.supplies.filter((s) => {
          const okItem = !itemQ || s.item.toLowerCase().includes(itemQ) || itemQ.split(/\s+/).some((w) => w.length > 2 && s.item.toLowerCase().includes(w));
          const okDist = !distQ || s.district.toLowerCase().includes(distQ);
          return okItem && okDist;
        });
        return { count: matches.length, supplies: matches };
      },
    },

    website_reserve_bed: {
      effect: "write",
      requires_consent: true,
      handler({ shelter_id, guest_name, contact = "", beds = 1 } = {}) {
        const count = Number(beds);
        if (!Number.isInteger(count) || count < 1 || count > 10) {
          throw new Error("beds must be an integer between 1 and 10.");
        }
        const shelter = state.shelters.find(
          (s) => s.id === shelter_id || s.name.toLowerCase().includes(String(shelter_id || "").toLowerCase())
        );
        if (!shelter) throw new Error(`Shelter not found: ${shelter_id}`);
        if (shelter.beds_available < count) {
          throw new Error(`Only ${shelter.beds_available} beds available at ${shelter.name}.`);
        }
        const name = String(guest_name || "").trim();
        if (!name) throw new Error("guest_name is required.");

        shelter.beds_available -= count;
        const code = `CA-${state.nextSeq++}`;
        const rec = {
          code,
          shelter_id: shelter.id,
          shelter_name: shelter.name,
          guest_name: name,
          contact: String(contact || "").trim(),
          beds: count,
          status: "confirmed",
        };
        state.reservations.unshift(rec);
        state.highlightedShelterIds = [shelter.id];
        notify();
        return { reservation: rec, remaining_beds: shelter.beds_available };
      },
    },

    website_cancel_reservation: {
      effect: "write",
      requires_consent: true,
      handler({ code } = {}) {
        const rec = state.reservations.find((r) => r.code.toUpperCase() === String(code || "").toUpperCase() && r.status === "confirmed");
        if (!rec) throw new Error(`Active reservation not found: ${code}`);
        rec.status = "cancelled";
        const shelter = state.shelters.find((s) => s.id === rec.shelter_id);
        if (shelter) shelter.beds_available += rec.beds;
        notify();
        return { cancelled: rec.code, returned_beds: rec.beds, shelter: shelter?.name };
      },
    },
  };

  return {
    state,
    actions,
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}
