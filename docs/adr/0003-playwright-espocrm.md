# 3. Playwright drives external EspoCRM

- EspoCRM: the public demo; URL from env, login as its preselected user.
- Playwright, one headless Chromium in its sandbox (custom seccomp profile), one context and its own login per session.
- Agent reads an accessibility snapshot and acts by role and name. Our own collector finds form fields by visible label.
- Live view: CDP screencast over the session socket, view-only.

**Why:** reading the screen needs no model call. EspoCRM doesn't link labels to inputs, so `getByLabel` misses them. The sandbox separates public pages from our API keys.

**Limit:** the collector depends on EspoCRM's form layout. Demo data is public.
