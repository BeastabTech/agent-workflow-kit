---
name: timebox
description: Work against a clock - a timed exercise, a screen-share session, a take-home or an incident. Rank the problems by risk and effort, let the person choose the order in one question, fix in place with the smallest diff, and leave written notes for what was deferred. Use when the user or the task gives a time limit.
---

# Timebox

A clock changes the job. Time spent on something nobody asked for is time taken from a real fix. The person judging the work cares more about **which** problems were fixed first, and why, than about how many files changed.

## 1. Read, then rank (first 5 minutes)

Read the task text, then the code. Run the tests once through the project's own command (some exercises record only their wrapper command). Do not change anything yet.

Write one table, most important first:

| # | Problem | What goes wrong (who, how bad) | Fix in lines | Do now / defer |
|---|---|---|---|---|

- Risk first: a login, money or data leak beats a slow page; a crash beats a log line.
- Effort in **lines**, not hours. A 2-line fix with high risk goes to the top.
- "Defer" needs a reason: needs infrastructure (Redis, a queue, a second service), out of scope, or too big for the time left.
- Look for the usual ones in web code: secret in source, open redirect, token that never expires or works twice, token or password in logs, synchronous wait on the server thread, missing rate limit, error that leaks whether an account exists, session not renewed at login, input not checked or normalised.

## 2. One question, then go

Put **every** decision in one message: the table, the order you suggest, and for each choice your recommendation. The person answers once. After that, do not stop between fixes unless something surprises you.

Better still: ask the person to write their own top three before you show yours. The plan is theirs; you carry it out.

## 3. Fix in place

- Keep the framework, the folder layout and the API the task gave you. **No port, no rewrite, no new framework.** If you believe a rewrite is needed, say so in the notes as advice.
- The smallest diff that removes the risk. If the fix is "delete one line", delete one line; do not build a logger.
- Per fix: a test that fails first, the fix, the full test run, one commit with a plain message.
- Never leave a comment that says "known issue" or "fixed later". Fix it, or put it in the notes as deferred. A comment in code reads as done.
- Watch the clock. At half time, say what is done and what is next.

## 4. Notes (last 8 minutes)

Stop coding. Run `node .agents/tools/leftovers.js` (or `--base <first commit>`) and fix or list what it finds. Write `NOTES.md` at the root:

```markdown
## Fixed (in this order, and why first)
1. <problem>: <what could happen>. Fix: <one line>. Test: <name>.
## Deferred (and why)
- <problem>: <reason>. Next step: <one line>.
## With more time
1-3 concrete next steps toward real traffic (shared session store, email queue with retries, ...).
```

Then run the tests one last time and hand in. Going over time costs more than one more fix earns.

## When a person watches (screen share)

- Say what you will do before you prompt, in one sentence. Read every diff out loud before you accept it.
- When the agent proposes something big, say "smaller" out loud and cut it down. Judgment is what is graded.
- When asked "why", answer with the risk, then the cost: "anyone can read the source, so anyone can forge a cookie; the fix is two lines".
