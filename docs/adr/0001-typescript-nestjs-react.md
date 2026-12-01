# 1. TypeScript, NestJS, React

- TypeScript everywhere.
- Server: NestJS (Express).
- Page: React + Vite.
- Tests: Vitest for critical logic; an utterance eval for the agent.

**Why:** the page and the server share types. The team knows NestJS, and its modules keep voice, tools and the CRM apart. The page is one interactive screen, so it needs no server rendering, and Vite builds it into static files. The model's answers vary, so unit tests aren't enough for the agent.
