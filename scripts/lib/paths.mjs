import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { access } from 'node:fs/promises';

export const SKILL_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const TEMPLATE_DIR = path.join(SKILL_DIR, 'assets', 'remotion-template');

export function abs(target, base = process.cwd()) {
  return path.isAbsolute(target) ? target : path.resolve(base, target);
}

export function rel(target, from) {
  return path.relative(from, target).split(path.sep).join('/');
}

export function resolveFrom(baseDir, target) {
  return abs(target, baseDir);
}

export async function exists(target) {
  try {
    await access(target);
    return true;
  } catch {
    return false;
  }
}

export function safeName(value) {
  return String(value).replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'asset';
}
