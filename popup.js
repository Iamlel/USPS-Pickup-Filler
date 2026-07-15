/*
 * USPS Pickup Filler — popup logic.
 * The injected fill engine (fillForm) lives in shared.js, loaded first.
 */
"use strict";

// Field ids that hold a value we save and send to the page.
const VALUE_FIELDS = [
  "company",
  "firstName",
  "middleInitial",
  "lastName",
  "street",
  "street2",
  "city",
  "state",
  "zip",
  "phone",
  "ext",
  "email",
  "packageLocation",
  "instructions",
];
// All persisted inputs (values + the two checkbox/select extras).
const SAVED_FIELDS = [...VALUE_FIELDS, "business", "dog"];

const $ = (id) => document.getElementById(id);
const statusEl = $("status");

function setStatus(message, isError) {
  statusEl.textContent = message;
  statusEl.className = isError ? "error" : "";
}

// Show script errors in the popup instead of failing silently.
window.addEventListener("error", (e) => setStatus("Popup error: " + e.message, true));

// Storage wrapper that degrades gracefully if the API is unavailable.
const store =
  typeof chrome !== "undefined" && chrome.storage && chrome.storage.local
    ? chrome.storage.local
    : { get: (_keys, cb) => cb({}), set: () => {} };

/* ------------------------------ input behavior ------------------------------ */

// Phone: digits only, auto-formatted to 000-000-0000.
function formatPhone(raw) {
  const d = String(raw).replace(/\D/g, "").slice(0, 10);
  if (d.length <= 3) return d;
  if (d.length <= 6) return `${d.slice(0, 3)}-${d.slice(3)}`;
  return `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`;
}
$("phone").addEventListener("input", () => {
  $("phone").value = formatPhone($("phone").value);
});

// ZIP and extension: digits only.
["zip", "ext"].forEach((id) => {
  $(id).addEventListener("input", () => {
    $(id).value = $(id).value.replace(/\D/g, "");
  });
});

// Company field only applies to business addresses.
function syncCompany() {
  $("companyWrap").style.display = $("business").checked ? "block" : "none";
}
$("business").addEventListener("change", syncCompany);

/* -------------------------------- persistence ------------------------------- */

function collectData() {
  const data = {};
  VALUE_FIELDS.forEach((id) => {
    data[id] = $(id).value;
  });
  data.business = $("business").checked;
  data.dog = $("dog").value;
  return data;
}

function saveData() {
  store.set({ uspsPickup: collectData() });
}

SAVED_FIELDS.forEach((id) => {
  $(id).addEventListener("input", saveData);
  $(id).addEventListener("change", saveData);
});

// Settings toggles are stored separately from the field values.
const SETTINGS = ["autofill", "autostep2"];
store.get(SETTINGS, (res) => {
  SETTINGS.forEach((key) => {
    $(key).checked = !!(res && res[key]);
  });
});
SETTINGS.forEach((key) => {
  $(key).addEventListener("change", () => store.set({ [key]: $(key).checked }));
});

// Restore saved field values.
store.get("uspsPickup", (res) => {
  const data = (res && res.uspsPickup) || {};
  VALUE_FIELDS.forEach((id) => {
    if (data[id] != null) $(id).value = data[id];
  });
  $("phone").value = formatPhone($("phone").value); // normalize legacy digits
  $("business").checked = !!data.business;
  if (data.dog != null) $("dog").value = data.dog;
  syncCompany();
});

/* --------------------------------- actions ---------------------------------- */

$("clear").addEventListener("click", () => {
  VALUE_FIELDS.forEach((id) => {
    $(id).value = "";
  });
  $("business").checked = false;
  $("dog").value = "";
  syncCompany();
  saveData();
  setStatus("Cleared.");
});

$("fill").addEventListener("click", async () => {
  const data = collectData();
  data.phone = formatPhone(data.phone);
  data.step2 = $("autostep2").checked;
  saveData();

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.id) {
    setStatus("No active tab found.", true);
    return;
  }

  setStatus("Filling…");
  try {
    const [{ result } = {}] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      world: "MAIN", // same context as USPS's scripts, so masked fields register
      func: fillForm,
      args: [data],
    });
    reportResult(result);
  } catch (e) {
    setStatus("Can't fill this page. Open the USPS pickup form first.", true);
  }
});

function reportResult(r) {
  if (!r || r.filled === 0) {
    setStatus("No matching fields found on this page.", true);
    return;
  }
  let msg = `Filled ${r.filled} field${r.filled === 1 ? "" : "s"}.`;
  const step2Notes = {
    reached: " Reached step 2.",
    "not-reached": " Couldn't reach step 2 — confirm the address on USPS, then Fill again.",
    "needs-required-fields": " Fill all required fields to check availability.",
    "no-button": "",
    skipped: "",
  };
  msg += step2Notes[r.step2] || "";
  if (r.missing && r.missing.length) msg += ` Not found: ${r.missing.join(", ")}.`;
  const isError = r.step2 === "not-reached" || (r.missing && r.missing.length > 0);
  setStatus(msg.trim(), isError);
}
