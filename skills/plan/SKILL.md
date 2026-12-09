---
name: plan
description: Plan a feature or change before writing code - restate the goal, read the relevant code and docs, list questions with recommendations, then give a short step plan with files, risks, tests and rollout, and wait for the owner's OK. Use for any non-trivial feature, refactor, migration or cross-service change, or when the user asks for a plan or design.
---

# Plan before code

## 1. Understand
- Restate the goal in two lines and what "done" looks like.
- Read `AGENTS.md`, the feature file, and the code you will touch yourself; an `explorer` agent only when it would take dozens of file reads (see the `delegate` skill).
- Search before you build: an existing helper, library or pattern in the repo beats new code.

## 2. Ask
First list every thing the user asked for, in their words: that list is the scope, and only the user's typed yes shrinks it.
If the request leaves something that matters open, run the `discover` skill first: few questions, two or three approaches, the user picks. For a small gap, one numbered message with at most three blocking questions, each with your recommended answer and why; every other open point is written as `Assumed: <x> — <why>`. Wait.

## 3. Plan (keep it to one screen)

In a kit project fill `.agents/PLAN.md` (its sections and `Status:` line win); this block is the chat form for projects without `.agents/`.

```markdown
## Plan: <name>
Status: draft · Approved by: <the user's words, after their yes>
Goal: <one line>
Requirements (the user's words): <# · what they asked · slice · planned | delivered | deferred (their yes, quoted) | ask at <slice>>
Assumed: <one line each: what you decided instead of asking, and why>
Approach: <2–4 lines; why this over the obvious alternative>
Steps (step 1 = the whole asked flow working end to end, thinnest form; hardening after):
1. <step> — files: <paths> — test: <what proves it>
2. ...
Contracts touched: <APIs, events, schema; additive only>
Flag: <NAME> (default off) · Rollout: <order of deploys> · Rollback: <how>
Risks: <data, security, performance, other teams>
Parallel: <steps that can run in separate agents/worktrees; steps that must be sequential>
Agents: <count, at most `budget.js machine` at once; waves>
User stops: <where the user must decide or approve>
Demo: <role, demo data and steps that show the asked flow working>
Out of scope: <only what the user did not ask for, or rows they deferred with a typed yes>
```

Size check: when the goal is to fix bugs, a step that touches more than about 10 files, or moves the code to a new framework or layout, is a rewrite. Name it as one, give the in-place fix beside it, and let the owner choose. Under a time limit, use the `timebox` skill.

## 4. Wait for OK
Do not write code until the owner agrees. In a kit project save the plan in `.agents/PLAN.md` and set `Status: approved` only after their typed yes; worker agents ask the human until then. If the work splits into independent steps, offer to run them as separate agents (see the `manager` skill).
