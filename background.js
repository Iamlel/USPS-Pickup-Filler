/*
 * USPS Pickup Filler — background service worker.
 * Auto-fills the pickup form on page load when the toggle is enabled.
 */
importScripts("shared.js"); // provides fillForm()

const PICKUP_URL = /tools\.usps\.com\/.*schedule-pickup/i;

function maybeAutofill(tabId, url) {
  if (!PICKUP_URL.test(url || "")) return;
  chrome.storage.local.get(["uspsPickup", "autofill", "autostep2"], (res) => {
    if (!res || !res.autofill) return;
    const data = { ...(res.uspsPickup || {}), step2: !!res.autostep2 };
    chrome.scripting
      .executeScript({
        target: { tabId },
        world: "MAIN",
        func: fillForm,
        args: [data],
      })
      .catch(() => {});
  });
}

// Full page loads.
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === "complete") maybeAutofill(tabId, tab.url);
});

// In-app (SPA) navigations that don't trigger a full reload.
if (chrome.webNavigation) {
  chrome.webNavigation.onHistoryStateUpdated.addListener((details) => {
    if (details.frameId === 0) maybeAutofill(details.tabId, details.url);
  });
}
