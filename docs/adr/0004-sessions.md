# 4. Sessions

- One socket.io connection per session via `@nestjs/platform-socket.io`.
- Sessions live in memory. The cap comes from env, 2 until measured on the server. The slot is taken before the browser context starts. Over the cap → "Busy".
- Session id: random UUID v4, kept in `sessionStorage`. The page sends it to rejoin its session; the newest connection wins, and the old tab shows a message and does not reconnect.
- After a disconnect, the slot is held for 30 s. After 10 min without user activity, the session ends and the page offers to start again.
- When a session ends, its context closes before the slot is freed.
- Chromium crash → all sessions end with an error; the next session starts a new browser.
- Socket and frames live outside React.

**Why:** socket.io gives reconnects and acks. The hold survives a short network drop or reload without blocking others for long. The idle limit frees tabs left open. Two tabs that both reconnect would keep taking the session from each other. Outside React, StrictMode can't open a second socket.

**Limit:** a deploy or server restart ends all sessions.
