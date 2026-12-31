import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export function localNodeBin(packageName, name = packageName) {
  const directory = join(process.cwd(), 'node_modules', packageName);
  try {
    const manifest = JSON.parse(
      readFileSync(join(directory, 'package.json'), 'utf8'),
    );
    const bin =
      typeof manifest.bin === 'string' ? manifest.bin : manifest.bin?.[name];
    if (typeof bin !== 'string' || !bin) return null;
    const path = join(directory, bin);
    return existsSync(path) ? path : null;
  } catch {
    return null;
  }
}
