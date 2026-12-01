# Talkthrough

A voice agent that creates a contact in [EspoCRM](https://www.espocrm.com/)'s public demo while you watch. It explains its steps, and you can interrupt it, correct a value or ask a question.

It's a prototype for one workflow. What it aims for is in [Vision and scope](docs/vision-and-scope.md). How it works is in the [technical notes (PDF)](apps/web/public/technical-notes.pdf), with sequence diagrams also in [ADR 5](docs/adr/0005-llm-agent.md).

## Try it

Contacts are saved in a **public** demo, so use only made-up details. Headphones work best. Press **Start conversation** after the CRM login, then say:

1. "Please create a contact for Ivan Testenko."
2. "The email is ivan at example dot com."
3. "Please save the contact." The agent reads the details back and asks you to confirm them.
4. While it's speaking: "No, the first name is Peter." It changes the name and asks again.
5. "Yes." It saves the contact and opens its page.

**Session log** shows what the agent heard, decided and saw. You can download it as JSON.

## How it works

```mermaid
flowchart LR
  Page["Page (React)"] <-->|"audio, text, live view"| Server["Server (NestJS)"]
  Server <-->|"audio, tool calls"| Gemini["Gemini Live"]
  Server -->|Playwright| CRM["Chromium with EspoCRM"]
```

- **Gemini** listens, speaks and chooses tools. **Our code** works with the CRM, so the model never clicks anything itself.
- **Filling in:** after filling in a field, the code reads its value from the screen. It refuses invalid emails.
- **Saving:** code refuses to save unless the details were read back and nothing was filled in since. The model decides whether the user said yes.
- **Checking:** the contact is saved only if its page shows every filled value. If the result is unclear, the agent says so, and code refuses to save again until a new form opens.

## Stack

- TypeScript, NestJS, React, Vite, Vitest: [ADR 1](docs/adr/0001-typescript-nestjs-react.md)
- AWS EC2, Docker Compose, Caddy, Terraform, GitHub Actions, CloudWatch: [ADR 2](docs/adr/0002-deployment-aws.md)
- Playwright and Chromium, live view: [ADR 3](docs/adr/0003-playwright-espocrm.md)
- Sessions over socket.io, in memory: [ADR 4](docs/adr/0004-sessions.md)
- Gemini Live, tools and save rules: [ADR 5](docs/adr/0005-llm-agent.md)
- Session log: [ADR 6](docs/adr/0006-session-log.md)

## Run it locally

You need Node.js 24 and a [Gemini API key](https://aistudio.google.com/apikey).

```sh
npm ci
npx playwright install --with-deps chromium
echo "GEMINI_API_KEY=your-key" > .env
npm run dev
```

Open http://localhost:5173. The other settings are in [.env.example](.env.example). If Chromium's sandbox doesn't work on your computer, you can add `CHROMIUM_SANDBOX_ENABLED=false` to `.env`, but only for local runs.

## Tests

- `npm test` runs the tests. They need Chromium but not Gemini or the real CRM.
- `npm run eval -w apps/api` sends recorded speech to the real Gemini, with a fake CRM. It checks tool calls, form values, saved contacts and parts of some replies, such as the sentences before clicks. It doesn't check interruptions. It runs in CI when a pull request into `main` changes the agent, and its results can vary, so each scenario must pass 2 of 3 runs. Calling `save` without a yes, saving twice, or guessing an email, birthday or salutation fails the eval even once.

## Limitations

- One workflow, in English. Fields that link to other records and additional emails or phone numbers aren't supported.
- Before opening the first form and before every save, the agent says what it will click. It fills in fields first and talks about them afterwards. If you speak at the very end of the sentence before Save, the contact can still be saved.
- Speech can be misheard, so check the details on the CRM screen before saying yes. The model can also take another answer for a yes.
- The model makes mistakes sometimes. In one eval run, the agent didn't reply, and we don't know why. Gemini sometimes adds unrelated text to a reply.
- If a save takes longer than 5 s, its result can cut off the agent's speech.
- Sessions are kept in memory, two at a time by default, so a restart ends them. Reply times and load haven't been measured for this version.
