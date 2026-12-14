#!/usr/bin/env node
import path from 'node:path';
import { rm } from 'node:fs/promises';
import {
  CliError, bool, emit, log, num, parseArgs, readJson, runCli, writeJson, loadOptionalModule,
} from './lib/cli.mjs';
import { abs, exists, rel, resolveFrom, safeName } from './lib/paths.mjs';
import { installRedaction } from './lib/redaction.mjs';
import { probeDurationMs } from './lib/media.mjs';

const HELP = `Usage: node scripts/record.mjs --flow <flow.json> [options]

Options:
  --flow             Flow JSON with url + scenes[].steps
  --mode             video | shots (default: flow.mode or video)
  --state            Playwright storage state from auth.mjs (default: .auth/state.json)
  --out-dir          Capture output directory (default: captures)
  --scene            Record only this scene id (repeatable as comma-separated list)
  --shot-duration-ms Default duration per screenshot in shots mode (default: 2200)
  --redact           Redaction rules JSON {selectors:[], patterns:[]}
  --headed           Show the browser window (default: headless)
  --settle-ms        Extra wait after the last step (default: 500)
  --timeout          Default action timeout in ms (default: 15000)
  --dry-run          Validate the flow and print the plan without launching a browser
  --help             Show this message

Shots mode captures full-viewport PNGs instead of WebM. Use a "screenshot" step or
"capture": true on any step. Optional keys: name, label, focusSelector, motion,
zoom, durationMs. The UI remains pixel-identical; Remotion adds the motion later.

Output: JSON on stdout, progress on stderr.
`;

function isLoginUrl(url, patterns) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  return patterns.some((pattern) => {
    if (pattern.startsWith('^')) {
      try {
        return new RegExp(pattern).test(parsed.href);
      } catch {
        return false;
      }
    }
    return parsed.pathname.toLowerCase().includes(String(pattern).toLowerCase());
  });
}

function point(box) {
  if (!box) return { x: null, y: null, bbox: null };
  return {
    x: Math.round(box.x + box.width / 2),
    y: Math.round(box.y + box.height / 2),
    bbox: {
      x: Math.round(box.x),
      y: Math.round(box.y),
      width: Math.round(box.width),
      height: Math.round(box.height),
    },
  };
}

function normalizeMode(value) {
  const mode = String(value || 'video').toLowerCase();
  if (['shot', 'shots', 'screenshot', 'screenshots'].includes(mode)) return 'shots';
  if (['video', 'videos', 'raw'].includes(mode)) return 'video';
  throw new CliError('INVALID_ARGUMENT', `Unsupported capture mode: ${value}`);
}

async function captureShot(page, step, ctx, options, sourceEvent) {
  const index = ctx.shots.length + 1;
  const raw = step.name || step.id || (step.selector ? String(step.selector).replace(/[^a-zA-Z0-9]+/g, '-') : `shot-${index}`);
  const base = `${safeName(ctx.sceneId)}-${safeName(raw).slice(0, 64) || `shot-${index}`}`;
  let name = base;
  let suffix = 2;
  while (options.usedShotNames.has(name) || await exists(path.join(options.outDir, `${name}.png`))) {
    name = `${base}-${suffix}`;
    suffix += 1;
  }
  options.usedShotNames.add(name);

  const file = path.join(options.outDir, `${name}.png`);
  await page.screenshot({ path: file, animations: 'disabled', caret: 'hide' });

  const focusSelector = step.focusSelector
    || (step.type === 'screenshot' ? step.selector : null)
    || (step.selector === sourceEvent?.selector ? step.selector : null);
  let box = null;
  if (focusSelector) {
    const locator = page.locator(focusSelector);
    if (step.waitVisible !== false) await locator.waitFor({ state: 'visible', timeout: step.timeout || options.timeout });
    box = await locator.boundingBox();
  }
  const focused = point(box);
  const explicitZoom = step.zoom === null ? null : step.zoom;
  const zoom = explicitZoom !== undefined
    ? explicitZoom
    : sourceEvent?.zoom || (box ? { scale: 1.35, durationMs: 900 } : null);
  const durationMs = num(step.durationMs, options.shotDurationMs);
  const shot = {
    name: raw,
    label: step.label || ctx.sceneTitle || '',
    file: rel(file, options.outDir),
    tMs: ctx.logicalMs,
    durationMs,
    motion: step.motion || (zoom ? 'zoom' : 'none'),
    ...focused,
    zoom: zoom || undefined,
  };
  ctx.shots.push(shot);
  ctx.logicalMs += durationMs;
  return { type: 'screenshot', tMs: shot.tMs, name: raw, ...focused, zoom: shot.zoom };
}

function normalizeFlow(flow) {
  if (!flow || typeof flow !== 'object') throw new CliError('INVALID_FLOW', 'Flow JSON must be an object');
  if (!flow.url && !flow.scenes?.length) throw new CliError('INVALID_FLOW', 'Flow needs a top-level url or scenes with startUrl');
  const scenes = Array.isArray(flow.scenes) && flow.scenes.length
    ? flow.scenes
    : [{ id: 'scene-01', title: 'Walkthrough', steps: flow.steps || [] }];
  return scenes.map((scene, index) => ({
    ...scene,
    id: scene.id || `scene-${String(index + 1).padStart(2, '0')}`,
    steps: Array.isArray(scene.steps) ? scene.steps : [],
  }));
}

async function resolveLocator(page, step, timeout) {
  if (!step.selector) throw new CliError('INVALID_STEP', `Step "${step.type}" requires a selector`);
  const locator = page.locator(step.selector);
  if (step.waitVisible !== false) {
    await locator.waitFor({ state: 'visible', timeout: step.timeout || timeout });
  }
  return locator;
}

async function runStep(page, step, ctx) {
  const { timeout, started } = ctx;
  const tMs = () => Date.now() - started;
  const type = step.type;

  if (type === 'navigate') {
    if (!step.url) throw new CliError('INVALID_STEP', 'navigate requires a url');
    await page.goto(step.url, { waitUntil: step.waitUntil || ctx.waitUntil, timeout: step.timeout || timeout });
    return { type, tMs: tMs(), url: page.url() };
  }

  if (type === 'click') {
    const locator = await resolveLocator(page, step, timeout);
    const box = await locator.boundingBox();
    if (step.position) await locator.click({ position: step.position });
    else await locator.click();
    return {
      type,
      tMs: tMs(),
      selector: step.selector,
      ...point(box),
      zoom: step.zoom || { scale: 1.6, durationMs: 700 },
    };
  }

  if (type === 'type') {
    const locator = await resolveLocator(page, step, timeout);
    const box = await locator.boundingBox();
    if (step.clear === false) await locator.pressSequentially(String(step.text || ''), { delay: step.delay || 0 });
    else await locator.fill(String(step.text || ''));
    return { type, tMs: tMs(), selector: step.selector, text: step.text || '', ...point(box) };
  }

  if (type === 'scroll') {
    const deltaY = Number(step.deltaY || 0);
    let box = null;
    if (step.selector) {
      const locator = await resolveLocator(page, step, timeout);
      box = await locator.boundingBox();
      await locator.evaluate((element, amount) => element.scrollBy(0, amount), deltaY);
    } else {
      await page.mouse.wheel(Number(step.deltaX || 0), deltaY);
    }
    return { type, tMs: tMs(), deltaY, ...point(box) };
  }

  if (type === 'wait') {
    if (step.selector) await resolveLocator(page, step, timeout);
    else await page.waitForTimeout(Number(step.ms || 300));
    return { type, tMs: tMs(), ms: step.ms || null, selector: step.selector || null };
  }

  if (type === 'press') {
    await page.keyboard.press(step.key);
    return { type, tMs: tMs(), key: step.key };
  }

  if (type === 'select') {
    const locator = await resolveLocator(page, step, timeout);
    await locator.selectOption(step.value);
    return { type, tMs: tMs(), selector: step.selector, value: step.value, ...point(await locator.boundingBox()) };
  }

  if (type === 'screenshot') {
    throw new CliError('INVALID_STEP', 'The screenshot step requires capture mode "shots": --mode shots');
  }

  if (type === 'assert') {
    if (step.urlIncludes && !page.url().includes(step.urlIncludes)) {
      throw new CliError('ASSERTION_FAILED', `URL does not include "${step.urlIncludes}": ${page.url()}`);
    }
    if (step.selector) await resolveLocator(page, step, timeout);
    return { type, tMs: tMs(), url: page.url() };
  }

  throw new CliError('UNKNOWN_STEP', `Unsupported step type: ${type}`);
}

async function recordScene(browser, scene, options, flow) {
  const started = Date.now();
  log(`Recording ${scene.id}: ${scene.title || ''}`);
  const videoDir = path.join(options.outDir, '.tmp-video');
  const contextOptions = {
    viewport: options.viewport,
    recordVideo: { dir: videoDir, size: options.viewport },
    actionTimeout: options.timeout,
  };
  if (await exists(options.stateFile)) contextOptions.storageState = options.stateFile;
  const context = await browser.newContext(contextOptions);
  if (options.redaction) await context.addInitScript(installRedaction, options.redaction);
  const page = await context.newPage();
  const events = [];
  const ctx = { timeout: options.timeout, started, waitUntil: flow.waitUntil || 'networkidle' };

  try {
    const startUrl = scene.startUrl || flow.url;
    await page.goto(startUrl, { waitUntil: ctx.waitUntil, timeout: options.timeout });
    events.push({ type: 'navigate', tMs: Date.now() - started, url: page.url() });

    if (isLoginUrl(page.url(), options.loginPatterns)) {
      throw new CliError('AUTH_EXPIRED', 'Session expired: redirected to a login page. Run scripts/auth.mjs again.');
    }

    for (const step of scene.steps) {
      events.push(await runStep(page, step, ctx));
      if (isLoginUrl(page.url(), options.loginPatterns)) {
        throw new CliError('AUTH_EXPIRED', 'Session expired during recording. Run scripts/auth.mjs again.');
      }
    }

    await page.waitForTimeout(options.settleMs);
    const clipFile = abs(path.join(options.outDir, `${scene.id}.webm`));
    const video = page.video();
    await page.close();
    if (video) await video.saveAs(clipFile);
    await context.close();
    await rm(videoDir, { recursive: true, force: true }).catch(() => {});

    const measured = await probeDurationMs(clipFile);
    const clipDurationMs = measured || (Date.now() - started);
    return {
      id: scene.id,
      title: scene.title || '',
      narration: scene.narration || '',
      mode: 'video',
      clipFile: rel(clipFile, options.outDir),
      clipDurationMs,
      events,
    };
  } catch (error) {
    await context.close().catch(() => {});
    await rm(path.join(options.outDir, '.tmp-video'), { recursive: true, force: true }).catch(() => {});
    throw error;
  }
}

async function recordShotScene(browser, scene, options, flow) {
  log(`Capturing shots ${scene.id}: ${scene.title || ''}`);
  const contextOptions = { viewport: options.viewport, actionTimeout: options.timeout };
  if (await exists(options.stateFile)) contextOptions.storageState = options.stateFile;
  const context = await browser.newContext(contextOptions);
  if (options.redaction) await context.addInitScript(installRedaction, options.redaction);
  const page = await context.newPage();
  const events = [];
  const ctx = {
    timeout: options.timeout,
    started: Date.now(),
    waitUntil: flow.waitUntil || 'networkidle',
    shotDurationMs: num(scene.shotDurationMs, options.shotDurationMs),
    logicalMs: 0,
    shots: [],
    sceneId: scene.id,
    sceneTitle: scene.title || '',
  };

  try {
    const startUrl = scene.startUrl || flow.url;
    await page.goto(startUrl, { waitUntil: ctx.waitUntil, timeout: options.timeout });
    if (isLoginUrl(page.url(), options.loginPatterns)) {
      throw new CliError('AUTH_EXPIRED', 'Session expired: redirected to a login page. Run scripts/auth.mjs again.');
    }

    for (const step of scene.steps) {
      if (step.type === 'screenshot') {
        events.push(await captureShot(page, step, ctx, { ...options, shotDurationMs: ctx.shotDurationMs }, null));
        continue;
      }

      const event = await runStep(page, step, ctx);
      event.tMs = ctx.logicalMs;
      events.push(event);
      if (isLoginUrl(page.url(), options.loginPatterns)) {
        throw new CliError('AUTH_EXPIRED', 'Session expired during capture. Run scripts/auth.mjs again.');
      }

      if (step.type === 'wait') ctx.logicalMs += num(step.ms, 300);
      if (step.holdMs) ctx.logicalMs += num(step.holdMs, 0);

      if (step.capture) {
        events.push(await captureShot(page, step, ctx, { ...options, shotDurationMs: ctx.shotDurationMs }, event));
      }
    }

    if (!ctx.shots.length) {
      events.push(await captureShot(
        page,
        { name: 'frame', label: scene.title || '', durationMs: ctx.shotDurationMs },
        ctx,
        { ...options, shotDurationMs: ctx.shotDurationMs },
        null,
      ));
    }

    await context.close();
    return {
      id: scene.id,
      title: scene.title || '',
      narration: scene.narration || '',
      mode: 'shots',
      clipFile: null,
      clipDurationMs: ctx.logicalMs,
      shots: ctx.shots,
      events,
    };
  } catch (error) {
    await context.close().catch(() => {});
    throw error;
  }
}

async function main() {
  const args = parseArgs();
  if (args.help) {
    log(HELP);
    emit({ ok: true, help: HELP });
    return;
  }

  const flowFile = abs(args.flow || 'flow.json');
  const flow = await readJson(flowFile);
  const scenes = normalizeFlow(flow);
  const outDir = abs(args.outDir || 'captures');
  const viewportInput = args.viewport || flow.viewport || '1920x1080';
  let width;
  let height;
  if (typeof viewportInput === 'object' && viewportInput.width && viewportInput.height) {
    ({ width, height } = viewportInput);
  } else {
    [width, height] = String(viewportInput).split('x').map(Number);
  }
  if (!width || !height) throw new CliError('INVALID_ARGUMENT', `--viewport must look like 1920x1080, got ${JSON.stringify(viewportInput)}`);
  const only = args.scene ? String(args.scene).split(',') : null;
  const selected = only ? scenes.filter((scene) => only.includes(scene.id)) : scenes;
  if (!selected.length) throw new CliError('NO_SCENES', `No scenes matched: ${only?.join(', ')}`);
  const requestedMode = args.mode ? normalizeMode(args.mode) : null;
  const mode = requestedMode || normalizeMode(flow.mode || 'video');

  const options = {
    outDir,
    viewport: { width, height },
    stateFile: abs(args.state || '.auth/state.json'),
    timeout: num(args.timeout, 15000),
    settleMs: num(args.settleMs, 500),
    shotDurationMs: num(args.shotDurationMs, flow.shotDurationMs || 2200),
    headless: !bool(args.headed, false),
    loginPatterns: flow.loginPatterns || ['/login', '/signin', '/sign-in', '/auth/', '/sso'],
    redaction: null,
    usedShotNames: new Set(),
    mode,
  };

  if (flow.redaction) options.redaction = flow.redaction;
  if (args.redact) options.redaction = await readJson(abs(args.redact));

  const manifestFile = path.join(outDir, 'recording.json');
  const existing = (await exists(manifestFile)) ? await readJson(manifestFile) : null;

  if (bool(args.dryRun, false)) {
    emit({
      ok: true,
      dryRun: true,
      flowFile,
      viewport: options.viewport,
      stateFile: options.stateFile,
      stateFound: await exists(options.stateFile),
      redaction: Boolean(options.redaction),
      mode,
      shotDurationMs: options.shotDurationMs,
      scenes: selected.map((scene) => {
        const sceneMode = normalizeMode(scene.mode || mode);
        const plannedShots = Math.max(1, scene.steps.filter((step) => step.type === 'screenshot' || step.capture).length);
        return {
          id: scene.id,
          title: scene.title || '',
          steps: scene.steps.length,
          mode: sceneMode,
          ...(sceneMode === 'shots' ? { plannedShots } : {}),
        };
      }),
    });
    return;
  }

  const { chromium } = await loadOptionalModule('playwright', 'npm install playwright && npx playwright install chromium');
  const browser = await chromium.launch({
    headless: options.headless,
    args: ['--disable-blink-features=AutomationControlled'],
  });

  let recorded;
  try {
    recorded = [];
    for (const scene of selected) {
      const sceneMode = normalizeMode(scene.mode || mode);
      recorded.push(sceneMode === 'shots'
        ? await recordShotScene(browser, scene, options, flow)
        : await recordScene(browser, scene, options, flow));
    }
  } finally {
    await browser.close();
  }

  const byId = new Map((existing?.scenes || []).map((scene) => [scene.id, scene]));
  for (const scene of recorded) byId.set(scene.id, scene);
  const order = (existing?.scenes || scenes).map((scene) => scene.id);
  for (const scene of recorded) if (!order.includes(scene.id)) order.push(scene.id);

  const manifest = {
    project: flow.project || existing?.project || path.basename(path.dirname(flowFile)),
    fps: flow.fps || existing?.fps || 30,
    viewport: options.viewport,
    createdAt: new Date().toISOString(),
    scenes: order.map((id) => byId.get(id)).filter(Boolean),
  };
  await writeJson(manifestFile, manifest);

  emit({
    ok: true,
    manifestFile,
    mode,
    scenes: manifest.scenes.map((scene) => ({
      id: scene.id,
      mode: scene.mode || 'video',
      clipFile: scene.clipFile ? resolveFrom(outDir, scene.clipFile) : null,
      clipDurationMs: scene.clipDurationMs,
      shots: scene.shots?.length || 0,
      events: scene.events.length,
    })),
  });
}

runCli(main);
