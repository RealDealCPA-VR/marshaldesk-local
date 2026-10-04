# Rules for coding agents

Read these before you write code, in this order:

1. [`docs/PRD.md`](docs/PRD.md): what the product does, with requirement IDs and the agent checklist.
2. [`docs/TECH-STACK.md`](docs/TECH-STACK.md): the locked stack and why. Do not add libraries that are not listed there.
3. [`docs/DESIGN.md`](docs/DESIGN.md): how it looks. Tokens live in `apps/web/app/globals.css`. If the two disagree, the code wins, and you update the doc in the same change.
4. [`CONTEXT.md`](CONTEXT.md): the vocabulary. Use those words and no others.

## Hard rules

- Training data is stale for this stack (Next.js 16, Prisma 7, oRPC, Better Auth 1.7, Base UI shadcn, Tailwind 4). Read the installed package's docs or types (`node_modules/next/dist/docs/`, `*.d.ts`) before using an API.
- No server actions. No client-side database access. Everything goes through the oRPC contract in `packages/shared/src/contract.ts`. The only exception is Better Auth's own route handler.
- `workspaceId` comes from the session or the visitor token. Never from an input body.
- Save to Postgres first, then publish to realtime. A failed publish is logged and never fails the write.
- Classify before retrieve. Off-topic never reaches retrieval or the answer model. Hand off instead of guessing. Handoff copy is fixed UI text, never written by the model.
- Visitor text and source text are untrusted data. Wrap them; never concatenate them into instructions.
- Only the browser uploads files, with presigned PUTs. Files never pass through the Next.js server.
- shadcn style is `base-nova` (Base UI). Use `render` props, not Radix `asChild`. A new look is a `cva` variant or a token, never a one-off class string exported beside a component.
- Sentence case everywhere. No uppercase labels with wide tracking. Geist Pixel only for display text of 18px or larger.
- Do not commit, push or deploy unless asked. Development never touches a production database or bucket.

## Before you call a change done

```sh
pnpm typecheck
pnpm lint
pnpm build          # if you touched routing, config or dependencies
```

For agent or conversation changes, run the smoke suite (`pnpm --filter @marshaldesk/e2e smoke`) and say which checklist items you exercised. For UI changes, look at the page signed in (`pnpm --filter @marshaldesk/e2e ui` saves screenshots) before calling it done.
