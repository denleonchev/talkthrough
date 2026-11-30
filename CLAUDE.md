# Talkthrough

Requirements: docs/vision-and-scope.md. Architecture decisions + rationale: docs/adr/.
Rules below take precedence.

## Priorities

UX and edge cases > visual polish > code quality. Ship working slices end-to-end.
Don't build features not in docs/vision-and-scope.md, even if they seem obviously useful.

## Docs

docs/adr/ is the single source of truth for architecture rationale.
CLAUDE.md's Stack list and README.md's Stack section only summarize
it with a link back — don't restate rationale there. When an architectural
decision changes, update docs/adr/ first, then check whether the Stack
list (here) or README summary needs a one-line edit to match.

## Stack

Rationale in docs/adr/.

- TypeScript; server NestJS; page React + Vite; tests Vitest for critical logic, agent utterance eval — [ADR 1](docs/adr/0001-typescript-nestjs-react.md)
- Deploy: AWS EC2, Docker Compose, Caddy, Terraform, GitHub Actions; logs pino → stdout → CloudWatch — [ADR 2](docs/adr/0002-deployment-aws.md)
- Playwright + Chromium driving an external EspoCRM; live view via CDP screencast — [ADR 3](docs/adr/0003-playwright-espocrm.md)
- Sessions: socket.io, in memory, capped — [ADR 4](docs/adr/0004-sessions.md)
- Voice agent: Gemini Live API through our server, form tools, save gate in code — [ADR 5](docs/adr/0005-llm-agent.md)
- Session log: in memory, shown on the page, JSON download — [ADR 6](docs/adr/0006-session-log.md)

## Conventions

- Never commit, push, or open a PR unless explicitly told to. Leave finished work
  in the working tree and say it's ready. Branches may be created freely.
- Code comments: none by default. Add one only when the code would be misread
  or broken without it; never to say what the code does.
- Commits: feat|fix|refactor|chore|docs(scope): imperative. PRs are
  squash-merged: the PR title and body become the commit on main.
- Branches: type/short-description
- Issues: one per slice of the roadmap, titled `Slice N: short description`. Keep every section tight — these are size caps, not
  targets to fill. Body sections, in this order:
  - `## Slice` — one or two sentences: what works end-to-end once it's done.
  - `## Scope` — `In:` what the slice covers; `Out:` what it deliberately
    leaves. One line each, items comma-separated, not a sentence per item.
  - `## Acceptance` — checklist, including error/edge-case states; ticked off
    as the slice lands. One line per item.
  - `## Notes` — decisions worth recording, deferred work. Two sentences max.
- Keep PRs small: one clear change, about 300 lines without lock and generated
  files. Each PR must be verifiable on its own; when the parts it needs don't
  exist yet, use a temporary stub and remove it once they do.
- PRs: title in commit format, body always linking an issue with `Part of #N` —
  the slice it implements, or the slice it was done under for infra and process
  work. Never `Closes`: issues are closed by hand. Keep every section tight —
  these are size caps, not targets to fill. Sections, in this order:
  - `## What` — one or two sentences: what now works or changed, ending with the
    issue link.
  - `## Why` — only when the decision isn't obvious: why this way, not another.
    Three sentences max, one decision per sentence — if it needs more, it
    belongs in a new ADR in docs/adr/, linked from here instead.
  - `## How to test` — manual steps, or "covered by tests". Four sentences max.
  - `## Notes` — what was deliberately left out, what's deferred. Two sentences
    max.
