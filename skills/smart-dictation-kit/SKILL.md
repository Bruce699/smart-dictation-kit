---
name: smart-dictation-kit
description: Open Smart Dictation Kit around a running local web project to dictate, capture screenshots, annotate with a laser pen, and send a draft to a chatbot. Use when the user asks for Smart Dictation Kit around localhost.
---

Resolve the local project URL from the user's request or the running development server. Start the project's existing dev command if needed. Confirm the local page loads and renders in a browser before presenting the kit. For a blank view, compare the project URL directly with the kit's right pane. Inspect the dev-server output and the first failed or stalled entry module if the direct page is blank or times out.

Use the kit checkout at the root of this repository. If this skill was installed separately, find a local checkout or clone `https://github.com/Bruce699/smart-dictation-kit.git` to a directory outside the project.

Run `node kit.cjs --url http://localhost:3000` from the kit checkout, using the actual project URL. Keep the process running. Open the printed **Smart Dictation Kit** URL in the current chat's built-in browser pane, with the tab visible. Use the kit URL for the pane. If this chat has no browser pane, open the kit in the available browser and return its URL. The wrapped website loads in the right pane. Its source files stay in the original project. Verify that the page renders in the kit's right pane before calling the launch complete.

For direct send and replies in Codex Desktop, add `--codex` if the user requested chat integration and the launcher has access to that chat's desktop tools. Otherwise, Send saves a local bundle. When the user asks you to read it, run `node kit.cjs latest --url URL` with the same URL and read the printed `prompt.json` and corresponding attachments. Use the transcript as the request and the captured page and notes as reference material.
