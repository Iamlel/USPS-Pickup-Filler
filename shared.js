/*
 * USPS Pickup Filler — shared fill engine.
 *
 * fillForm() is injected into the USPS "Schedule a Pickup" page and runs in the
 * page's MAIN world (same context as USPS's own scripts) so that the masked
 * numeric fields register the values. It must be fully self-contained: no
 * chrome.* APIs and every helper defined inside.
 *
 * It is loaded by both popup.js (manual Fill button) and background.js
 * (auto-fill on page load).
 */
async function fillForm(data) {
  "use strict";

  // Field key -> selectors to try in order (exact USPS id first).
  const STEP_ONE = {
    company: ["#companyName"],
    firstName: ["#firstName", "input[autocomplete='given-name']"],
    middleInitial: ["#middleInitial"],
    lastName: ["#lastName", "input[autocomplete='family-name']"],
    street: ["#addressLineOne", "input[autocomplete='address-line1']"],
    street2: ["#addressLineTwo", "input[autocomplete='address-line2']"],
    city: ["#city", "input[autocomplete='address-level2']"],
    state: ["#state", ".step-one-state-dropdown"],
    zip: ["#zipCode", ".step-one-zip-code-form", "input[autocomplete='postal-code']"],
    phone: ["#phoneNumber", ".step-one-telephone-form", "input[autocomplete='tel']"],
    ext: ["#phoneExt", ".step-one-extension-form"],
    email: ["#emailAddress", "input[autocomplete='email']"],
  };
  const STEP_TWO = {
    packageLocation: ["#packageLocation"],
    instructions: ["#step-two-desc-item-textarea"],
  };
  const REQUIRED = ["firstName", "lastName", "street", "city", "state", "zip", "phone", "email"];
  const CHECK_AVAIL_BTN = "#webToolsAddressCheck";

  // ---- helpers ----
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function find(selectors) {
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      if (el) return el;
    }
    return null;
  }

  function isVisible(el) {
    return !!(el && el.offsetParent !== null && !el.disabled);
  }

  // Wait until selector() returns a truthy element, up to timeout ms.
  async function waitFor(selectorFn, timeout = 10000, step = 250) {
    for (let waited = 0; waited <= timeout; waited += step) {
      const el = selectorFn();
      if (el) return el;
      await sleep(step);
    }
    return null;
  }

  function setNativeValue(el, value) {
    const desc = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value");
    if (desc && desc.set) desc.set.call(el, value);
    else el.value = value;
  }

  function fireEvents(el) {
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    el.dispatchEvent(new Event("blur", { bubbles: true }));
  }

  // Simulate real typing (masked fields honor it), with a native-set fallback.
  function setInputValue(el, value) {
    el.focus();
    let typed = false;
    try {
      if (el.setSelectionRange) el.setSelectionRange(0, el.value.length);
      else if (el.select) el.select();
      typed = document.execCommand("insertText", false, value);
    } catch (e) {
      typed = false;
    }
    if (!typed || el.value !== value) setNativeValue(el, value);
    fireEvents(el);
  }

  // Pick a <select> option: exact value, then exact text, then loose contains.
  // (A loose-only match mis-picks e.g. "CA" -> "AmeriCAn Samoa".)
  function setSelect(el, value) {
    const wanted = String(value).toUpperCase();
    const passes = [
      (o) => o.value.toUpperCase() === wanted,
      (o) => o.text.toUpperCase() === wanted,
      (o) => o.text.toUpperCase().includes(wanted),
    ];
    for (const test of passes) {
      for (const opt of el.options) {
        if (opt.value && test(opt)) {
          el.value = opt.value;
          fireEvents(el);
          return true;
        }
      }
    }
    return false;
  }

  // Fill one field map; returns count filled and a list of missing keys.
  function fillGroup(map) {
    let filled = 0;
    const missing = [];
    for (const key of Object.keys(map)) {
      const value = data[key];
      if (value == null || value === "") continue;
      const el = find(map[key]);
      if (!el) {
        missing.push(key);
        continue;
      }
      if (el.tagName === "SELECT") {
        if (!setSelect(el, value)) missing.push(key);
        else filled++;
      } else {
        setInputValue(el, value);
        filled++;
      }
    }
    return { filled, missing };
  }

  // ---- run ----
  const result = { filled: 0, missing: [], step2: "skipped" };

  // Wait for the step-one form to render (it's a single-page app).
  await waitFor(() => document.querySelector("#firstName") || document.querySelector("#state"));

  // 1) Business checkbox first (reveals the company field).
  if (data.business) {
    const cb = document.querySelector("#isBusinessAddress");
    if (cb && !cb.checked) {
      cb.click();
      result.filled++;
    }
  }

  // 2) Step-one text/select fields.
  const one = fillGroup(STEP_ONE);
  result.filled += one.filled;
  result.missing.push(...one.missing);

  // 3) Dog radio question.
  if (data.dog === "YES" || data.dog === "NO") {
    const radio = document.querySelector(
      data.dog === "YES" ? "#first-radio-verification" : "#second-radio-verification"
    );
    if (radio) {
      if (!radio.checked) radio.click();
      result.filled++;
    }
  }

  // 4) Verify pass — masks can clear inputs a tick later; re-assert them.
  await sleep(300);
  for (const key of Object.keys(STEP_ONE)) {
    const value = data[key];
    if (value == null || value === "") continue;
    const el = find(STEP_ONE[key]);
    if (el && el.tagName !== "SELECT" && el.value !== value) {
      setNativeValue(el, value);
      fireEvents(el);
    }
  }

  // 5) Optionally continue: Check Availability -> step two.
  if (!data.step2) return result;

  const haveRequired = REQUIRED.every((k) => data[k]);
  if (!haveRequired) {
    result.step2 = "needs-required-fields";
    return result;
  }

  const btn = document.querySelector(CHECK_AVAIL_BTN);
  if (!btn) {
    result.step2 = "no-button";
    return result;
  }
  btn.click();

  // Wait for step two (the package-location dropdown becomes usable).
  const pkg = await waitFor(() => {
    const el = document.querySelector("#packageLocation");
    return isVisible(el) ? el : null;
  }, 12000);

  if (!pkg) {
    // Usually means USPS wants the address confirmed manually first.
    result.step2 = "not-reached";
    return result;
  }

  const two = fillGroup(STEP_TWO);
  result.filled += two.filled;
  result.missing.push(...two.missing);
  result.step2 = "reached";
  return result;
}
