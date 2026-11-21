# 0001. Record architecture decisions

**Status:** Accepted (2026-11-21) · Supersedes: — · Superseded by: —

## Context

Label Check is built in chunks by agents that each start fresh. A decision that lives only in a chat,
a ledger line or one person's notes is invisible to the next agent, which then re-decides it,
often differently.

## Decision

Every decision between real alternatives gets a numbered record in `docs/adr/`: context, decision,
consequences, and the signal that would reopen it. Records are never renumbered or deleted; a
reversed decision gets a new record that supersedes the old one, and only the old one's Status line
changes.

## Consequences

The why behind the stack, the identity model, the tier and the App Check setup is findable from the
repo alone. Writing a record costs a few minutes per real choice; trivial choices get none.

## Revisit when

Records stop being read, or start restating what AGENTS.md and ARCHITECTURE.md already say.
