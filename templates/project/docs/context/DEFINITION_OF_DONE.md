# Definition of Done (with evidence)

A task is done only when the agent can fill in this report truthfully. "Should work" is not evidence.

```markdown
## Done report: <task>
- Change: <one or two lines; files or areas touched>
- Verified:
  - `<command>` → <result line, e.g. "42 passed, 0 failed">
  - `<command>` → <result line>
  - Old flow smoke: <what you exercised> → <result>
- Asked vs delivered: <each Requirements row from `.agents/PLAN.md`: delivered (evidence) | deferred (the user's yes, quoted)>
- Demo: <the asked flow in the running app, per role, with demo data: steps → what was seen (screenshot path or request/response)>  (write "no user-facing part" only for pure internals)
- Not run, and why: <command or check> — <reason>  (write "none" if everything ran)
- Docs updated: <files>  (or "none needed: <why>")
- Open items: <@todo / @question left, follow-ups>  (or "none")
- Approvals used: <who approved what, in which session>  (or "none needed")
```

Rules:
- Paste the real result line from the command output. Never summarise a failure as a pass.
- If a required check could not run (missing service, no credentials), the task is "done except X", not "done".
- Green tests are not a demo. A feature a person uses is "done except demo" until the asked flow was run in the app and seen working.
- A Requirements row that was not delivered and has no quoted yes to defer it makes the task "not done", whatever the tests say.
- Reviewer and state owner accept the task only with this report.
