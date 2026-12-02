# 3. Playwright drives external EspoCRM

- EspoCRM: the public demo; URL from env, login as its preselected user.
- Playwright, one headless Chromium in its sandbox (custom seccomp profile), one context and its own login per session.
- Our own collector reads the form's text fields and the Salutation and Phone Type lists with their options, and gives the model a short list. The model picks a field by its label; the code fills it by its EspoCRM name.
- A strategy per field type enters a value, reads it from the form and formats it for the check after Save. Text is pasted. Dates are typed key by key, because EspoCRM clears pasted ones, in the date format that EspoCRM sends at login; our code uses `YYYY-MM-DD`. List options are clicked, because EspoCRM hides the real `select` and keeps only the chosen option in it.
- Buttons and links are found by role and name or by EspoCRM's markup. After Save, the contact's page must show every filled value. Phone Type is read back and checked only with a phone number, because it is Mobile by default and EspoCRM doesn't save it alone.
- Frames show what the agent clicks and fills. A pause on the contacts page gives the user time to notice Create Contact.
- Live view: CDP screencast over the session socket, view-only.

**Why:** reading the screen needs no model call. EspoCRM doesn't link labels to inputs, so `getByLabel` misses them. The sandbox separates public pages from our API keys.

**Limit:** the code depends on EspoCRM's markup. Any demo user can change the date format; a change during a session isn't noticed, and if the format can't be read, `DD/MM/YYYY` is used. A swapped day and month then makes Save unclear. Fields that link to other records aren't supported. Frames and pauses delay the reply. Demo data is public.
