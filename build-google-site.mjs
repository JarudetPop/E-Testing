import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const root = process.cwd();
const dataDir = path.join(root, 'data');
const outDir = path.join(root, 'dist');
const outFile = path.join(outDir, 'etest-google-site.html');

const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const files = fs.readdirSync(dataDir).filter(f => f.endsWith('.json')).sort();

const embedded = {};
let rawTotal = 0;
let gzTotal = 0;

for (const file of files) {
  const buf = fs.readFileSync(path.join(dataDir, file));
  const gz = zlib.gzipSync(buf, { level: 9 });
  embedded[`data/${file}`] = gz.toString('base64');
  rawTotal += buf.length;
  gzTotal += gz.length;
}

const loaderScript = `<script>
(function () {
  const EMBEDDED_GZ = ${JSON.stringify(embedded)};
  const origFetch = window.fetch.bind(window);
  async function gunzipBase64(b64) {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const ds = new DecompressionStream('gzip');
    const stream = new Blob([bytes]).stream().pipeThrough(ds);
    return await new Response(stream).text();
  }
  window.fetch = async function (input, init) {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    const key = url.replace(/^\\.\\//, '');
    if (Object.prototype.hasOwnProperty.call(EMBEDDED_GZ, key)) {
      const text = await gunzipBase64(EMBEDDED_GZ[key]);
      return new Response(text, {
        status: 200,
        headers: { 'Content-Type': 'application/json; charset=utf-8' }
      });
    }
    return origFetch(input, init);
  };
})();
</script>`;

const headCloseIdx = html.indexOf('</head>');
if (headCloseIdx === -1) {
  throw new Error('Could not find </head> in index.html');
}

const bundled = html.slice(0, headCloseIdx) + loaderScript + '\n' + html.slice(headCloseIdx);
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(outFile, bundled, 'utf8');

const cdnBase = 'https://cdn.jsdelivr.net/gh/JarudetPop/E-Testing@main/data/';
const canvasOutFile = path.join(outDir, 'etest-gemini-canvas.html');
const canvasLoader = `<script>
(function () {
  const CDN_BASE = ${JSON.stringify(cdnBase)};
  const origFetch = window.fetch.bind(window);
  window.fetch = function (input, init) {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    const m = url.match(/^(?:\\.\\/)?data\\/(.+\\.json)$/);
    if (m) return origFetch(CDN_BASE + m[1], init);
    return origFetch(input, init);
  };
})();
</script>`;
const canvasBundled = html.slice(0, headCloseIdx) + canvasLoader + '\n' + html.slice(headCloseIdx);
fs.writeFileSync(canvasOutFile, canvasBundled, 'utf8');

console.log(JSON.stringify({
  outFile,
  canvasOutFile,
  filesBundled: files.length,
  rawJsonBytes: rawTotal,
  gzipBytes: gzTotal,
  outputHtmlBytes: Buffer.byteLength(bundled, 'utf8'),
  canvasHtmlBytes: Buffer.byteLength(canvasBundled, 'utf8')
}, null, 2));
