export class CliError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'CliError';
    this.code = code;
    this.details = details;
  }
}

export function parseArgs(argv = process.argv.slice(2)) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith('--')) {
      args._.push(token);
      continue;
    }
    const eq = token.indexOf('=');
    const rawKey = eq === -1 ? token.slice(2) : token.slice(2, eq);
    const key = rawKey.replace(/-([a-z])/g, (_, char) => char.toUpperCase());
    if (eq !== -1) {
      args[key] = token.slice(eq + 1);
      continue;
    }
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith('--')) {
      args[key] = next;
      i += 1;
    } else {
      args[key] = true;
    }
  }
  return args;
}

export function bool(value, fallback = false) {
  if (value === undefined) return fallback;
  if (typeof value === 'boolean') return value;
  return ['1', 'true', 'yes', 'on'].includes(String(value).toLowerCase());
}

export function num(value, fallback) {
  if (value === undefined || value === true) return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) throw new CliError('INVALID_ARGUMENT', `Expected a number, got: ${value}`);
  return parsed;
}

export function requireOption(args, name) {
  const value = args[name];
  if (value === undefined || value === true || value === '') {
    throw new CliError('MISSING_ARGUMENT', `Missing required option --${name}`);
  }
  return value;
}

export function emit(data) {
  process.stdout.write(`${JSON.stringify(data, null, 2)}\n`);
}

export function log(message) {
  if (message) process.stderr.write(`${message}\n`);
}

export async function readJson(file, { required = true } = {}) {
  const { readFile } = await import('node:fs/promises');
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch (error) {
    if (!required && error.code === 'ENOENT') return null;
    throw new CliError('INVALID_JSON', `Cannot read JSON from ${file}: ${error.message}`, { file });
  }
}

export async function writeJson(file, data) {
  const { mkdir, writeFile } = await import('node:fs/promises');
  const path = await import('node:path');
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  return file;
}

export async function secureWriteJson(file, data) {
  await writeJson(file, data);
  const { chmod } = await import('node:fs/promises');
  await chmod(file, 0o600).catch(() => {});
}

export function runCli(main) {
  main().catch((error) => {
    if (error instanceof CliError) {
      emit({ ok: false, error: { code: error.code, message: error.message, ...error.details } });
    } else {
      emit({ ok: false, error: { code: 'UNEXPECTED_ERROR', message: error?.message || String(error) } });
    }
    process.exitCode = 1;
  });
}

export async function loadOptionalModule(name, installHint) {
  try {
    return await import(name);
  } catch {
    throw new CliError('DEPENDENCY_MISSING', `Missing dependency "${name}". Install it with: ${installHint}`);
  }
}
