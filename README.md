# Smart Dictation Kit

A local workspace for dictating feedback, taking screenshots, drawing laser annotations, and composing a prompt beside a running web project. The kit follows your system appearance on first load and opens with an empty draft.

## Run

Requires Node.js 22 or newer. On macOS, dictation uses the bundled on-device speech helper, which builds with the Xcode Command Line Tools and uses the system microphone and speech permissions.

```sh
git clone https://github.com/Bruce699/smart-dictation-kit.git
cd smart-dictation-kit
node kit.cjs doctor --url http://localhost:3000
node kit.cjs --url http://localhost:3000
```

Use the **Smart Dictation Kit** URL printed by the command. The kit starts in your system appearance. **Command‑L** switches the kit between dark and light while keeping the draft. If the browser reserves Command‑L for its address bar, use **Option‑L**. A project can follow the kit theme by including `<meta name="smart-dictation-theme" content="follow">` and styling light and dark colors with CSS `color-scheme`.

The preview is a local proxy of your dev server and supports interactions and capture without screen sharing. DOM capture depends on the page and may omit cross-origin embeds or WebGL content. Typing, uploads, and annotations also work on platforms without native dictation.

On macOS, the setup check reads the screenshot destination. Folder captures appear in the tray after macOS saves the file. For Clipboard captures, focus the composer and press **Command‑V**. If the destination is unclear, check **Shift‑Command‑5 → Options → Save to**. Use `--screenshot-mode clipboard` or `--screenshot-folder PATH` to override detection. The kit keeps your original screenshots and leaves your macOS settings alone.

**Send** saves the prompt and attachments locally. Run `node kit.cjs latest --url http://localhost:3000` to locate the newest saved prompt. When launched from a connected Codex Desktop chat, pass `--codex` for direct delivery and replies.

## Use from another chat

Paste this into the chat where your project is open:

> Set up Smart Dictation Kit for my local web project using the [agent guide](https://github.com/Bruce699/smart-dictation-kit/blob/main/skills/smart-dictation-kit/SKILL.md). Open it in this chat’s browser pane, connect it to this chat if supported, and verify screenshot and laser capture.

## Quick capture check

When the right pane is ready, draw one laser stroke, switch straight to **Drag and select**, then drag a rectangle. Switching tools commits the laser stroke immediately. Both captures appear in the same draft.

## Credits

The local screenshot renderer is html2canvas-pro, distributed with its [license](HTML2CANVAS-PRO-LICENSE.txt) and the [original html2canvas license](HTML2CANVAS-LICENSE.txt). The included Phosphor icons carry their MIT notice in the HTML.
