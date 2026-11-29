#!/usr/bin/env node
import path from 'node:path';
import {
  CliError, bool, emit, log, num, parseArgs, readJson, runCli, writeJson,
} from './lib/cli.mjs';
import { abs, exists, rel, resolveFrom } from './lib/paths.mjs';
import { buildCaptions } from './lib/captions.mjs';

const HELP = `Usage: node scripts/sync.mjs --recording <recording.json> --audio <audio.json> [options]

Options:
  --recording        Manifest from record.mjs (video clips and/or shots)
  --audio            Manifest from tts.mjs
  --timeline         Existing timeline.json to preserve metadata (optional)
  --out              Output timeline path (default: timeline.json)
  --padding          Extra ms after audio (default: 400)
  --freeze-min       Minimum freeze duration when audio is longer than video (default: 800)
  --fps              FPS override
  --project          Project name override
  --dry-run          Print the computed timeline without writing it
  --help             Show this message

Output: JSON on stdout, progress on stderr.
`;

function resolveAsset(baseDir, assetFile) {
  if (!assetFile) return null;
  return resolveFrom(baseDir, assetFile);
}

async function main() {
  const args = parseArgs();
  if (args.help) {
    log(HELP);
    emit({ ok: true, help: HELP });
    return;
  }

  const recordingFile = abs(args.recording || 'captures/recording.json');
  const audioFile = args.audio ? abs(args.audio) : null;
  const timelineFile = args.timeline ? abs(args.timeline) : null;
  const outFile = abs(args.out || 'timeline.json');
  const recording = await readJson(recordingFile);
  const audioManifest = audioFile && await exists(audioFile) ? await readJson(audioFile) : null;
  const baseTimeline = timelineFile && await exists(timelineFile) ? await readJson(timelineFile) : null;

  if (!Array.isArray(recording.scenes) || !recording.scenes.length) {
    throw new CliError('NO_SCENES', 'recording.json has no scenes');
  }

  const fps = num(args.fps, recording.fps || baseTimeline?.fps || 30);
  const padding = num(args.padding, 400);
  const freezeMin = num(args.freezeMin, 800);
  const audioById = new Map((audioManifest?.scenes || []).map((scene) => [scene.id, scene]));
  const baseById = new Map((baseTimeline?.scenes || []).map((scene) => [scene.id, scene]));
  const outDir = path.dirname(outFile);

  let cursorFrame = 0;
  const scenes = [];
  for (const recorded of recording.scenes) {
    const audio = audioById.get(recorded.id) || {};
    const base = baseById.get(recorded.id) || {};
    const narration = audio.narration || recorded.narration || base.narration || '';
    const audioDurationMs = Number(audio.audioDurationMs || base.audioDurationMs || 0);
    const rawShots = Array.isArray(recorded.shots) ? recorded.shots : [];
    const mode = recorded.mode || (rawShots.length ? 'shots' : 'video');
    const sourceDurationMs = Number(recorded.clipDurationMs || (mode === 'shots'
      ? rawShots.reduce((sum, shot) => sum + Number(shot.durationMs || 0), 0)
      : 0));
    let effectiveDurationMs = Math.max(sourceDurationMs, audioDurationMs + (audioDurationMs ? padding : 0));
    let freezeLastFrameMs = Math.max(0, effectiveDurationMs - sourceDurationMs);
    if (audioDurationMs && freezeLastFrameMs > 0 && freezeLastFrameMs < freezeMin) {
      freezeLastFrameMs = freezeMin;
      effectiveDurationMs = sourceDurationMs + freezeLastFrameMs;
    }

    const clipDurationMs = sourceDurationMs;
    const clipFrames = Math.max(1, Math.round((clipDurationMs / 1000) * fps));
    const effectiveFrames = Math.max(clipFrames, Math.round((effectiveDurationMs / 1000) * fps));
    const scale = mode === 'shots' && sourceDurationMs > 0 ? effectiveDurationMs / sourceDurationMs : 1;
    const eventLimit = mode === 'shots' ? effectiveDurationMs : clipDurationMs;
    const events = (recorded.events || []).map((event) => ({
      ...event,
      tMs: Math.min(Number(event.tMs || 0) * scale, eventLimit),
      zoom: event.zoom || undefined,
    }));

    let shots = [];
    if (mode === 'shots') {
      const distribute = rawShots.length > 0 && sourceDurationMs <= 0;
      const eachMs = distribute ? effectiveDurationMs / rawShots.length : 0;
      shots = rawShots.map((shot, index) => {
        const file = shot.file ? resolveAsset(path.dirname(recordingFile), shot.file) : null;
        return {
          ...shot,
          file: file ? rel(file, outDir) : null,
          tMs: Math.round(distribute ? index * eachMs : Number(shot.tMs || 0) * scale),
          durationMs: Math.max(1, Math.round(distribute ? eachMs : Number(shot.durationMs || 0) * scale)),
          zoom: shot.zoom || undefined,
        };
      });
    }

    const videoAbs = recorded.clipFile ? resolveAsset(path.dirname(recordingFile), recorded.clipFile) : null;
    const audioAbs = audio.audioFile ? resolveAsset(path.dirname(audioFile || recordingFile), audio.audioFile) : null;

    scenes.push({
      id: recorded.id,
      title: recorded.title || base.title || '',
      mode,
      videoClip: videoAbs ? rel(videoAbs, outDir) : null,
      clipDurationMs,
      clipFrames,
      shots,
      narration,
      audioFile: audioAbs ? rel(audioAbs, outDir) : null,
      audioDurationMs,
      effectiveDurationMs,
      effectiveFrames,
      freezeLastFrameMs,
      startFrame: cursorFrame,
      endFrame: cursorFrame + effectiveFrames,
      events,
      captions: buildCaptions(narration, audioDurationMs || effectiveDurationMs),
    });
    cursorFrame += effectiveFrames;
  }

  const timeline = {
    project: args.project || recording.project || baseTimeline?.project || 'tutorial',
    fps,
    viewport: recording.viewport || baseTimeline?.viewport || { width: 1920, height: 1080 },
    totalFrames: cursorFrame,
    scenes,
  };

  if (bool(args.dryRun, false)) {
    emit({ ok: true, dryRun: true, timeline });
    return;
  }

  await writeJson(outFile, timeline);
  emit({
    ok: true,
    timelineFile: outFile,
    fps,
    totalFrames: timeline.totalFrames,
    scenes: scenes.map((scene) => ({
      id: scene.id,
      mode: scene.mode,
      effectiveDurationMs: scene.effectiveDurationMs,
      freezeLastFrameMs: scene.freezeLastFrameMs,
      shots: scene.shots?.length || 0,
      captions: scene.captions.length,
    })),
  });
}

runCli(main);
