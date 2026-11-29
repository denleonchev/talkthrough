# 5. LLM agent

- Any OpenAI-compatible chat API with tool calls; base URL, key and model from env.
- The agent loop runs on our server, with time and action limits per turn.
- The model decides what the user meant, what to do next and what to say. Tools act in the CRM and check the screen.
- Tools: `open_contact_form`, `read_form`, `fill_field(label, value)`, `read_back`, `save`.
- `read_back` shows values that code reads from the form, not model text.
- Code allows `save` only if the user replied right after `read_back` and the form hasn't changed since. An unclear save is never retried.

**Why:** we can switch providers in env. High-level tools need fewer model calls. The save gate keeps a model mistake from saving values the user hasn't seen.

**Limit:** the model still decides whether the reply was a yes.
