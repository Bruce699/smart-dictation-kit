---
name: smart-dictation-kit
description: Set up Smart Dictation Kit around the current local web project for dictation, screenshots, and laser annotations.
---

1. Reuse the project’s running local HTTP(S) URL or start its documented dev command. Reuse a kit checkout or clone [Smart Dictation Kit](https://github.com/Bruce699/smart-dictation-kit.git) outside the project. The kit needs Node.js 22+ and runs without installing packages.
2. Run `node kit.cjs --url <project-url>` from the kit checkout. In Codex Desktop, add `--codex` to require a link to the current chat. Check that the launcher reports connected delivery. Keep both servers running. Open the printed kit URL visibly in this chat’s own browser pane. If there is no pane, open it in the available browser and return the URL.
3. When the right pane renders, check both tools in one clean draft. Draw and release a short laser stroke, immediately switch to **Drag and select**, then draw a rectangle. Switching tools commits the laser stroke. Wait once for both attachments, clear the test draft, and leave the kit open.

## When needed

- **Canvas fails to load or capture.** Compare the direct project URL with the kit preview. Check the failed asset or preview reload before retrying the affected tool. `node kit.cjs doctor --url <project-url>` checks the server. Live project updates refresh the canvas while the draft stays in the sidebar. For cross-origin embeds or WebGL that DOM capture misses, paste an OS screenshot.
- **External screenshots on macOS.** The launcher reports the detected destination. Folder captures import automatically. Clipboard captures attach with Command–V in the composer. If the report is unclear and the user wants external screenshots, ask which destination they use and pass `--screenshot-mode clipboard` or `--screenshot-folder <path>`. Keep the system setting as it is.
- **Dictation on macOS.** Native dictation needs Xcode Command Line Tools and microphone and speech permissions.
- **Local-only delivery.** If chat linking is unavailable, tell the user and launch with `--local`. **Save local draft** saves a bundle. When the user asks you to act on it, run `node kit.cjs latest --url <project-url>` and read the printed `prompt.json` and its attachments.
