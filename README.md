# Smart Dictation Kit

A local workspace for dictating feedback, taking screenshots, drawing laser annotations, and composing a prompt beside a running web project. The kit follows your system appearance on first load and opens with an empty draft.

## Run

Requires Node.js 22 or newer. Dictation follows your default macOS microphone and uses Apple's on-device SFSpeechRecognizer for live, timed transcription. On supported Macs, SpeechAnalyzer can cover languages without on-device SFSpeechRecognizer support and can download an Apple speech model on first use. The helper builds with Xcode or the Command Line Tools.

```sh
git clone https://github.com/Bruce699/smart-dictation-kit.git
cd smart-dictation-kit
node kit.cjs doctor --url http://localhost:3000
node kit.cjs --url http://localhost:3000
```

Use the **Smart Dictation Kit** URL printed by the command. The kit starts in your system appearance. **Command‑L** switches the kit between dark and light while keeping the draft. If the browser reserves Command‑L for its address bar, use **Option‑L**. A project can follow the kit theme by including `<meta name="smart-dictation-theme" content="follow">` and styling light and dark colors with CSS `color-scheme`.

The preview is a local proxy of your dev server and supports interactions and capture without screen sharing. DOM capture depends on the page and may omit cross-origin embeds or WebGL content. Typing, uploads, and annotations also work on platforms without native dictation.

Automatic refresh is on by default. Project hot updates and changes to static HTML, styles, or entry scripts refresh the canvas in the same tab. Toolkit styles apply in place. Toolkit HTML and script updates wait until the composer is idle and the draft is clear. To disable the kit's automatic refresh, add `--no-auto-refresh` when starting it.

If the preview stalls, `node kit.cjs doctor --url <project-url>` checks whether the HTML and its local entry scripts and styles finish downloading. Add `--asset /data.json` to check a known startup request.

On macOS, the setup check reads the screenshot destination. Folder captures appear in the tray after macOS saves the file. For Clipboard captures, focus the composer and press **Command‑V**. If the destination is unclear, check **Shift‑Command‑5 → Options → Save to**. Use `--screenshot-mode clipboard` or `--screenshot-folder PATH` to override detection. The kit keeps your original screenshots and leaves your macOS settings alone.

In Codex Desktop, the kit connects to the current chat automatically when launched with its desktop connection. Use `--codex` to require a connection or `--local` to save bundles only. In local mode, **Save local draft** stores the prompt and attachments. Run `node kit.cjs latest --url http://localhost:3000` to locate the newest local bundle.

## Use from another chat

Paste this into the chat where your project is open:

```text
Set up Smart Dictation Kit for this project. Follow https://raw.githubusercontent.com/Bruce699/smart-dictation-kit/main/skills/smart-dictation-kit/SKILL.md
```

## Quick capture check

When the right pane is ready, draw one laser stroke, switch straight to **Drag and select**, then drag a rectangle. Switching tools commits the laser stroke immediately. Both captures appear in the same draft.

## Credits

The local screenshot renderer is html2canvas-pro, distributed with its [license](HTML2CANVAS-PRO-LICENSE.txt) and the [original html2canvas license](HTML2CANVAS-LICENSE.txt). The included Phosphor icons carry their MIT notice in the HTML.
