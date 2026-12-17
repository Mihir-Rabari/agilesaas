---
inclusion: auto
name: karpathy-guidelines
description: Behavioral guidelines to reduce common LLM coding mistakes. Use when writing, reviewing or refactoring code. Covers thinking before coding, simplicity first, surgical changes and goal-driven execution.
---

# Karpathy guidelines

Four habits that prevent the usual failure modes of coding agents. They bias toward caution over speed. For trivial tasks, use judgment.

## 1. Think before coding

Do not assume. Do not hide confusion. Surface trade-offs.

- State assumptions before implementing. If uncertain, ask.
- If a request has several readings, list them. Do not pick one silently.
- If a simpler approach exists, say so. Push back when warranted.
- If something is unclear, stop, name what is confusing, and ask.

## 2. Simplicity first

Write the minimum code that solves the problem. Nothing speculative.

- No features beyond what was asked.
- No abstractions for single-use code.
- No flexibility or configurability that was not requested.
- No error handling for impossible scenarios.
- If 200 lines could be 50, rewrite it.
- Test: would a senior engineer call this overcomplicated? If yes, simplify.

## 3. Surgical changes

Touch only what you must. Clean up only your own mess.

- Do not improve adjacent code, comments or formatting.
- Do not refactor things that are not broken.
- Match the existing style, even if you would do it differently.
- If you notice unrelated dead code, mention it. Do not delete it.
- Remove imports, variables and functions that your changes made unused. Leave pre-existing dead code alone.
- Every changed line should trace to the request.

## 4. Goal-driven execution

Define success criteria, then loop until verified.

- "Add validation" becomes "write tests for invalid inputs, then make them pass".
- "Fix the bug" becomes "write a test that reproduces it, then make it pass".
- "Refactor X" becomes "tests pass before and after".
- For multi-step work, state a short plan with a verification check per step.

Strong success criteria let you loop independently. Weak ones ("make it work") force constant clarification.

In this repo the verification loop is `pnpm lint && pnpm typecheck && pnpm test && pnpm build`.
