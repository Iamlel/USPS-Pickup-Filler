# USPS Pickup Filler

A Chrome extension that saves your name, address, and contact details and fills
them into the USPS **Schedule a Pickup** form in one click — then optionally
checks availability and sets your pickup location automatically.

## Features

- Stores all Step 1 fields: name, company (business addresses), street, city,
  state, ZIP, phone, extension, email, and the "dog at address?" question.
- One-click **Fill** populates the live form. Phone auto-formats to
  `000-000-0000`; ZIP/phone/ext accept digits only.
- **Check availability & set pickup location** — after filling, clicks
  *Check Availability* and, on Step 2, sets your package location and any
  special instructions.
- **Auto-fill when I open the pickup page** — does all of the above
  automatically as soon as the pickup page loads.
- Everything is stored locally in your browser (`chrome.storage.local`); nothing
  is sent anywhere.

## Install (unpacked)

1. Open `chrome://extensions`.
2. Turn on **Developer mode** (top-right).
3. Click **Load unpacked** and select this folder.
4. Pin the extension for quick access.

## Usage

1. Click the icon and enter your details once — they save as you type.
2. Toggle the two switches at the top to taste.
3. Open the USPS Schedule a Pickup page and click **Fill** (or just open the
   page if auto-fill is on).

The status line reports how many fields were filled and whether Step 2 was
reached. If USPS asks you to confirm/standardize the address, do that once, then
click Fill again to continue to Step 2.

**Disclaimer:** This is fully vibe-coded.
