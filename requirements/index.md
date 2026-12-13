# demo-script

Verified on Ubuntu WSL x64 with Bun 1.3.1. Source and compiled binary each passed all 10 tests and 72 assertions, including both script formats, Scalar requests and PNG captures. See [acceptance checks](../features/demo.feature).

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

## Author a demo in TypeScript

10. Prefer an async run({page, capture, scalar}) callback. Chain semantic and CSS locators, read DOM state, branch, wait and interact with visible input cues. Both web and API scripts use the same browser-independent surface. Criterion 7 remains supported for legacy scripts. Reject ambiguous scripts before launch.
11. Capture viewport, full-page and element PNGs at chosen moments, optionally without recording a video. Return PNG bytes, resolve relative paths beside the output, preserve existing files and allow clean frames without input overlays.
12. Provide examples, bundled help, skill guidance and public types for the API. Demonstrate a live Scalar response and preserve legacy recording.
