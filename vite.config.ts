import { defineConfig, type Plugin } from 'vite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));

/**
 * Serves (dev/preview) and copies (build) project-root asset folders that other pods
 * drop files into, so /assets/** and /models/** resolve without moving anything into public/.
 * public/ is still served by Vite as usual (e.g. public/models/ -> /models/).
 */
const EXTRA_ROOTS: Record<string, string> = {
  '/assets': path.join(ROOT, 'assets'),
  '/models': path.join(ROOT, 'models'),
};

const MIME: Record<string, string> = {
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.bin': 'application/octet-stream',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ktx2': 'image/ktx2',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.ogg': 'audio/ogg',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.fbx': 'application/octet-stream',
};

function copyDir(src: string, dest: string, overwrite = false): void {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDir(s, d, overwrite);
    else if (entry.isFile() && (overwrite || !fs.existsSync(d))) fs.copyFileSync(s, d);
  }
}

function scanModels(): { files: string[] } {
  const files = new Set<string>();
  const roots: [string, string][] = [
    [path.join(ROOT, 'assets', 'models'), '/assets/models'],
    [path.join(ROOT, 'public', 'models'), '/models'],
    [path.join(ROOT, 'models'), '/models'],
  ];
  const walk = (dir: string, url: string): void => {
    if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      const next = url + '/' + entry.name;
      if (entry.isDirectory()) walk(full, next);
      else if (entry.isFile() && /\.(glb|gltf)$/i.test(entry.name)) files.add(next);
    }
  };
  for (const [dir, url] of roots) walk(dir, url);
  return { files: [...files].sort() };
}

function extraStaticRoots(): Plugin {
  let outDir = path.join(ROOT, 'dist');
  const middleware = (req: { url?: string; method?: string }, res: any, next: () => void) => {
    const url = (req.url ?? '').split('?')[0];
    if (url === '/models-manifest.json') {
      const body = JSON.stringify(scanModels(), null, 2) + '\n';
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Content-Length', String(Buffer.byteLength(body)));
      res.end(req.method === 'HEAD' ? undefined : body);
      return;
    }
    for (const [prefix, dir] of Object.entries(EXTRA_ROOTS)) {
      if (url !== prefix && !url.startsWith(prefix + '/')) continue;
      if (!fs.existsSync(dir)) continue;
      let rel: string;
      try {
        rel = decodeURIComponent(url.slice(prefix.length));
      } catch {
        continue;
      }
      const file = path.normalize(path.join(dir, rel));
      if (!file.startsWith(dir + path.sep)) continue;
      if (!fs.existsSync(file) || !fs.statSync(file).isFile()) continue;
      res.statusCode = 200;
      res.setHeader('Content-Type', MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream');
      res.setHeader('Content-Length', String(fs.statSync(file).size));
      res.setHeader('Cache-Control', 'no-store');
      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      fs.createReadStream(file).pipe(res);
      return;
    }
    next();
  };
  return {
    name: 'moba-extra-static-roots',
    configureServer(server) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    },
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      for (const [prefix, dir] of Object.entries(EXTRA_ROOTS)) {
        copyDir(dir, path.join(outDir, prefix.slice(1)));
      }
      // The authored model manifest and its GLBs must match the current source assets.
      copyDir(path.join(ROOT, 'assets', 'models'), path.join(outDir, 'assets', 'models'), true);
      fs.mkdirSync(outDir, { recursive: true });
      fs.writeFileSync(path.join(outDir, 'models-manifest.json'), JSON.stringify(scanModels(), null, 2) + '\n');
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [extraStaticRoots()],
  server: { host: true, port: 5173 },
  preview: { host: true, port: 4173 },
  build: {
    target: 'es2022',
    outDir: 'dist',
    sourcemap: false,
    chunkSizeWarningLimit: 1500,
  },
});
