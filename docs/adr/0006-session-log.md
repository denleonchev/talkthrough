# 6. Session log

- pino writes the server logs to stdout, then CloudWatch ([ADR 2](0002-deployment-aws.md)). The session log is separate and isn't sent there.
- It has only chosen entries, each with a time and a kind: `heard`, `decided`, `saw`, `interrupted` or `connection`.
- It is kept in memory from the CRM login until the session ends, up to the latest 500 entries, and sent only to that session's page.
- The page shows it in a panel and creates the JSON file itself.

**Why:** the page must not show internal errors or other sessions. A prototype doesn't need files or a database for this.

**Limit:** a restart deletes the logs. A transcript can differ from what the model heard.
