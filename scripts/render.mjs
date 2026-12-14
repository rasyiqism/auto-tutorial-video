#!/usr/bin/env node
import path from 'node:path';
import { spawn } from 'node:child_process';
import { copyFile, link, mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import {
  CliError, bool, emit, log, parseArgs, readJson, runCli,
} from './lib/cli.mjs';
import { TEMPLATE_DIR, abs, exists, resolveFrom, safeName } from './lib/paths.mjs';
import { buildCaptions } from './lib/captions.mjs';
import { buildSrt } from './lib/media.mjs';

const HELP = `Usage: node scripts/render.mjs --timeline <timeline.json> [options]

Options:
  --timeline         timeline.json from sync.mjs (video clips and/or shots)
  --template         Remotion template dir (default: bundled assets/remotion-template)
  --out              Final output path (default: out/tutorial.mp4, .gif for gif, .srt for srt)
  --format           mp4 | vertical | gif | srt (default: mp4)
  --preview          Start Remotion Studio instead of rendering
  --install          Run npm install in the template before rendering
  --dry-run          Print the command without executing it
  --help             Show this message

Output: JSON on stdout, Remotion logs on stderr.
`;

function runCommand(command, args, cwd, { capture = false } = {}) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => {
      const text = chunk.toString();
      if (capture) stdout += text;
      process.stderr.write(chunk);
    });
    child.stderr.on('data', (chunk) => {
      const text = chunk.toString();
      if (capture) stderr += text;
      process.stderr.write(chunk);
    });
    child.on('error', (error) => resolve({ code: -1, error: error.message, stdout, stderr }));
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

async function linkAsset(source, destination) {
  await mkdir(path.dirname(destination), { recursive: true });
  try {
    await link(source, destination);
    return;
  } catch (error) {
    if (error.code !== 'EEXIST' && error.code !== 'EPERM' && error.code !== 'EXDEV') {
      await copyFile(source, destination);
      return;
    }
  }
  try {
    await unlink(destination);
  } catch {}
  try {
    await link(source, destination);
  } catch {
    await copyFile(source, destination);
  }
}

async function prepareTemplate(timeline, timelineDir, templateDir, {
  install = false, checkDeps = true, apply = true,
} = {}) {
  const assetsDir = path.join(templateDir, 'public', 'assets');
  if (apply) await mkdir(assetsDir, { recursive: true });
  const used = new Map();
  const usedNames = new Set();
  const usedShots = new Map();
  const usedShotNames = new Set();
  const scenes = [];

  for (const scene of timeline.scenes || []) {
    const prepared = { ...scene };
    if (scene.videoClip) {
      const source = resolveFrom(timelineDir, scene.videoClip);
      if (!await exists(source)) throw new CliError('ASSET_MISSING', `Video clip not found: ${source}`);
      let name = used.get(source);
      if (!name) {
        const extension = path.extname(source) || '.webm';
        name = `${safeName(scene.id)}-clip${extension}`;
        let suffix = 2;
        while (usedNames.has(name)) {
          name = `${safeName(scene.id)}-clip-${suffix}${extension}`;
          suffix += 1;
        }
        usedNames.add(name);
        used.set(source, name);
        if (apply) await linkAsset(source, path.join(assetsDir, name));
      }
      prepared.videoClip = `assets/${name}`;
    }
    if (Array.isArray(scene.shots) && scene.shots.length) {
      prepared.shots = await Promise.all(scene.shots.map(async (shot, index) => {
        const staged = { ...shot };
        if (!shot.file) return staged;
        const source = resolveFrom(timelineDir, shot.file);
        if (!(await exists(source))) throw new CliError('ASSET_MISSING', `Screenshot not found: ${source}`);
        let name = usedShots.get(source);
        if (!name) {
          const extension = path.extname(source) || '.png';
          const base = `${safeName(scene.id)}-shot-${safeName(shot.name || index + 1).slice(0, 48)}`;
          name = `${base}${extension}`;
          let suffix = 2;
          while (usedNames.has(name) || usedShotNames.has(name)) {
            name = `${base}-${suffix}${extension}`;
            suffix += 1;
          }
          usedShotNames.add(name);
          usedShots.set(source, name);
          if (apply) await linkAsset(source, path.join(assetsDir, name));
        }
        staged.file = `assets/${name}`;
        return staged;
      }));
    }
    if (scene.audioFile) {
      const source = resolveFrom(timelineDir, scene.audioFile);
      if (!await exists(source)) throw new CliError('ASSET_MISSING', `Audio file not found: ${source}`);
      const name = `${safeName(scene.id)}-audio${path.extname(source) || '.mp3'}`;
      if (apply) await linkAsset(source, path.join(assetsDir, name));
      prepared.audioFile = `assets/${name}`;
    }
    scenes.push(prepared);
  }

  const generated = {
    project: timeline.project || 'tutorial',
    fps: timeline.fps || 30,
    viewport: timeline.viewport || { width: 1920, height: 1080 },
    totalFrames: timeline.totalFrames || scenes.reduce((sum, scene) => sum + (scene.effectiveFrames || 1), 0),
    scenes,
  };
  const generatedFile = path.join(templateDir, 'src', 'timeline.generated.json');
  if (apply) await writeFile(generatedFile, `${JSON.stringify(generated, null, 2)}\n`, 'utf8');

  if (checkDeps) {
    const remotionPackage = path.join(templateDir, 'node_modules', 'remotion');
    if (!await exists(remotionPackage)) {
      if (!install) {
        throw new CliError('DEPENDENCY_MISSING', `Remotion is not installed in ${templateDir}. Run: npm install --prefix "${templateDir}" or pass --install`);
      }
      log('Installing Remotion template dependencies...');
      const result = await runCommand('npm', ['install'], templateDir);
      if (result.code !== 0) throw new CliError('INSTALL_FAILED', 'npm install failed in the Remotion template');
    }
  }
  return { generatedFile, assetsDir };
}

function srtEntries(timeline) {
  const fps = timeline.fps || 30;
  const entries = [];
  for (const scene of timeline.scenes || []) {
    const captions = scene.captions?.length
      ? scene.captions
      : buildCaptions(scene.narration || '', scene.audioDurationMs || scene.effectiveDurationMs || 0);
    const offset = (scene.startFrame || 0) / fps * 1000;
    for (const caption of captions) {
      entries.push({
        text: caption.text,
        startMs: offset + caption.startMs,
        endMs: offset + caption.endMs,
      });
    }
  }
  return entries;
}

function defaultOutFile(format) {
  if (format === 'srt') return 'out/tutorial.srt';
  if (format === 'gif') return 'out/tutorial.gif';
  return 'out/tutorial.mp4';
}

function assertOutExtension(outFile, format) {
  const ext = path.extname(outFile).toLowerCase();
  const expected = format === 'srt' ? '.srt' : format === 'gif' ? '.gif' : '.mp4';
  if (ext !== expected) {
    throw new CliError('INVALID_ARGUMENT', `Output for --format ${format} must end with ${expected}, got: ${outFile}`);
  }
}

async function main() {
  const args = parseArgs();
  if (args.help) {
    log(HELP);
    emit({ ok: true, help: HELP });
    return;
  }

  const timelineFile = abs(args.timeline || 'timeline.json');
  const timeline = await readJson(timelineFile);
  const templateDir = abs(args.template || TEMPLATE_DIR);
  if (!await exists(templateDir)) throw new CliError('TEMPLATE_MISSING', `Remotion template not found: ${templateDir}`);
  const format = args.format || 'mp4';
  if (!['mp4', 'vertical', 'gif', 'srt'].includes(format)) {
    throw new CliError('INVALID_ARGUMENT', `Unsupported --format: ${format}`);
  }
  const outFile = abs(args.out || defaultOutFile(format));
  assertOutExtension(outFile, format);
  await mkdir(path.dirname(outFile), { recursive: true });

  if (format === 'srt') {
    if (bool(args.dryRun, false)) {
      emit({ ok: true, dryRun: true, command: `write ${outFile}`, entries: srtEntries(timeline).length });
      return;
    }
    const content = buildSrt(srtEntries(timeline));
    await writeFile(outFile, content, 'utf8');
    emit({ ok: true, outputFile: outFile, format, entries: srtEntries(timeline).length });
    return;
  }

  const { generatedFile, assetsDir } = await prepareTemplate(
    timeline,
    path.dirname(timelineFile),
    templateDir,
    {
      install: bool(args.install, false),
      checkDeps: !bool(args.dryRun, false),
      apply: !bool(args.dryRun, false),
    },
  );
  const composition = format === 'vertical' ? 'TutorialVertical' : 'Tutorial';
  const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';

  if (bool(args.preview, false)) {
    const previewCommand = process.platform === 'win32' ? 'npm.cmd' : 'npm';
    const previewArgs = ['run', 'dev'];
    if (bool(args.dryRun, false)) {
      emit({ ok: true, dryRun: true, command: [previewCommand, ...previewArgs].join(' '), cwd: templateDir, generatedFile, assetsDir });
      return;
    }
    const child = spawn(previewCommand, previewArgs, { cwd: templateDir, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    child.stdout.on('data', (chunk) => { output += chunk.toString(); process.stderr.write(chunk); });
    child.stderr.on('data', (chunk) => { output += chunk.toString(); process.stderr.write(chunk); });
    const earlyExit = await new Promise((resolve) => {
      let settled = false;
      const timer = setTimeout(() => { if (!settled) { settled = true; resolve(null); } }, 1500);
      child.once('error', (error) => { if (!settled) { settled = true; clearTimeout(timer); resolve({ code: -1, error: error.message }); } });
      child.once('close', (code) => { if (!settled) { settled = true; clearTimeout(timer); resolve({ code }); } });
    });
    if (earlyExit) {
      const detail = (output || earlyExit.error || '').slice(-800) || undefined;
      throw new CliError('PREVIEW_FAILED', `Remotion Studio exited before ready (code ${earlyExit.code})`, { generatedFile, assetsDir, detail });
    }
    child.stdout?.destroy();
    child.stderr?.destroy();
    child.unref();
    emit({ ok: true, preview: true, url: 'http://localhost:3000', pid: child.pid, generatedFile, assetsDir, note: 'Remotion Studio launched. Stop it manually when finished.' });
    return;
  }

  const renderArgs = ['remotion', 'render', composition, outFile, '--log=error'];
  if (format === 'mp4' || format === 'vertical') renderArgs.push('--codec=h264');
  if (format === 'gif') renderArgs.push('--codec=gif', '--every-nth-frame=2');
  if (bool(args.dryRun, false)) {
    emit({ ok: true, dryRun: true, format, composition, command: [npx, ...renderArgs].join(' '), cwd: templateDir, generatedFile, outputFile: outFile });
    return;
  }

  log(`Rendering ${composition} -> ${outFile}`);
  const result = await runCommand(npx, renderArgs, templateDir, { capture: true });
  if (result.code !== 0) {
    const detail = (result.stderr || result.stdout || result.error || '').slice(-800) || undefined;
    throw new CliError('RENDER_FAILED', `Remotion render exited with code ${result.code}`, { outputFile: outFile, detail });
  }
  const stat = await readFile(outFile).then((buffer) => buffer.length).catch(() => 0);
  emit({ ok: true, outputFile: outFile, format, composition, bytes: stat, generatedFile });
}

runCli(main);
