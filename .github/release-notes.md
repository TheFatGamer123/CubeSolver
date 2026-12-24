Polished the workspace and cleaned up the codebase:

- Slim dark scrollbars across the app, without layout shift.
- Trainer 3D preview and replay are now interactive: drag to orbit, scroll to zoom, and reset the view from the button or by double-clicking (`R` still reveals the route).
- Replay layout keeps the post-solve route tokens visible without scrolling, and completed replay tokens return to their normal brightness.
- OLL/PLL highlighting now follows only the active move, the cross centre highlight can flip, and highlight transitions are smoother.
- README, in-app Help, Settings copy and code comments now match actual behaviour. Dead styles, a legacy hidden checkbox, a stale shim and scratch test scripts were removed.
- Release notes are now hand-written for each release in `.github/release-notes.md`.
