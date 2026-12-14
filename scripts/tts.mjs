#!/usr/bin/env node
import path from 'node:path';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import {
  CliError, bool, emit, log, num, parseArgs, readJson, runCli, writeJson,
} from './lib/cli.mjs';
import { abs, exists, rel, resolveFrom, safeName } from './lib/paths.mjs';
import { estimateSpeechMs, parseWavDurationMs, probeDurationMs, writeSilentWav } from './lib/media.mjs';

const HELP = `Usage: node scripts/tts.mjs --story <storyboard.json> [options]

Inputs:
  --story            JSON with scenes: [{id, narration}]
  --timeline         timeline.json (alternative to --story; also patched in place)

Options:
  --out-dir          Audio output directory (default: audio)
  --provider         silent | openai | elevenlabs | edge | local (default: silent)
  --voice            Voice name/id overrides provider default
  --model            Provider model override
  --stability        ElevenLabs voice stability 0..1 (default: 0.35)
  --similarity       ElevenLabs similarity boost 0..1 (default: 0.85)
  --style            ElevenLabs style exaggeration 0..1 (default: 0.15)
  --speed            ElevenLabs speaking speed 0.7..1.2 (default: 0.95)
  --lang             Language hint (used by local provider)
  --local-command    Local provider command. Supports placeholders {text} {text_file} {out} {lang} {voice}.
                     Prefer JSON array form for no-shell execution, e.g. ["python3","tts.py","--text-file","{text_file}","--out","{out}"].
  --scene            Generate only this scene id (comma-separated)
  --padding          Unused; pacing is handled by sync.mjs
  --no-patch         Do not write generated audio back into --timeline
  --dry-run          List scenes and resolved output paths without generating audio
  --help             Show this message

Environment:
  OPENAI_API_KEY, ELEVENLABS_API_KEY, XI_API_KEY
  EDGE_TTS_PYTHON  Python executable with edge-tts installed (default: python3)

Output: JSON on stdout, progress on stderr.
`;

function shellQuote(value) {
  if (process.platform === 'win32') {
    return `"${String(value).replace(/"/g, '\\"')}"`;
  }
  return `'${String(value).replace(/'/g, `'\\''`)}'`;
}

function collectScenes(story, timeline) {
  const raw = story?.scenes || timeline?.scenes;
  if (!Array.isArray(raw) || !raw.length) throw new CliError('NO_SCENES', 'No scenes found in input JSON');
  return raw.map((scene, index) => ({
    id: scene.id || `scene-${String(index + 1).padStart(2, '0')}`,
    narration: scene.narration || scene.title || '',
  }));
}

async function fetchAudio(url, headers, body, providerName) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 60000);
  try {
    const response = await fetch(url, { method: 'POST', headers, body, signal: controller.signal });
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 500);
      throw new CliError('TTS_PROVIDER_ERROR', `${providerName} returned ${response.status}: ${detail}`);
    }
    return Buffer.from(await response.arrayBuffer());
  } catch (error) {
    if (error instanceof CliError) throw error;
    if (error.name === 'AbortError') throw new CliError('TTS_TIMEOUT', `${providerName} request timed out`);
    throw new CliError('TTS_PROVIDER_ERROR', `${providerName} request failed: ${error.message}`);
  } finally {
    clearTimeout(timer);
  }
}

async function generateOpenAi(scene, options) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new CliError('MISSING_API_KEY', 'OPENAI_API_KEY is not set');
  const model = options.model || 'gpt-4o-mini-tts';
  const voice = options.voice || 'alloy';
  const buffer = await fetchAudio(
    'https://api.openai.com/v1/audio/speech',
    { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    JSON.stringify({ model, voice, input: scene.narration, response_format: 'mp3' }),
    'OpenAI TTS',
  );
  return { buffer, extension: '.mp3' };
}

async function generateElevenLabs(scene, options) {
  const apiKey = process.env.ELEVENLABS_API_KEY || process.env.XI_API_KEY;
  if (!apiKey) throw new CliError('MISSING_API_KEY', 'ELEVENLABS_API_KEY (or XI_API_KEY) is not set');
  const voice = options.voice;
  if (!voice) throw new CliError('MISSING_ARGUMENT', 'ElevenLabs requires --voice <voiceId>');
  const model = options.model || 'eleven_multilingual_v2';
  const buffer = await fetchAudio(
    `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voice)}`,
    { 'xi-api-key': apiKey, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
    JSON.stringify({
      text: scene.narration,
      model_id: model,
      voice_settings: {
        stability: options.stability,
        similarity_boost: options.similarity,
        style: options.style,
        speed: options.speed,
        use_speaker_boost: true,
      },
    }),
    'ElevenLabs',
  );
  return { buffer, extension: '.mp3' };
}

async function generateEdge(scene, options) {
  const voice = options.voice || 'id-ID-GadisNeural';
  const python = process.env.EDGE_TTS_PYTHON || 'python3';
  const dir = await mkdtemp(path.join(tmpdir(), 'atv-edge-'));
  const textFile = path.join(dir, 'narration.txt');
  await writeFile(textFile, scene.narration, 'utf8');
  const script = [
    "import asyncio, pathlib, sys",
    "import edge_tts",
    "text = pathlib.Path(sys.argv[3]).read_text(encoding='utf-8')",
    "async def main():",
    "    await edge_tts.Communicate(text, sys.argv[1]).save(sys.argv[2])",
    "asyncio.run(main())",
  ].join('\n');
  const args = ['-c', script, voice, options.outputFile, textFile];
  try {
    return await new Promise((resolve, reject) => {
      const child = spawn(python, args, { stdio: ['ignore', 'ignore', 'pipe'] });
      let stderr = '';
      child.stderr.on('data', (chunk) => { stderr += chunk.toString(); });
      child.on('error', (error) => reject(new CliError('EDGE_TTS_FAILED', `Could not start ${python}: ${error.message}`)));
      child.on('close', (code) => {
        if (code !== 0) reject(new CliError('EDGE_TTS_FAILED', `edge-tts exited with ${code}: ${stderr.slice(0, 500)}`));
        else resolve({ buffer: null, extension: '.mp3' });
      });
    });
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

async function generateLocal(scene, options) {
  const template = options.localCommand || process.env.TTS_LOCAL_COMMAND;
  if (!template) throw new CliError('MISSING_ARGUMENT', 'local provider needs --local-command or TTS_LOCAL_COMMAND');

  const dir = await mkdtemp(path.join(tmpdir(), 'atv-tts-'));
  const textFile = path.join(dir, 'narration.txt');
  await writeFile(textFile, scene.narration, 'utf8');
  const replacements = {
    '{text}': scene.narration,
    '{text_file}': textFile,
    '{out}': options.outputFile,
    '{lang}': options.lang || 'id',
    '{voice}': options.voice || 'default',
  };

  let command;
  let args = [];
  let useShell = false;
  const trimmed = template.trim();
  if (trimmed.startsWith('[')) {
    let parsed;
    try {
      parsed = JSON.parse(trimmed);
    } catch (error) {
      throw new CliError('INVALID_ARGUMENT', `local --local-command JSON array is invalid: ${error.message}`);
    }
    if (!Array.isArray(parsed) || !parsed.length || parsed.some((item) => typeof item !== 'string')) {
      throw new CliError('INVALID_ARGUMENT', 'local --local-command JSON array must contain command strings');
    }
    [command, ...args] = parsed.map((part) => Object.entries(replacements).reduce((value, [key, replacement]) => value.replaceAll(key, replacement), part));
  } else {
    useShell = true;
    command = template
      .replaceAll('{text_file}', shellQuote(textFile))
      .replaceAll('{text}', shellQuote(scene.narration))
      .replaceAll('{out}', shellQuote(options.outputFile))
      .replaceAll('{lang}', shellQuote(options.lang || 'id'))
      .replaceAll('{voice}', shellQuote(options.voice || 'default'));
  }

  try {
    const result = await new Promise((resolve) => {
      const child = spawn(command, args, { shell: useShell, stdio: ['ignore', 'pipe', 'pipe'] });
      let stderr = '';
      child.stderr.on('data', (chunk) => { stderr += chunk.toString(); });
      child.on('error', (error) => resolve({ code: -1, stderr: error.message }));
      child.on('close', (code) => resolve({ code, stderr }));
    });
    if (result.code !== 0) throw new CliError('LOCAL_TTS_FAILED', `Local TTS exited with ${result.code}: ${result.stderr.slice(0, 500)}`);
    if (!await exists(options.outputFile)) throw new CliError('LOCAL_TTS_FAILED', `Local TTS did not create ${options.outputFile}`);
    return { buffer: null, extension: path.extname(options.outputFile) || '.wav' };
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

async function main() {
  const args = parseArgs();
  if (args.help) {
    log(HELP);
    emit({ ok: true, help: HELP });
    return;
  }

  const storyFile = args.story ? abs(args.story) : null;
  const timelineFile = args.timeline ? abs(args.timeline) : null;
  if (!storyFile && !timelineFile) throw new CliError('MISSING_ARGUMENT', 'Provide --story or --timeline');
  const story = storyFile ? await readJson(storyFile) : null;
  const timeline = timelineFile ? await readJson(timelineFile) : null;
  const scenes = collectScenes(story, timeline);
  const only = args.scene ? String(args.scene).split(',') : null;
  const selected = only ? scenes.filter((scene) => only.includes(scene.id)) : scenes;
  if (!selected.length) throw new CliError('NO_SCENES', `No scenes matched: ${only?.join(', ')}`);

  const outDir = abs(args.outDir || 'audio');
  await mkdir(outDir, { recursive: true });
  const provider = args.provider || 'silent';
  if (!['silent', 'openai', 'elevenlabs', 'edge', 'local'].includes(provider)) {
    throw new CliError('INVALID_ARGUMENT', `Unsupported provider: ${provider}`);
  }
  const options = {
    provider,
    voice: typeof args.voice === 'string' ? args.voice : null,
    model: typeof args.model === 'string' ? args.model : null,
    stability: num(args.stability, 0.35),
    similarity: num(args.similarity, 0.85),
    style: num(args.style, 0.15),
    speed: num(args.speed, 0.95),
    lang: typeof args.lang === 'string' ? args.lang : null,
    localCommand: typeof args.localCommand === 'string' ? args.localCommand : process.env.TTS_LOCAL_COMMAND,
  };

  const manifestFile = path.join(outDir, 'audio.json');
  const previous = (await exists(manifestFile)) ? await readJson(manifestFile) : null;
  const previousById = new Map((previous?.scenes || []).map((scene) => [scene.id, scene]));

  if (bool(args.dryRun, false)) {
    emit({
      ok: true,
      dryRun: true,
      provider,
      outDir,
      scenes: selected.map((scene) => ({
        id: scene.id,
        outputFile: path.join(outDir, `${safeName(scene.id)}${provider === 'silent' ? '.wav' : '.mp3'}`),
        chars: scene.narration.length,
      })),
    });
    return;
  }

  const results = [];
  for (const scene of selected) {
    log(`${provider}: ${scene.id} (${scene.narration.length} chars)`);
    const extension = provider === 'silent' || provider === 'local' ? '.wav' : '.mp3';
    let outputFile = path.join(outDir, `${safeName(scene.id)}${extension}`);
    if (provider === 'local' && previousById.get(scene.id)?.audioFile) {
      const previousFile = resolveFrom(outDir, previousById.get(scene.id).audioFile);
      if (await exists(previousFile)) outputFile = previousFile;
    }
    const target = outputFile;

    let durationMs;
    if (provider === 'silent') {
      await writeSilentWav(target, estimateSpeechMs(scene.narration));
      durationMs = parseWavDurationMs(await readFile(target));
    } else {
      const generated = provider === 'openai'
        ? await generateOpenAi(scene, options)
        : provider === 'elevenlabs'
          ? await generateElevenLabs(scene, options)
          : provider === 'edge'
            ? await generateEdge(scene, { ...options, outputFile: target })
            : await generateLocal(scene, { ...options, outputFile: target });
      if (generated.buffer) await writeFile(target, generated.buffer);
      durationMs = probeDurationMs(target) || estimateSpeechMs(scene.narration);
    }

    results.push({
      id: scene.id,
      narration: scene.narration,
      audioFile: rel(target, outDir),
      audioDurationMs: durationMs || estimateSpeechMs(scene.narration),
    });
  }

  const byId = new Map(previous?.scenes?.map((scene) => [scene.id, scene]) || []);
  for (const scene of results) byId.set(scene.id, scene);
  const order = scenes.map((scene) => scene.id);
  for (const scene of results) if (!order.includes(scene.id)) order.push(scene.id);
  const manifest = { provider, createdAt: new Date().toISOString(), scenes: order.map((id) => byId.get(id)).filter(Boolean) };
  await writeJson(manifestFile, manifest);

  if (timelineFile && !bool(args.noPatch, false)) {
    const patchById = new Map(results.map((scene) => [scene.id, scene]));
    for (const scene of timeline.scenes || []) {
      const patch = patchById.get(scene.id);
      if (!patch) continue;
      scene.narration = patch.narration;
      scene.audioFile = patch.audioFile;
      scene.audioDurationMs = patch.audioDurationMs;
    }
    await writeJson(timelineFile, timeline);
  }

  emit({
    ok: true,
    manifestFile,
    timelinePatched: Boolean(timelineFile && !bool(args.noPatch, false)),
    scenes: results.map((scene) => ({
      id: scene.id,
      audioFile: resolveFrom(outDir, scene.audioFile),
      audioDurationMs: scene.audioDurationMs,
    })),
  });
}

runCli(main);
