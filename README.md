# Smart Dictation Kit

A local workspace for dictating feedback, taking screenshots, drawing laser annotations, and composing a prompt beside a running web project. The locked dark preset opens with an empty draft and attachment tray.

## Run

Requires Node.js 22 or newer. On macOS, dictation uses the bundled on-device speech helper, which builds with the Xcode Command Line Tools and uses the system microphone and speech permissions.

```sh
git clone https://github.com/Bruce699/smart-dictation-kit.git
cd smart-dictation-kit
node kit.cjs --url http://localhost:3000
```

Use the **Smart Dictation Kit** URL printed by the command. **Command‑L** switches the kit between dark and light while keeping the draft. If the browser reserves Command‑L for its address bar, use **Option‑L** or the theme button in the upper-right corner. The project keeps its own theme.

The preview is a local proxy of your dev server and supports interactions and capture without screen sharing. DOM capture depends on the page and may omit cross-origin embeds or WebGL content. Typing, uploads, and annotations also work on platforms without native dictation.

On macOS, screenshots saved to the system screenshot folder while the kit is running appear automatically in the tray. The kit keeps your original screenshots. Use `--screenshot-folder PATH` if you save them in a different folder.

**Send** saves the prompt and attachments locally. Run `node kit.cjs latest --url http://localhost:3000` to locate the newest saved prompt. When launched from a connected Codex Desktop chat, pass `--codex` for direct delivery and replies.

## Use from another chat

Install or point the agent at [the Smart Dictation Kit skill](skills/smart-dictation-kit/SKILL.md), then paste:

> Use $smart-dictation-kit with my localhost project and open the kit in your browser pane.

For a chatbot without the installed skill, paste:

> Follow the Smart Dictation Kit skill at https://github.com/Bruce699/smart-dictation-kit to wrap my localhost project, then open the kit in your browser pane.

## Credits

The local screenshot renderer is html2canvas-pro, distributed with its [license](HTML2CANVAS-PRO-LICENSE.txt) and the [original html2canvas license](HTML2CANVAS-LICENSE.txt). The included Phosphor icons carry their MIT notice in the HTML.
