/**
 * The `.dgm` corpus the test loops run over. A loop over an empty listing
 * registers no tests and passes, so the listing throws instead: a missing
 * or empty `dgm/` fails the test file that asked for it.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

/** The repository's `dgm/` folder. */
export const DGM_DIR = resolve(__dirname, '../../dgm');

/** File names of the `.dgm` files in `dir`; throws when there are none. */
export function corpusFiles(dir: string = DGM_DIR): string[] {
  const files = readdirSync(dir).filter((f) => f.endsWith('.dgm'));
  if (files.length === 0) throw new Error(`No .dgm fixtures in ${dir}: the corpus tests would pass without testing anything`);
  return files;
}

/** The text of the corpus file `name`. */
export function readCorpus(name: string, dir: string = DGM_DIR): string {
  return readFileSync(join(dir, name), 'utf8');
}
