const {constants, watch} = require('node:fs');
const fs = require('node:fs/promises');
const {execFile} = require('node:child_process');
const {promisify} = require('node:util');
const {createHash, randomUUID} = require('node:crypto');
const os = require('node:os');
const path = require('node:path');
const {UUID} = require('./submission.cjs');

const run = promisify(execFile);
const imageName = /\.(png|jpe?g|heic|heif|tiff?|gif|webp|bmp|pdf)$/i;
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const identity = stat => [stat.dev, stat.ino, stat.birthtimeMs].join(':');
const fingerprint = stat => [identity(stat), stat.mtimeMs, stat.size].join(':');
const commandOptions = {timeout: 10000};
const readPreference = async key => {
  const {stdout} = await run('/usr/bin/defaults', ['read', 'com.apple.screencapture', key], commandOptions);
  return stdout.trim();
};

async function screenshotFolder() {
  for (const key of ['location-screenshot', 'location']) {
    try {
      const folder = (await readPreference(key)).replace(/^~(?=\/|$)/, os.homedir());
      if (path.isAbsolute(folder)) return folder;
    } catch {}
  }
  return path.join(os.homedir(), 'Desktop');
}

async function screenshotSetup({folder, mode, platform=process.platform, readTarget=readPreference} = {}) {
  if (platform !== 'darwin') return {mode:'unavailable'};
  const target = mode || (folder ? 'folder' : await readTarget('target').catch(() => ''));
  if (target === 'clipboard') return {mode:'clipboard'};
  const directory = folder ? path.resolve(folder) : await screenshotFolder();
  return {mode:'folder', directory, confirmed:target === 'file' || target === 'folder'};
}

async function isScreenshot(file) {
  try {
    await run('/usr/bin/xattr', ['-p', 'com.apple.metadata:kMDItemIsScreenCapture', file], commandOptions);
    return true;
  } catch (error) {
    if (error.code === 1) return false;
    throw error;
  }
}

async function readOriginal(file, expected) {
  // Read through a descriptor and refuse symlinks, replaced files and hard links.
  const handle = await fs.open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.nlink !== 1 || stat.uid !== process.getuid() ||
        fingerprint(stat) !== expected) return null;
    const bytes = Buffer.alloc(stat.size);
    let offset = 0;
    while (offset < bytes.length) {
      const {bytesRead} = await handle.read({buffer: bytes, offset, length: bytes.length - offset});
      if (!bytesRead) return null;
      offset += bytesRead;
    }
    if (fingerprint(await handle.stat()) !== expected) return null;
    return bytes;
  } finally {
    await handle.close();
  }
}

function usablePng(bytes) {
  if (bytes.length < 33 ||
      bytes.readBigUInt64BE(0) !== 0x89504e470d0a1a0an ||
      bytes.toString('ascii', 12, 16) !== 'IHDR' ||
      bytes.toString('ascii', bytes.length - 8, bytes.length - 4) !== 'IEND') return false;
  const width = bytes.readUInt32BE(16), height = bytes.readUInt32BE(20);
  return width > 0 && height > 0;
}

async function writePng(staging, originalPath, bytes) {
  const output = path.join(staging, 'capture.png');
  if (usablePng(bytes)) {
    await fs.writeFile(output, bytes, {mode: 0o600});
    return bytes;
  }
  const input = path.join(staging, 'source' + path.extname(originalPath));
  await fs.writeFile(input, bytes, {mode: 0o600});
  try {
    await run('/usr/bin/sips', ['-s', 'format', 'png', input, '--out', output], commandOptions);
    const png = await fs.readFile(output);
    if (usablePng(png)) return png;
    throw Error('Could not decode the screenshot.');
  } finally {
    await fs.unlink(input);
  }
}

class MacScreenshots {
  constructor(directory, {folder = screenshotFolder, matches = isScreenshot, onCapture = () => {}} = {}) {
    this.directory = path.join(directory, 'mac-screenshots');
    this.folder = folder;
    this.matches = matches;
    this.onCapture = onCapture;
    this.records = new Map();
    this.seen = new Set();
    this.names = new Set();
    this.cleanup = Promise.resolve();
  }

  async start() {
    const startedAt = Date.now();
    await fs.mkdir(this.directory, {recursive: true, mode: 0o700});
    for (const name of await fs.readdir(this.directory)) {
      const dir = path.join(this.directory, name);
      if (name.startsWith('.capture-')) {
        await fs.rm(dir, {recursive: true, force: true});
      } else if (UUID.test(name)) {
        const record = JSON.parse(await fs.readFile(path.join(dir, 'record.json'), 'utf8'));
        record.presented = await fs.stat(path.join(dir, 'presented')).then(() => true, error => {
          if (error.code !== 'ENOENT') throw error;
          return false;
        });
        this.records.set(name, record);
        this.seen.add(record.identity);
      }
    }
    try {
      this.source = await fs.realpath(await this.folder());
      this.watcher = watch(this.source, {persistent: false}, (_, name) => this.notify(name));
      this.watcher.on('error', () => {
        this.error = 'Mac screenshot folder became unavailable. Restart Smart Dictation Kit to reconnect.';
        this.close();
      });
      this.startedAt = startedAt;
      this.notify();
    } catch {
      this.error = 'Mac screenshot folder is unavailable. Check the macOS save location and folder access, then restart Smart Dictation Kit.';
    }
  }

  notify(name) {
    if (name && path.basename(name) === name && imageName.test(name)) this.names.add(name);
    if (!name) this.scan = true;
    if (this.timer || this.importing || (!this.scan && !this.names.size)) return;
    this.timer = setImmediate(() => this.importChanges());
    this.timer.unref();
  }

  async importChanges() {
    this.timer = null;
    this.importing = true;
    try {
      const names = new Set(this.names);
      this.names.clear();
      if (this.scan) {
        this.scan = false;
        for (const name of await fs.readdir(this.source)) if (imageName.test(name)) names.add(name);
      }
      for (const name of names) {
        try {
          await this.capture(name);
        } catch (error) {
          if (error.code !== 'ENOENT') this.error = 'A Mac screenshot could not be imported. The original is still available.';
        }
      }
    } catch {
      this.error = 'Could not read the Mac screenshot folder.';
    } finally {
      this.importing = false;
      if (!this.closed && (this.scan || this.names.size)) this.notify(this.scan ? null : [...this.names][0]);
    }
  }

  async capture(name) {
    const original = path.join(this.source, name);
    const stat = await fs.lstat(original);
    if (!stat.isFile() || stat.birthtimeMs < this.startedAt || stat.mtimeMs < this.startedAt || !stat.size) return;
    const key = fingerprint(stat);
    const fileIdentity = identity(stat);
    if (this.seen.has(fileIdentity) || !(await this.matches(original))) return;
    const bytes = await readOriginal(original, key);
    if (!bytes) return;
    const id = randomUUID();
    const staging = await fs.mkdtemp(path.join(this.directory, '.capture-'));
    try {
      const png = await writePng(staging, original, bytes);
      const record = {id, time: Math.trunc(stat.mtimeMs), identity: fileIdentity, pngHash: hash(png)};
      await fs.writeFile(path.join(staging, 'record.json'), JSON.stringify(record), {mode: 0o600});
      await fs.rename(staging, path.join(this.directory, id));
      this.records.set(id, record);
      // Serve the first thumbnail request from the bytes we just persisted.
      this.latestImage = png.length <= 24 * 1024 * 1024 ? {id, png} : null;
      this.seen.add(fileIdentity);
    } catch (error) {
      await fs.rm(staging, {recursive: true, force: true});
      throw error;
    }
    this.onCapture();
  }

  pending() {
    return [...this.records.values()].filter(record => !record.presented).sort((a, b) => a.time - b.time).map(({id, time}) => ({id, time}));
  }

  async presented(ids) {
    for (const id of ids) {
      const record = this.records.get(id);
      if (!record || record.presented) continue;
      // A marker file avoids rewriting the record while delivery cleanup runs.
      await fs.writeFile(path.join(this.directory, id, 'presented'), '', {mode: 0o600}).catch(error => {
        if (error.code !== 'ENOENT') throw error;
      });
      record.presented = true;
    }
  }

  async discard(id) {
    const operation = this.cleanup.then(async () => {
      if (!this.records.has(id)) return;
      await fs.rm(path.join(this.directory, id), {recursive: true, force: true});
      this.records.delete(id);
      if (this.latestImage?.id === id) this.latestImage = null;
    });
    this.cleanup = operation.catch(() => {});
    return operation;
  }

  async image(id, store) {
    if (!UUID.test(id)) throw Error('Invalid screenshot ID');
    const record = this.records.get(id);
    if (record) {
      if (this.latestImage?.id === id) return this.latestImage.png;
      try {
        return await fs.readFile(path.join(this.directory, id, 'capture.png'));
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
    }
    for (const state of await store.list()) {
      const image = state.macImages?.find(image => image.id === id);
      if (state.status === 'delivered' && image) return fs.readFile(store.attachmentPath(state.id, image));
    }
    return null;
  }

  reconcile(store) {
    this.cleanup = this.cleanup.then(async () => {
      if (!this.records.size) return;
      const delivered = (await store.list()).filter(state => state.status === 'delivered');
      const latest = delivered.reduce((at, state) => state.deliveredAt > at ? state.deliveredAt : at, '');
      for (const record of this.records.values()) {
        const archived = delivered.find(state => state.deliveredAt < latest &&
          state.macImages?.some(image => image.id === record.id && image.sha256 === record.pngHash));
        if (!archived) continue;
        const image = archived.macImages.find(image => image.id === record.id);
        if (hash(await fs.readFile(store.attachmentPath(archived.id, image))) !== record.pngHash) continue;
        await fs.rm(path.join(this.directory, record.id), {recursive: true, force: true});
        this.records.delete(record.id);
      }
    }).catch(() => { this.error = 'Could not finish Mac screenshot cleanup. The sent attachment is still available.'; });
    return this.cleanup;
  }

  close() {
    this.closed = true;
    clearImmediate(this.timer);
    this.watcher?.close();
  }
}

module.exports = {MacScreenshots, screenshotSetup};
