const http = require('node:http');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { parseArgs } = require('node:util');
const { createServer } = require('./server.cjs');
const { createProjectProxy } = require('./lib/project-proxy.cjs');
const { projectOptions, projectDirectory } = require('./lib/project.cjs');
const { createCodexDesktop } = require('./lib/codex-desktop.cjs');
const { Store } = require('./lib/store.cjs');
const { screenshotSetup } = require('./lib/mac-screenshots.cjs');

const publicDir = path.join(__dirname, 'public');
const types = { '.png': 'image/png', '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript' };

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      url: { type: 'string' }, port: { type: 'string', default: '0' },
      'screenshot-folder': { type: 'string' },
      'screenshot-mode': { type: 'string' },
      local: { type: 'boolean', default: false },
      codex: { type: 'boolean', default: false }, help: { type: 'boolean', short: 'h' },
    },
  });
  if (values.help) {
    console.log('node kit.cjs [start|latest] --url http://localhost:3000 [--port 47834] [--codex|--local]');
    console.log('node kit.cjs doctor [--url http://localhost:3000]');
    console.log('Screenshot overrides: --screenshot-mode clipboard|folder or --screenshot-folder PATH');
    return;
  }
  const [command = 'start'] = positionals;
  if (!['start','latest','doctor'].includes(command) || positionals.length > 1 || (command !== 'doctor' && !values.url)) {
    throw Error('Use node kit.cjs --help for usage.');
  }
  const screenshotMode=values['screenshot-mode'];
  if (screenshotMode && !['clipboard','folder'].includes(screenshotMode)) throw Error('Use --screenshot-mode clipboard or folder.');
  if (screenshotMode==='clipboard' && values['screenshot-folder']) throw Error('Choose clipboard or a screenshot folder.');
  const checkScreenshots=()=>screenshotSetup({folder:values['screenshot-folder'],mode:screenshotMode});
  function describeScreenshots(settings) {
    if(settings.mode==='clipboard')return 'macOS screenshots: clipboard. Focus the composer and press Command-V after capture.';
    if(settings.mode==='folder')return settings.confirmed
      ? 'macOS screenshots: folder import from '+settings.directory
      : 'macOS screenshot destination unconfirmed. Verify Screenshot > Options > Save to. Folder fallback: '+settings.directory;
    return 'External screenshot auto-import is available on macOS. Paste or add files on this platform.';
  }
  if(command==='doctor'){
    console.log(describeScreenshots(await checkScreenshots()));
    if(values.url){
      const {url}=projectOptions({url:values.url});
      const response=await fetch(url,{signal:AbortSignal.timeout(7000),redirect:'manual'});
      await response.body?.cancel();
      if(response.status>=400)throw Error('The local project returned HTTP '+response.status);
      console.log('Project server responded: '+url);
    }
    return;
  }
  if(values.codex && values.local)throw Error('Choose --codex or --local.');
  const desktopContext=process.env.CODEX_THREAD_ID && process.env.CODEX_APP_TOOLS_PIPE_PATH;
  const connect=values.codex || (!values.local && command==='start' && Boolean(desktopContext));
  if(connect&&(!process.env.CODEX_THREAD_ID || (command==='start' && !desktopContext)))
    throw Error('Launch from the Codex Desktop chat you want to connect, or use --local to save bundles.');
  const thread=connect ? process.env.CODEX_THREAD_ID : undefined;
  const project = projectOptions({ url: values.url, conversation: thread });
  const directory = projectDirectory(path.join(os.homedir(), '.smart-dictation-kit'), project);
  if (command === 'latest') {
    const store = new Store(directory);
    const latest = (await store.list()).at(-1);
    if (!latest) throw Error('No saved submission for this project.');
    console.log(path.join(store.dir(latest.id), 'prompt.json'));
    return;
  }
  let desktop;
  if (thread) {
    desktop = createCodexDesktop({ threadId: thread, directory });
    try { await desktop.ready(); } catch (error) { desktop.close(); throw error; }
  }

  let voiceAvailable = process.platform === 'darwin';
  if (voiceAvailable) {
    try { require('./scripts/build-voice.cjs').buildVoice(); }
    catch { voiceAvailable = false; console.error('Dictation needs the macOS Command Line Tools. Typing and attachments are available.'); }
  }

  const preview = {};
  const screenshotSettings=await checkScreenshots();
  const macScreenshotOptions=screenshotSettings.mode==='folder'
    ? {folder:()=>screenshotSettings.directory} : null;
  const app = createServer({
    directory, project, preview, macScreenshotOptions, voiceAvailable,
    submit: desktop?.submit, readReply: desktop?.readReply, deliveryMode: desktop ? 'codex' : 'queue',
  });
  const { server, token } = app;
  const api = server.listeners('request')[0];
  server.removeListener('request', api);

  let origin, proxy;
  server.on('request', async (req, res) => {
    if (req.headers.host !== new URL(origin).host || req.headers['sec-fetch-site'] === 'cross-site') {
      res.writeHead(403).end();
      return;
    }
    const { pathname } = new URL(req.url, origin);
    if (pathname.startsWith('/api/')) return api(req, res);
    if (!['GET', 'HEAD'].includes(req.method)) return res.writeHead(405).end();
    const name = pathname === '/' ? 'index.html' : pathname.slice(1);
    const contentType = types[path.extname(name)];
    const file = path.join(publicDir, name);
    if (!/^[a-z0-9.-]+$/i.test(name) || !contentType || !fs.existsSync(file)) {
      res.writeHead(404).end();
      return;
    }
    const headers = {
      'Content-Type': contentType.startsWith('text/') ? contentType + '; charset=utf-8' : contentType,
      'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY',
      'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
    };
    try {
      if (name === 'index.html') {
        const config = JSON.stringify({ project, preview, linked: !!desktop, voiceAvailable, macScreenshotUpdates: !!macScreenshotOptions }).replace(/</g, '\\u003c');
        const markup = '<meta name="study-voice-token" content="' + token + '"><script>window.smartDictationKit=' + config + '</script>';
        const html = (await fsp.readFile(file, 'utf8')).replace('<!--KIT-CONFIG-->', () => markup);
        res.writeHead(200, headers).end(req.method === 'HEAD' ? undefined : html);
      } else {
        res.writeHead(200, headers);
        if (req.method === 'HEAD') res.end();
        else fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
      }
    } catch { res.writeHead(500).end('Could not load the kit.'); }
  });
  const stop = () => {
    desktop?.close();
    proxy?.close();
    server.close();
  };
  try {
    const port = Number(values.port);
    if (!Number.isInteger(port) || port < 0 || port > 65535) throw Error('Use a port from 0 to 65535.');
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, '127.0.0.1', resolve);
    });
    origin = 'http://localhost:' + server.address().port;
    proxy = createProjectProxy({ project, parentOrigin: origin, assetDirectory: path.join(__dirname, 'bridge') });
    Object.assign(preview, await proxy.start());
    await app.ready();
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
    console.log('Smart Dictation Kit: ' + origin);
    console.log('Project: ' + project.url);
    console.log(desktop ? 'Delivery: connected to the current Codex chat.' : 'Delivery: local bundles only. This session does not send to a chat.');
    console.log(describeScreenshots(screenshotSettings));
    console.log('Submissions: ' + directory);
  } catch (error) { stop(); throw error; }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
