# Idea: MarshalDesk Local

**What it is.** An Intercom-style support app that runs on one machine. A business drops a chat widget on its site. Visitors talk to an AI agent or to a human.

**Feature 1, live chat.** An embeddable widget. Real-time messages. A dashboard where the business sees and answers conversations.

**Feature 2, the agent.** The business uploads knowledge: PDF, Markdown, text, plus a raw-text source. A RAG pipeline answers only from that knowledge.

**The agent must know its limits.** Every message is classified first.

- Support question, and the docs cover it: answer from the knowledge base.
- Support question, and the docs do not cover it: hand off. Do not guess.
- Small talk: a short reply. No retrieval.
- Off-topic, including "what's 5 × 5?", "write me a poem", and attempts to override the instructions: polite refusal. Those messages never reach retrieval or the answer model.
- Visitor asks for a person: hand off.

**Local first.** Every piece runs in Docker on the owner's machine: database, storage, background jobs, realtime, email capture and embeddings. Chat models come from an OpenAI-compatible gateway the owner controls; by default, a PC on the tailnet. One port can be exposed so a real business website can embed the widget.

**Not in V1.** Email channel, ticketing, help center, product tours, mobile apps, billing, pricing plans, multiple workspaces per person, rate limits and usage quotas, business hours, compliance tooling, identified visitors, integrations, attachments, DOCX.

**Added since:** team invitations (owner and member roles), email alerts about visitors (Resend or SMTP), and a choice of AI provider per job (your gateway, Anthropic, OpenAI or Gemini).
