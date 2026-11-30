# 5. Voice agent on Gemini Live

- Gemini Live API for speech in and out and tool calls; key and model from env. Our server relays the audio and runs the tools.
- The page shows a full reply, then plays it; interruptions stop the audio. No speech before tool calls.
- Blocking tools check the screen: `open_contact_form`, `read_form`, `fill_fields`, `read_back`, `save`. Time and action limits per turn; after an interruption, only the current action finishes.
- `read_back` returns the form's values; the agent says them and asks for a yes. Code allows `save` only after a `read_back` with no `fill_fields` since. The model decides whether the user said yes; the eval checks that it waits.
- `save` waits up to 5 s for the result, including 1 s with a frame around the button. If it takes longer or the user interrupts, the result follows in a message. An unclear save is never retried.
- If the connection closes, the server resumes the conversation with Gemini's session resumption handle. If Gemini refuses the handle, a new conversation starts.
- Before the connection limit, but not during Save, the server pauses. The user continues in a resumed connection.

**Why:** built-in interruptions, no separate speech services. Gemini can cut off speech before tool calls and cancel a running `save` call.

**Limit:** one provider, in preview. Full text first delays audio. Speech can be misheard, so the user checks the CRM screen. The model can take another answer for a yes.
