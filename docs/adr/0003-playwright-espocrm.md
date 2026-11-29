# 3. Playwright drives external EspoCRM

- EspoCRM is the public demo `https://demo.us.espocrm.com/`. URL, user and optional password come from env; the demo has no password field.
- Playwright + one headless Chromium, one context per session. The server logs in once and shares `storageState`; if the login page appears, it logs in again.
- Viewport 1440×810: at 1280 the menu collapses to icons and its links have no names.
- Agent reads the screen as an accessibility snapshot, never raw HTML. It acts by role and name, not coordinates.
- Form fields: our own collector pairs each visible label with the controls in its form cell. EspoCRM does not link labels to inputs, so `getByLabel` misses them.
- Live view: CDP screencast, JPEG frames over the session socket, view-only. The server has no input events. A frame is acked to Chromium only after the page gets it. A page that joins or rejoins gets the latest frame at once.

**Why:** reading the screen needs no model call, and actions hit the named element. Late acks give a slow page fewer frames, not old ones. A still screen sends no new frames, so a page that joins would stay blank.

**Limit:** the collector depends on EspoCRM's form layout. All sessions share one CRM account. The demo is public, so anyone using it can see and change its data.
