// Copies Monaco's prebuilt files into public/ so the editor loads from our own
// domain instead of a CDN (works offline, no third-party script host).
import { cpSync, existsSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const src = path.join(path.dirname(require.resolve('monaco-editor/package.json')), 'min', 'vs');
const dest = path.join(process.cwd(), 'public', 'monaco', 'vs');
if (existsSync(dest)) rmSync(dest, { recursive: true });
cpSync(src, dest, { recursive: true });
console.log('Monaco copied to public/monaco/vs');
