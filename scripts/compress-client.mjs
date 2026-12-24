import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { brotliCompress, constants, gzip } from 'node:zlib';

// The server sends these copies itself, so phones that reach it without a
// compressing reverse proxy still download the smaller files. Only hashed assets
// are covered: they never change, and fonts and images are already compressed.
const directory = process.argv[2] ?? 'dist/client/assets';
const brotli = promisify(brotliCompress);
const zip = promisify(gzip);
let before = 0;
let after = 0;
await Promise.all(
  (await readdir(directory))
    .filter((name) => /\.(?:js|css)$/.test(name))
    .map(async (name) => {
      const path = join(directory, name);
      const source = await readFile(path);
      const [br, gz] = await Promise.all([
        brotli(source, {
          params: {
            [constants.BROTLI_PARAM_QUALITY]: constants.BROTLI_MAX_QUALITY,
            [constants.BROTLI_PARAM_SIZE_HINT]: source.length,
          },
        }),
        zip(source, { level: 9 }),
      ]);
      await Promise.all([writeFile(`${path}.br`, br), writeFile(`${path}.gz`, gz)]);
      before += source.length;
      after += br.length;
    }),
);
console.info(
  `Compressed scripts and styles: ${Math.round(before / 1024)} KB to ${Math.round(after / 1024)} KB`,
);
