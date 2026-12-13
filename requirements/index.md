# demo-script

Verified on Ubuntu WSL x64 with Bun 1.3.1. Both source and compiled binary passed the original seven tests before AC8 and AC9. The additional help and install test passed on both builds (33 assertions). A WSL filesystem error interrupted the full rerun. Claude authored the bookshop demo through WSL interop. See [acceptance checks](../features/demo.feature). The agent supplies a reachable demo target and safe sample data. Initial distribution targets Linux x64 including WSL.

## Record a demonstration · Must have

As an agent, I want to describe a sequence once so that anyone can record the demonstration without writing browser automation.

1. A TypeScript script run by `bunx github:flying-dice/demoscript my-demo.ts` drives the web target in order and produces a playable WebM showing the result.
2. Viewers can follow pointer travel, identify clicks, see text appear progressively and read the key pressed.
3. For an API, the recorder automatically opens a local Scalar reference using the supplied OpenAPI document and lets the script demonstrate a real request and response.
4. Invalid input produces a useful diagnostic and nonzero exit.
5. A single executable Bun shebang script and its compiled binary accept the same demo. The binary runs without installing runtimes, browser, encoder or packages.
6. Using the supplied skill, Claude in WSL can author and record a demo including an OpenAPI document with a meaningful title, operation summary and representative example.

## CLI design and decisions

The public input describes the target, ordered actions and recording destination. For example, open a search page, move to its field, click, type “oranges” and press Enter. Success leaves a WebM showing matching results. A missing target must identify the input problem.

The steps DSL keeps browser actions portable across engines. Playwright handles the browser privately. Local Scalar gives APIs a visual surface without a separately managed documentation site. WebM keeps playback independent of the recorder.


7. A custom line-oriented DSL in the TypeScript default export drives all browser steps. The public script uses semantic targets, CSS and API commands without a browser library. Parse before launch and identify invalid lines. Playwright is the first adapter. A later WebView adapter must be able to implement the same commands.

## Discover and install

8. Offline help explains recording, DSL syntax, Scalar and skill installation from both source and standalone builds.
9. Install the bundled skill for Claude Code, Codex, Gemini CLI or Copilot at user or project scope, or into an explicit skills directory. Preview paths without writing. Reinstalling identical content succeeds. Preserve modified files unless explicitly forced. Never follow an existing destination file symlink.
