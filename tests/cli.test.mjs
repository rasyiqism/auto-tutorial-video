import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { parseArgs, bool, num } from '../scripts/lib/cli.mjs';
import { splitNarration, buildCaptions } from '../scripts/lib/captions.mjs';
import { buildSrt } from '../scripts/lib/media.mjs';

test('parseArgs handles flags and values', () => {
  const args = parseArgs(['--flow', 'a.json', '--dry-run', '--scene=one,two', 'positional']);
  assert.equal(args.flow, 'a.json');
  assert.equal(args.dryRun, true);
  assert.equal(args.scene, 'one,two');
  assert.deepEqual(args._, ['positional']);
});

test('bool and num helpers', () => {
  assert.equal(bool('true', false), true);
  assert.equal(bool(undefined, true), true);
  assert.equal(num('42', 0), 42);
});

test('captions split and preserve duration', () => {
  const parts = splitNarration('Halo dunia. Ini kalimat kedua.', 20);
  assert(parts.length >= 2);
  const caps = buildCaptions('Halo dunia. Ini kalimat kedua.', 2000, 20);
  assert.equal(caps[0].startMs, 0);
  assert.equal(caps[caps.length - 1].endMs, 2000);
});

test('SRT builder formats timestamps', () => {
  const srt = buildSrt([{ startMs: 0, endMs: 1234, text: 'Hi' }]);
  assert.match(srt, /00:00:00,000 --> 00:00:01,234/);
});

test('render dry-run supports gif output', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'atv-test-'));
  const timeline = {
    project: 'demo', fps: 30, viewport: { width: 1920, height: 1080 }, totalFrames: 30,
    scenes: [{ id: 'scene-01', title: 'One', mode: 'shots', videoClip: null, shots: [], clipDurationMs: 0, clipFrames: 1, narration: '', audioFile: null, audioDurationMs: 0, effectiveDurationMs: 1000, effectiveFrames: 30, freezeLastFrameMs: 0, startFrame: 0, endFrame: 30, events: [], captions: [] }],
  };
  const timelineFile = path.join(dir, 'timeline.json');
  await (await import('node:fs/promises')).writeFile(timelineFile, JSON.stringify(timeline));
  const result = spawnSync(process.execPath, ['scripts/render.mjs', '--timeline', timelineFile, '--format', 'gif', '--dry-run'], { cwd: process.cwd(), encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr + result.stdout);
  const payload = JSON.parse(result.stdout);
  assert.equal(payload.ok, true);
  assert.equal(payload.format, 'gif');
  assert.match(payload.outputFile, /\.gif$/);
  assert.match(payload.command, /--codec=gif/);
});

test('record dry-run omits plannedShots for video mode', () => {
  const result = spawnSync(process.execPath, ['scripts/record.mjs', '--flow', 'examples/flow.json', '--dry-run'], { cwd: process.cwd(), encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr + result.stdout);
  const payload = JSON.parse(result.stdout);
  assert.equal(payload.ok, true);
  assert.equal('plannedShots' in payload.scenes[0], false);
});

test('sync computes pacing and freeze frames', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'atv-sync-'));
  const recording = {
    project: 'demo', fps: 30, viewport: { width: 1920, height: 1080 },
    scenes: [{ id: 'scene-01', title: 'One', narration: 'Halo', mode: 'video', clipFile: 'scene-01.webm', clipDurationMs: 1000, events: [] }],
  };
  const audio = { scenes: [{ id: 'scene-01', narration: 'Halo dunia', audioFile: 'scene-01.wav', audioDurationMs: 2000 }] };
  const recFile = path.join(dir, 'recording.json');
  const audioFile = path.join(dir, 'audio.json');
  const outFile = path.join(dir, 'timeline.json');
  const fs = await import('node:fs/promises');
  await fs.writeFile(recFile, JSON.stringify(recording));
  await fs.writeFile(audioFile, JSON.stringify(audio));
  const result = spawnSync(process.execPath, ['scripts/sync.mjs', '--recording', recFile, '--audio', audioFile, '--out', outFile], { cwd: process.cwd(), encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr + result.stdout);
  const payload = JSON.parse(result.stdout);
  assert.equal(payload.ok, true);
  const timeline = JSON.parse(await readFile(outFile, 'utf8'));
  const scene = timeline.scenes[0];
  assert.equal(scene.clipDurationMs, 1000);
  assert.equal(scene.effectiveDurationMs, 2400); // 2000 audio + 400 padding
  assert.equal(scene.freezeLastFrameMs, 1400);
  assert.equal(scene.effectiveFrames, 72);
  assert.equal(scene.startFrame, 0);
  assert.equal(scene.endFrame, 72);
});
