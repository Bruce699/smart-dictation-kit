---
name: smart-dictation-kit
description: Wrap an existing local web project in Smart Dictation Kit to dictate, capture screenshots, draw laser annotations, and compose feedback for the current chat.
---

## First run

1. Find the project's local HTTP(S) URL or start its documented dev command. Keep it running. Open the actual page directly and verify it renders. If it fails there, diagnose the dev server and its first failed asset before opening the kit.
2. Clone [Smart Dictation Kit](https://github.com/Bruce699/smart-dictation-kit.git) outside the user's project if you do not already have a checkout. Run from the kit checkout with Node.js 22 or newer. No package install is needed. Run `node kit.cjs doctor --url <project-url>`.
3. On macOS, use the screenshot destination reported by `doctor`. For a folder, saved screenshots import automatically. For Clipboard, focus the composer and press Command–V after a capture. If the destination is unconfirmed, ask whether the user saves screenshots to a folder or the Clipboard. Match their answer with `--screenshot-mode clipboard` or `--screenshot-folder <path>`. Leave system settings as the user set them. Native dictation also requires the Xcode Command Line Tools and macOS microphone and speech permissions.
4. Run `node kit.cjs --url <project-url>`. Add `--codex` when the user wants delivery into the current Codex Desktop chat and the launcher has its desktop connection. Keep both services running. Open the printed **Smart Dictation Kit** URL visibly in the current chat's own browser pane. If the chat has no pane, open it in the available browser and return the URL.
5. Verify the project renders on the right and the composer accepts typing. Once the canvas is ready, draw a small rectangle and a laser stroke over the project. Verify both create attachments in a test draft without sending it. On macOS, verify the selected external screenshot workflow with a test capture if available. State what you verified and any part that needs the user to finish. Avoid testing with an existing user draft.

## Troubleshooting and delivery

- If the right pane stalls, compare the direct project URL with the embedded page. Check the first failed asset or dev-server error and use the canvas retry button once the project responds. Save project changes normally. Dev-server hot reload and supported static-file refreshes update the canvas while keeping the chat draft.
- Both annotation tools need a rendered page to capture. Drag on the project, then release and let the laser stroke finish. If no attachment arrives, test the rectangle tool on the same page and check whether the preview reloaded during capture. Cross-origin embeds and WebGL may be missing from DOM captures. Users can paste an OS screenshot for those areas.
- In local-only mode, Send saves a bundle. To act on it when the user asks, run `node kit.cjs latest --url <project-url>` with the same project URL, then read the printed `prompt.json` and attachments it references.
