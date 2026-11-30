# 4. Sessions

- At most one socket.io connection per session, state in memory.
- Event names and types live in `packages/shared`, used by the API and the page.
- Cap from env (2 until measured).
- The page rejoins by session id; the newest tab wins.
- A session outlives its connection. If no slot is free, a new user replaces the session disconnected longest (over 30 s), else idle longest (over 2 min), else gets "Busy".
- If the user leaves, the session waits for them, and actions that were already requested still run. Save takes at most 15 s, less than the 30 s before a session can be replaced.
- After 10 min without recognized speech, a tool call or the user returning, any session ends.

**Why:** socket.io gives reconnects and acks. Abandoned sessions don't block new users.

**Limit:** a deploy ends all sessions.
