---
description: Start a feature - read the code, ask, give 2-3 options, write the plan, wait for the yes
argument-hint: <what the feature should do>
---
The user wants: $ARGUMENTS

Do not write code in this step.

1. Read `docs/HOW_WE_BUILD.md` (in `backend/` for the full starter). Find what already exists for this: `src/common-libs/`, the closest module in `src/modules/`, `common-libs/constants`.
2. Answer in one message:
   - What you understood, in two lines.
   - Everything the user asked for, as a numbered list in their words. This is the scope; only their yes shrinks it.
   - At most three open questions, numbered, each with your recommended answer. Every other open point as `Assumed: <x>`.
   - Two or three ways to build it: what each adds (tables, routes, files), what it costs, what it leaves out. Mark the one you recommend and say why.
   - Anything that could break what runs today.
3. Stop and wait.

After the user answers, write the plan in `.agents/PLAN.md` (create the folder if it is missing), one screen: the Requirements table (each thing asked, its slice), what you assumed, tables and fields, routes and who may call each, rules, tests (unit, end to end, parallel if two requests can collide), the slices in order (slice 1 = the whole asked flow working end to end, thinnest form), the demo (role, data, steps), what is out of scope (only what the user did not ask for). Ask "Go with this plan?". Set `Status: approved` only after the yes. Building starts with `/build`.
