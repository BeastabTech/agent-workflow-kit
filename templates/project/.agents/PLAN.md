# Plan

<!-- Written by the manager (discover skill) after talking with the user. Spawn hooks read the Status line:
     worker agents ask the human until it says "approved". Set it to approved ONLY after the user typed yes
     to this plan in chat; quote their words on the "Approved by" line. When the work is finished set Status: done;
     a new goal replaces this file, starting again at Status: draft. In worktree mode the hook reads this file in
     the current checkout first, then in the main checkout. -->

Status: draft
Approved by:

## Goal

## Requirements (the user's words)

<!-- One row per thing the user asked for, quoted from their messages, never reworded into something smaller.
     Status: planned | delivered (evidence) | deferred (the user's typed yes, quoted) | ask at <slice or step>.
     A row leaves scope only with the user's typed yes. "We'll discuss it later" is "ask at <point>": ask there.
     Closeout and the manager do not say "done" while a row is planned, or deferred without a quoted yes. -->

| # | The user asked for | Slice | Status |
|---|---|---|---|

## Assumed

<!-- Open points you decided instead of asking, one line each: `Assumed: <x> — <why>`. Shown to the user with the plan. -->

## Approach

<!-- Slice 1 runs the user's whole asked flow end to end, in its thinnest form, so it can be demoed.
     Hardening, edge cases and extras come in later slices. -->

## Tasks

| # | Task | Files | Depends on | Agent / model | Waits for user? |
|---|---|---|---|---|---|

## Agents and machine

<!-- budget.js machine and budget.js plan output: how many at once, waves. -->

## Out of scope

<!-- Only what the user did not ask for, or rows they deferred with a typed yes. -->

## Demo

<!-- How the asked flow will be shown working: who signs in as which role, the demo data, the steps. -->

