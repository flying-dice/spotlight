# Spotlight

Verified on Windows x64 and Linux x64 under WSL with Bun 1.4.5. Source and compiled binaries each passed 22 tests with 151 assertions. Bash, PowerShell 5.1 and 7, CMD and self-update passed local release checks. The native CI matrix also targets Intel and Apple Silicon Macs. See [acceptance checks](../features/demo.feature).

## Record a demonstration · Must have

As an agent, I want to describe a sequence once so that anyone can record the demonstration without writing browser automation.

1. A TypeScript script run by `bunx github:flying-dice/spotlight my-demo.ts` drives the web target in order and produces a playable WebM showing the result.
2. Viewers can follow pointer travel, identify clicks, see text appear progressively and read the key pressed.
3. For an API, the recorder automatically opens a local Spotlight API view using the supplied OpenAPI document and lets the script demonstrate a real request and response.
4. Invalid input produces a useful diagnostic and nonzero exit.
5. A single executable Bun shebang script and its compiled binary accept the same demo. The binary runs without installing runtimes, browser, encoder or packages.
6. Using the supplied skill, Claude in WSL can author and record a demo including an OpenAPI document with a meaningful title, operation summary and representative example.

## CLI design and decisions

The public input describes the target, ordered actions and recording destination. For example, open a search page, move to its field, click, type “oranges” and press Enter. Success leaves a WebM showing matching results. A missing target must identify the input problem.

The steps DSL keeps browser actions portable across engines. Playwright handles the browser privately. The recorder renders a single operation and its result in the recording viewport. WebM keeps playback independent of the recorder.


7. A custom line-oriented DSL in the TypeScript default export drives all browser steps. The public script uses semantic targets, CSS and API commands without a browser library. Parse before launch and identify invalid lines. Playwright is the first adapter. A later WebView adapter must be able to implement the same commands.

## Discover and install

8. Offline help explains recording, DSL syntax, API recording and skill installation from both source and standalone builds.
9. Install the bundled skill for Claude Code, Codex, Gemini CLI or Copilot at user or project scope, or into an explicit skills directory. Preview paths without writing. Reinstalling identical content succeeds. Preserve modified files unless explicitly forced. Never follow an existing destination file symlink.

## Author a demo in TypeScript

10. Prefer an async run({page, capture, api}) callback. Chain semantic and CSS locators, read DOM state, branch, wait and interact with visible input cues. Both web and API scripts use the same browser-independent surface. Criterion 7 remains supported for legacy scripts. Reject ambiguous scripts before launch.
11. Capture viewport, full-page and element PNGs at chosen moments, optionally without recording a video. Return PNG bytes, resolve relative paths beside the output, preserve existing files and allow clean frames without input overlays.
12. Provide examples, bundled help, skill guidance and public types for the API. Demonstrate a live API response and preserve legacy recording.
13. Author can smoothly zoom to a locator or viewport rectangle, dim surrounding content to focus attention, interact while zoomed and restore framing. Preserve captions and pointer alignment. Verify frames and element clicks.
14. Linux x64, Windows x64 and macOS (Intel and Apple Silicon) use native browser and encoder assets automatically. A build of the standalone binary on a supported host bundles assets for that host. Run native suites where possible and add CI per platform.
15. A terminal demo runs a real PTY with an argv command in a local xterm.js screen. Demonstrate typing, special keys, waiting for text, capture PNG/video, focus terminal rows, and clean up on error. Use the same page, capture, driver and recording machinery. Reject unsupported input. Use Bun.Terminal.

## Release and session controls

16. 1440x1080 default web, terminal and API including screenshots and video. Capture real examples for README.
17. Opt-in --interactive on web starts a local login before recording; resume with session, don't publish login frames or store credentials. Test on CI.
18. Install verified native assets from GitHub Releases for linux-x64, windows-x64, darwin-x64, darwin-arm64 using install.sh, install.ps1, install.cmd. Asset spotlight-OS-ARCH[.exe] and matching .sha256 with hex digest. User bin ~/.local/bin. CLI --version matches package.json; self-update via verified assets, reject downgrade.
19. CI exercises native binaries, installer tests including both CMD and PS1 and self-update. A stable version tag stages draft release; publish only after success. No bypass on failure.

20. Publish the CLI, package, skill and native installers as Spotlight. Use spotlight for the executable, repository path and skill directory. Existing TypeScript demos run unchanged. Preserve published releases.

21. Use the supplied banner in the README and as the GitHub social preview. Use the light and dark logos for the corresponding reader themes, the light logo for application icons and the dark logo for the GitLab avatar.
22. Use amber and cyan for the CLI, private sign-in viewer, terminal and recording cues. Preserve machine-readable CLI output, the private viewer boundary and clean screenshots. Ship the viewer artwork with both source and standalone builds.

## Present a request and its result · Must have

As a presenter, I want viewers to follow one request and the exact value it returns, so that I can explain an API in a recording without navigating reference documentation.

23. OpenAPI 3, a short list of HTTP requests, and GraphQL over HTTP use the same built-in [API view](api-view.md). The API view needs no third-party documentation renderer, remote fonts or hosted UI. Existing callback aliases and line-based steps keep working.
24. Select an operation unambiguously by ID, path or method and path. Edit its inputs, including path, query, JSON body or GraphQL variables. Sending waits for a real response and shows its HTTP status and body, including errors. Changing operation clears stale results.
25. Highlight one JSON row by JSON Pointer, even inside an array or when values repeat. Keep siblings in context, support zoom and screenshot, and clear the emphasis on demand.
26. Keep requests within the configured HTTP(S) origin and base path. Do not follow redirects. Render untrusted payloads as text. Fail the demo on transport errors, invalid selection or missing required inputs.

## Get started and contribute · Must have

As a first-time user, I want a self-contained recording I can run before connecting my own service.

27. The README introduces Spotlight by its current name and links to the five recorded examples. Its quickstart runs without a separate site or repository checkout and produces the named WebM and PNG files.

As a contributor, I want to find the license, reproduce checks and know where to submit a change.

28. The README links to the MIT license and contributing guide. The package declares the same license. The guide documents both source and native checks, including platform-specific installer tests.

## Record a phone layout · Must have

As a presenter, I want to record a web walkthrough at phone size so that viewers see the mobile layout and where I tap.

29. Select width and height in CSS pixels, mobile touch emulation and device scale factor beside url. Reject invalid sizes before launch. Keep the 1440 × 1080 desktop default.
30. Use the same emulation for interactive sign-in and recording. The page sees the chosen size, scale and touch input.
31. Record the full portrait frame without letterboxing, clipping or stretching. The WebM matches the CSS size and PNGs carry the scale factor. Verify decoded frame corners.
32. Show taps without a desktop cursor. Keep captions readable on narrow screens and allow top placement. Support screenshot-only mode and ship a runnable phone example.

## Record embedded apps · Must have

As a presenter, I want to record an embedded app so that viewers see the launcher and the controls I use inside it.

33. Locate an iframe from a page, locator or frame. Query its controls by role and test ID. Keep the host page, launcher and captions visible.
34. Show pointer movement and click or tap rings at the controls in the recorded viewport, including after the frame scrolls. Verify both clicks in decoded video.
