# 4. Sessions

- One socket.io connection per session, state in memory.
- Event names and types live in `packages/shared`, used by the API and the page.
- Cap from env (2 until measured); over it → "Busy".
- The page rejoins by session id; the newest tab wins.
- The slot is held for 30 s after a disconnect. A session ends after 10 min without user activity.

**Why:** socket.io gives reconnects and acks. The time limits free abandoned slots.

**Limit:** a deploy ends all sessions.
