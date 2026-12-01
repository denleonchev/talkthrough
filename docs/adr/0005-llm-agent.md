# 5. Voice agent on Gemini Live

- Gemini Live API for speech in and out and tool calls; key and model from env. Our server relays the audio and runs the tools.
- The server holds each reply until Gemini has generated all of it. Then the page shows its text and plays its audio. Interruptions stop the audio and drop a reply that isn't shown yet. The agent doesn't speak before tool calls. For the first contact, it announces each step of opening the form. It announces every Save.
- Blocking tools run one at a time: `open_contact_form`, `read_form`, `fill_fields`, `read_back`, `save`. After an interruption, the current action finishes, and calls that Gemini cancelled don't start.
- A tool can announce an action: the agent says a sentence, and the action starts when its audio should have ended. The server calculates this from the audio it sent. If the user speaks or the sentence takes too long, the tool still finishes, without more sentences. Only `save` stops: if the user speaks or the connection closes before its sentence ends, it doesn't click Save and needs a new `read_back`. After an announcement, the result follows as a message once the agent is free.
- No tool runs before the user's first words. The server refuses such a call and drops what the agent says after it.
- `read_back` returns the form's values; the agent says them and asks for a yes. Code allows `save` only after a successful `read_back` with no `open_contact_form` or `fill_fields` call since. The model decides whether the user said yes; the eval checks that it waits.
- `save` waits up to 5 s for the result, including 1 s with a frame around the button. If it takes longer, the result follows in a separate message. No tool runs during a save. After an unclear save, `save` is refused until a new form opens.
- If the connection closes, the server resumes the conversation with Gemini's session resumption handle. If Gemini refuses the handle, a new conversation starts. The page shows connection problems.

Opening the first form:

```mermaid
sequenceDiagram
  actor User
  participant Page
  participant Server
  participant Gemini
  participant CRM as EspoCRM (Playwright)
  User->>Page: "Create a contact"
  Page->>Server: audio
  Server->>Gemini: audio
  Gemini->>Server: open_contact_form
  Server->>CRM: is the form already open?
  CRM-->>Server: no
  loop Contacts, then Create Contact
    Server->>Gemini: ask for one sentence
    Gemini-->>Server: audio and transcript
    Server-->>Page: whole text, then audio
    Note over Server: waits until the audio should have ended
    Server->>CRM: show a frame, click, wait for the page
  end
  Note over User,CRM: If the user speaks, the clicks still run, without more sentences
  Server->>CRM: read the form
  CRM-->>Server: fields, values, which are required
  Server->>Gemini: labels, which are required, what to say next
  Gemini-->>Server: describes the fields or fills in given details
```

Saving, with or without a correction:

```mermaid
sequenceDiagram
  actor User
  participant Server
  participant Gemini
  participant CRM as EspoCRM (Playwright)
  Note over User,Gemini: All audio goes through the server
  User->>Gemini: "Please save the contact"
  Gemini->>Server: read_back
  Server->>CRM: read the form
  CRM-->>Server: values
  Server-->>Gemini: values
  Gemini-->>User: values, "Is everything right?"
  User->>Gemini: "Yes"
  Gemini->>Server: save
  Server-->>Gemini: say_first
  Gemini-->>User: "I am going to click Save"
  alt The user stays silent
    Server->>CRM: show a frame, click Save
    CRM-->>Server: the contact's page shows every value
    Server-->>Gemini: saved
    Gemini-->>User: "The contact is saved"
  else The user says "The name is Jerry"
    Note over Server,CRM: Save is not clicked, the read-back no longer counts
    Gemini->>Server: fill_fields, then read_back
    Server->>CRM: fill in the name, read the form
    Server-->>Gemini: new values
    Gemini-->>User: new values, asks for a new "yes"
    Server-->>Gemini: nothing was saved
  end
```

**Why:** built-in interruptions, no separate speech services. Gemini can cut off speech before tool calls. A save can't be undone, so the user can still stop it during its sentence.

**Limit:** one provider, in preview; English only. Holding replies delays their audio, so an interruption near the end of a reply may not stop it, or the save after it. Speech can be misheard, so the user checks the CRM screen. The model can take another answer for a yes. A late save result can cut off the agent. If the connection closes after an announcement, Gemini doesn't get the result. Gemini can repeat a tool call after a lost connection; the save rules guard against a second save.
