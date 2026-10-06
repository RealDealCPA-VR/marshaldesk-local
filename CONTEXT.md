# Context: the words

Use these words in code, UI copy, docs and prompts. Do not invent synonyms.

| Say | Do not say |
|---|---|
| Workspace | Organization, tenant, account, company |
| Member / owner | User, admin, staff, teammate |
| Visitor | Customer, lead, contact |
| Widget | Chatbox, messenger, plugin |
| Conversation | Ticket, chat, thread, session |
| Agent | Bot, assistant, chatbot |
| Handoff | Escalation |
| Waiting | Pending, queued |
| Source | Document, file, article |
| Knowledge base | Training data, help center |
| Greeting | Welcome message |
| Suggested question | Chip, quick reply |
| Attachment | A knowledge-base file (attachments are not in V1) |

"User" appears only where Better Auth requires it (the `user` table). In product language that person is a **member** with a role: **owner** (can manage the team) or **member**. People join through an **invitation**. An **email alert** is the email a member gets about visitor activity.

## Conversation state

One field, four values:

| State | Meaning | Who answers |
|---|---|---|
| `ai` | The agent handles it | Agent |
| `waiting` | Handed off; nobody has replied yet | Nobody, until the owner replies. No timeout back to the agent. |
| `human` | The owner replied | Owner |
| `closed` | Closed by the owner or after 24 idle hours | Nobody. The visitor's next message starts a new conversation. |

Transitions: agent cannot answer, or visitor asks for a person → `waiting`. Owner replies → `human`. Owner hands back → `ai`. Owner closes, or 24 idle hours → `closed`. No ready sources, or agent switched off → a new conversation starts `waiting`.

## Handoff reasons

`visitor_requested`, `no_relevant_knowledge` (best chunk below 0.5), `cannot_answer` (the model called the tool), `agent_off`, `agent_error`.

## Agent turn

One row per visitor message the agent looked at: classification (`support`, `small_talk`, `off_topic`, `human_request`), language, outcome (`answered`, `handoff`, `refused`, `small_talk`, `abandoned`, `error`), sources with similarity, models, timings. The inbox shows it as "How the agent handled this".

## Source status

`uploaded` → `processing` → `ready` or `failed`. A source that was ready once stays answering from its last good version if a re-ingest fails.
