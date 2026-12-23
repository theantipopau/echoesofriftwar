#!/usr/bin/env node
import { readdir, stat, realpath } from 'node:fs/promises';
import { resolve, relative, extname, join, sep } from 'node:path';

const preview = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif']);
const extra = new Set(['.avif', '.bmp', '.tif', '.tiff', '.svg', '.heic', '.heif', '.exr', '.hdr', '.tga']);
const skipDirs = new Set(['.git', 'node_modules']);

function parse(args) {
  if (args.length === 1 && ['--help', '-h'].includes(args[0])) return null;
  if (args.length === 0) return process.env.RIFTWAR_REF_DIR || 'docs/ref_images';
  if (args.length === 2 && args[0] === '--root' && args[1].trim() && !args[1].startsWith('--')) return args[1];
  throw new Error('Usage: node reference-inventory.mjs [--root <directory>]');
}

async function listImages(rootPath) {
  const root = await realpath(resolve(rootPath));
  if (!(await stat(root)).isDirectory()) throw new Error(`Not a directory: ${root}`);
  const dirs = [root];
  const files = [];
  const warnings = [];
  let symbolicLinksSkipped = 0;
  const portablePath = (p) => relative(root, p).split(sep).join('/');
  while (dirs.length) {
    const dir = dirs.pop();
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch (e) {
      if (dir === root) throw e;
      warnings.push({ relativePath: portablePath(dir), error: e.code || 'READ_ERROR' });
      continue;
    }
    for (const entry of entries) {
      const p = join(dir, entry.name);
      if (entry.isSymbolicLink()) { symbolicLinksSkipped++; continue; }
      if (entry.isDirectory()) {
        if (!skipDirs.has(entry.name.toLowerCase())) dirs.push(p);
        continue;
      }
      const ext = extname(entry.name).toLowerCase();
      if (!entry.isFile() || (!preview.has(ext) && !extra.has(ext))) continue;
      try {
        const meta = await stat(p);
        files.push({ relativePath: portablePath(p), bytes: meta.size, extension: ext,
          previewHint: preview.has(ext) ? 'try-viewer' : 'check-format-support' });
      } catch (e) {
        warnings.push({ relativePath: portablePath(p), error: e.code || 'STAT_ERROR' });
      }
    }
  }
  const order = (a, b) => a.relativePath < b.relativePath ? -1 : a.relativePath > b.relativePath ? 1 : 0;
  files.sort(order); warnings.sort(order);
  return { schemaVersion: 1, root, imageFileCount: files.length, symbolicLinksSkipped, files, warnings };
}

try {
  const rootPath = parse(process.argv.slice(2));
  if (rootPath === null) {
    console.log('Usage: node reference-inventory.mjs [--root <directory>]');
    console.log('Default: RIFTWAR_REF_DIR, then docs/ref_images in the working directory.');
  } else {
    const result = await listImages(rootPath);
    console.log(JSON.stringify(result, null, 2));
    if (result.imageFileCount === 0) {
      console.error('No recognised image files. Verify the folder or supported formats.');
      process.exitCode = 2;
    } else if (result.warnings.length) {
      console.error('Partial inventory. Inspect warnings before relying on the list.');
      process.exitCode = 3;
    }
  }
} catch (e) {
  console.error(`Reference inventory: ${e.message}`);
  process.exitCode = 1;
}
