---
name: smart-dictation-kit
description: Set up Smart Dictation Kit around the current local web project for dictation, screenshots, and laser annotations.
---

1. Reuse the project’s local dev server or start its documented dev command. Use the latest `main` of [Smart Dictation Kit](https://github.com/Bruce699/smart-dictation-kit.git) outside the project. Update a clean checkout with `git pull --ff-only`, or clone separately if you need to preserve local edits. The kit needs Node.js 22+ and runs without installing packages. For a cloud-backed build with files still downloading, run the asset check below first.
2. From the kit checkout in Codex Desktop, run `"${CODEX_MCP_NODE_PATH:-node}" kit.cjs --url <project-url> --codex` and verify that the launcher reports connected delivery. Keep both servers running. Open the printed kit URL visibly in this chat’s own browser pane. If there is no pane, open it in the available browser and return the URL. Outside Codex Desktop, run `node kit.cjs --url <project-url> --local`.
3. When the right pane renders, check both tools in one clean draft. Draw and release a short laser stroke, immediately switch to **Drag and select**, then draw a rectangle. Switching tools commits the laser stroke. Wait once for both attachments, clear the test draft, and leave the kit open.

## When needed

- **Canvas fails to load.** Run `node kit.cjs doctor --url <project-url>` after the first load failure. It checks response bodies for the HTML and its local script and style entry points in parallel. Add `--asset /data.json` for a known startup dependency that JavaScript fetches. If an asset stalls after HTTP headers, inspect that file or the dev-server output before retrying the canvas. For a macOS cloud-backed directory, check whether the stalled file is downloaded locally.
- **Temporary fallback.** If you use another checkout, name it and serve it as a complete copy. Verify the current build’s assets and data before switching back. You can retry the canvas at the same project URL without restarting the linked chat.
- **Canvas loads but capture fails.** Check whether the preview reloaded during the gesture, then retry the affected tool. For cross-origin embeds or WebGL that DOM capture misses, paste an OS screenshot.
- **External screenshots on macOS.** The launcher reports the detected destination. Folder captures import automatically. Clipboard captures attach with Command–V in the composer. If the report is unclear and the user wants external screenshots, ask which destination they use and pass `--screenshot-mode clipboard` or `--screenshot-folder <path>`. Keep the system setting as it is.
- **Dictation on macOS.** Native dictation needs Xcode Command Line Tools and microphone and speech permissions.
- **Local-only delivery.** If chat linking is unavailable, tell the user and launch with `--local`. **Save local draft** saves a bundle. When the user asks you to act on it, run `node kit.cjs latest --url <project-url>` and read the printed `prompt.json` and its attachments.
