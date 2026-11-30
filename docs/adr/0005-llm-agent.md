# 5. Voice agent on Gemini Live

- Gemini Live API for speech in and out and tool calls; key and model from env. Our server relays the audio and runs the tools.
- The page shows a full reply, then plays it; interruptions stop the audio. No speech before tool calls.
- Blocking tools check the screen: `open_contact_form`, `read_form`, `fill_fields`, `read_back`, `save`. Time and action limits per turn; after an interruption, only the current action finishes.
- `read_back` shows the form's values. Code allows `save` only after the full question, a clear yes in the transcript and no form changes.
- `save` returns "started"; the result follows. An unclear save is never retried.
- Before the connection limit, but not during Save, the server pauses. The user continues in a new connection with text context.

**Why:** built-in interruptions, no separate speech services. Gemini can cut off speech before tool calls and cancel a running `save` call.

**Limit:** one provider, in preview. Full text first delays audio. Speech can be misheard, so the user checks the page.
