#!/usr/bin/env node
// Bundles src/jarvis-brain into one self-contained index.html at the repo root: three.js, fonts, styles, all inline.
//   npm install && npm run build        npm run watch rebuilds on save
// Without node_modules here, set DEPS to any node_modules folder that has three and esbuild.
import fs from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'src/jarvis-brain');
const FONTS = path.join(ROOT, 'src/fonts');
const OUT = path.join(ROOT, 'index.html');
const DEPS = process.env.DEPS || path.join(ROOT, 'node_modules');
if (!fs.existsSync(path.join(DEPS, 'three'))) {
  console.error('three is not installed. Run npm install first, or set DEPS.');
  process.exit(1);
}
const esbuild = createRequire(path.join(DEPS, 'x.js'))('esbuild');
const face = (family, file, weight) =>
  `@font-face{font-family:'${family}';font-weight:${weight};font-style:normal;font-display:block;src:url(data:font/woff2;base64,${fs.readFileSync(path.join(FONTS, file)).toString('base64')}) format('woff2')}`;

async function build() {
  const t0 = Date.now();
  const js = await esbuild.build({
    entryPoints: [path.join(SRC, 'main.js')],
    bundle: true,
    nodePaths: [DEPS],
    format: 'esm',
    minify: !process.env.DEBUG,
    write: false,
    target: 'es2022',
    legalComments: 'none',
    logLevel: 'warning',
    // GLSL lives in template strings that a JS minifier cannot see into: drop comments and indentation here
    plugins: [
      {
        name: 'glsl',
        setup(b) {
          b.onLoad({filter: /shaders\.js$/}, (a) => ({contents: fs.readFileSync(a.path, 'utf8').replace(/^\s*\/\/.*$/gm, '').replace(/^[ \t]+/gm, ''), loader: 'js'}));
        },
      },
    ],
  });
  const css = await esbuild.transform(fs.readFileSync(path.join(SRC, 'style.css'), 'utf8'), {loader: 'css', minify: true, target: ['chrome111', 'safari16.2']});
  const fonts = [500, 600, 700].map((w) => face('Chakra Petch', `chakra-petch-latin-${w}-normal.woff2`, w));
  fonts.push(face('JetBrains Mono', 'jetbrains-mono-latin-600-normal.woff2', 600));
  const html = fs
    .readFileSync(path.join(SRC, 'index.html'), 'utf8')
    .replace('/*CSS*/', () => `${fonts.join('')}${css.code.trim()}`)
    .replace('/*JS*/', () => js.outputFiles[0].text.trim().replace(/<\/script/g, '<\\/script'));
  fs.writeFileSync(OUT, html);
  console.log(`index.html  ${(html.length / 1024).toFixed(0)} KB  ${Date.now() - t0} ms`);
}
await build();
if (process.argv.includes('--watch')) {
  let t;
  fs.watch(SRC, () => {
    clearTimeout(t);
    t = setTimeout(() => build().catch((e) => console.error(e.message)), 80);
  });
}
