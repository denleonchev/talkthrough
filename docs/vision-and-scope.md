# Talkthrough - Vision and Scope

Nov 28, 2026 · @Denys

## Vision

A voice agent that does a task in EspoCRM for the user and explains each step out loud, so a new user learns the workflow by watching it. The user speaks, and the agent answers by voice. The user can stop it, correct it or ask a question at any moment.

## The workflow

The agent creates a new contact in EspoCRM, from start to finish.

1. The user asks for a new contact in their own words. From here on, the agent explains each step while it does it.
2. The agent opens Contacts and clicks Create.
3. The agent asks for the details. The user can fill any field on the form. The agent makes sure the required fields are filled. After each phrase, it fills the fields from it and says what it filled.
4. Before Save, the agent reads the details back and asks for a yes.
5. The agent clicks Save. EspoCRM opens the new contact's page, and the agent checks it.
6. The agent says what it did and where the new contact is.

## In scope

- One web page, opened by a link. No install.
- A start screen: what the agent does, an example phrase and a button that starts the conversation.
- A live view of the CRM screen on the page.
- The agent's state: listening, thinking, speaking or working on the CRM.
- Voice in and voice out, in the language the user picks on the page. The list shows only languages we have tested. English is the default.
- Subtitles: the page shows what the user said and what the agent said.
- Interruptions: the user can stop the agent, change a value or ask a question. When a request is unclear, the agent asks before it acts.
- Details in any order: the user can give a value before the agent asks for it.
- Requests outside the workflow: the agent says it cannot do this and goes back to the task.
- After each action, the agent checks the screen before it says the step is done.
- Fast replies: after the user stops speaking, the agent starts to speak within about 2.5 seconds, or about 5 seconds if it fills in the form first.
- A log for each session: what the agent heard, what it decided, what it saw on the screen.
- The page has a collapsible session log panel, closed by default. The log can be downloaded as JSON.
- A busy message: when all sessions are taken, a new user sees "Busy, please try again later".

## Out of scope

- Other workflows, such as deals or pipeline stages.
- Fields that link to other records, such as Account.
- Authentication and authorization.
- A database. The CRM stores the data. Session state lives in memory.
- Mouse or keyboard control by the user on the live view. Only the agent clicks.
- Scaling. This is a prototype on one AWS EC2 server, and the design does not scale out. It supports two or three users at the same time. A load test on the server will give the real number.
