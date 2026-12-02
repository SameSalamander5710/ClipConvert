# AGENTS.md

## Code and Commit Standards

- Avoid emdash, unicode arrow or any unicode characters; use ASCII equivalents instead: -, ->, x, ...
- Code comments:
    - Keep code comments concise (usually 1-2 lines)
    - Avoid redundant or excessive inline commentary
    - Avoid hard-wrapping it to a fixed column width - that hurts readability
    - Use ASD-STE100 Simplified Technical English, simple wordings (write like cavemen if needed)
- Prefer reusing existing infrastructure over introducing new components. No framework, no build step, no runtime dependencies.
- Before writing any code, read all relevant files and understand the existing patterns - your changes must blend in with the surrounding codebase.
- Keep tool logic in `assets/tools/*.js` as pure functions (no DOM). UI code stays in `assets/app.js`.
- Add a test in `tests/` for each new tool or option. Run `uv run clipconvert test`.

## Git Commit Rules

- Never push commits without explicit approval
