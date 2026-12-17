#!/usr/bin/env node
/**
 * CLI runner for building signed Android APKs in GitHub Actions or locally.
 * Supports:
 *   - mode=url        : wrap a live Google AI Studio / Cloud Run URL
 *   - mode=app_folder : bundle ZIP or HTML/Vite files placed in ./app-source
 *   - mode=zip_url    : download a ZIP archive from a URL and build it
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { buildApk } = require('../src/apkBuilder');

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const eq = a.indexOf('=');
      if (eq !== -1) {
        out[a.slice(2, eq)] = a.slice(eq + 1);
      } else {
        const key = a.slice(2);
        const next = argv[i + 1];
        if (next && !next.startsWith('--')) {
          out[key] = next;
          i++;
        } else {
          out[key] = 'true';
        }
      }
    }
  }
  return out;
}

function asBool(val, defaultVal = false) {
  if (val === undefined || val === null || val === '') return defaultVal;
  return val === true || String(val).toLowerCase() === 'true' || String(val) === '1';
}

function loadFolderConfig(sourceDir) {
  const cfgPath = path.join(sourceDir, 'apk-config.json');
  if (!fs.existsSync(cfgPath)) return {};
  try {
    return JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  } catch (err) {
    console.warn(`Peringatan: gagal membaca ${cfgPath}: ${err.message}`);
    return {};
  }
}

async function downloadFile(url, destPath) {
  const resp = await fetch(url, { redirect: 'follow' });
  if (!resp.ok) {
    throw new Error(`Gagal mengunduh ZIP dari URL (${resp.status} ${resp.statusText})`);
  }
  const buf = Buffer.from(await resp.arrayBuffer());
  fs.writeFileSync(destPath, buf);
  return destPath;
}

function findCustomIcon(sourceDir) {
  for (const name of ['icon.png', 'icon.jpg', 'icon.jpeg', 'icon.webp']) {
    const p = path.join(sourceDir, name);
    if (fs.existsSync(p)) return p;
  }
  return null;
}

function prepareSourceFromFolder(sourceDir, tempDir) {
  if (!fs.existsSync(sourceDir)) {
    throw new Error(`Folder sumber '${sourceDir}' tidak ditemukan.`);
  }
  const entries = fs
    .readdirSync(sourceDir)
    .filter((f) => !f.startsWith('.') && f !== 'apk-config.json' && f !== 'README.md' && !/^icon\.(png|jpe?g|webp)$/i.test(f));

  // 1. Prefer any uploaded .zip file (newest by mtime if multiple)
  const zipFiles = entries
    .filter((f) => f.toLowerCase().endsWith('.zip'))
    .map((f) => ({ name: f, full: path.join(sourceDir, f), mtime: fs.statSync(path.join(sourceDir, f)).mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime);

  if (zipFiles.length > 0) {
    console.log(`Menggunakan file ZIP: ${zipFiles[0].name}`);
    return { mode: 'zip', zipPath: zipFiles[0].full };
  }

  // 2. Otherwise bundle the files in sourceDir into a temporary zip
  if (entries.length === 0) {
    throw new Error(`Folder '${sourceDir}' kosong. Unggah file .zip atau index.html dari Google AI Studio ke dalam folder tersebut.`);
  }

  const stageDir = path.join(tempDir, 'folder_stage');
  fs.mkdirSync(stageDir, { recursive: true });
  for (const name of entries) {
    fs.cpSync(path.join(sourceDir, name), path.join(stageDir, name), { recursive: true });
  }
  const bundleZip = path.join(tempDir, 'folder-bundle.zip');
  execFileSync('zip', ['-qr', bundleZip, '.'], { cwd: stageDir });
  return { mode: 'zip', zipPath: bundleZip };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const rootDir = path.resolve(__dirname, '..');
  const sourceDir = path.resolve(rootDir, args['source-dir'] || 'app-source');
  const outputDir = path.resolve(rootDir, args['output-dir'] || 'dist-apk');
  const tempDir = path.join(rootDir, 'builds', `cli_tmp_${Date.now()}`);

  fs.mkdirSync(outputDir, { recursive: true });
  fs.mkdirSync(tempDir, { recursive: true });

  const folderCfg = loadFolderConfig(sourceDir);
  const requestedMode = (args.mode || folderCfg.mode || 'app_folder').trim();

  const buildOptions = {
    appName: (args['app-name'] || folderCfg.appName || 'AI Studio App').trim(),
    packageName: (args['package-name'] || folderCfg.packageName || '').trim(),
    versionName: (args['version-name'] || folderCfg.versionName || '1.0.0').trim(),
    versionCode: parseInt(args['version-code'] || folderCfg.versionCode || '1', 10) || 1,
    themeColor: (args['theme-color'] || folderCfg.themeColor || '#0F766E').trim(),
    orientation: (args.orientation || folderCfg.orientation || 'auto').trim(),
    fullscreen: asBool(args.fullscreen, Boolean(folderCfg.fullscreen)),
    enableZoom: asBool(args['enable-zoom'], Boolean(folderCfg.enableZoom)),
    enableCamera: asBool(args['enable-camera'], folderCfg.enableCamera !== false),
    enableMic: asBool(args['enable-mic'], folderCfg.enableMic !== false),
    enableLocation: asBool(args['enable-location'], Boolean(folderCfg.enableLocation)),
    geminiApiKey: (args['gemini-api-key'] || process.env.GEMINI_API_KEY || '').trim(),
    iconPath: findCustomIcon(sourceDir),
  };

  try {
    if (requestedMode === 'url') {
      const targetUrl = (args['target-url'] || folderCfg.targetUrl || '').trim();
      if (!targetUrl) {
        throw new Error('Mode "url" memerlukan parameter --target-url (atau "targetUrl" di app-source/apk-config.json).');
      }
      buildOptions.mode = 'url';
      buildOptions.targetUrl = targetUrl;
    } else if (requestedMode === 'zip_url') {
      const zipUrl = (args['target-url'] || args['zip-url'] || folderCfg.zipUrl || '').trim();
      if (!/^https?:\/\/.+/i.test(zipUrl)) {
        throw new Error('Mode "zip_url" memerlukan tautan unduhan ZIP yang dimulai dengan http:// atau https://.');
      }
      const downloadedZip = path.join(tempDir, 'downloaded-app.zip');
      console.log(`Mengunduh arsip ZIP dari ${zipUrl}...`);
      await downloadFile(zipUrl, downloadedZip);
      buildOptions.mode = 'zip';
      buildOptions.zipPath = downloadedZip;
    } else {
      const prepared = prepareSourceFromFolder(sourceDir, tempDir);
      buildOptions.mode = prepared.mode;
      buildOptions.zipPath = prepared.zipPath;
    }

    const result = await buildApk(buildOptions, (p) => {
      console.log(`[${String(p.percent).padStart(3, ' ')}%] ${p.message}`);
    });

    const outApkPath = path.join(outputDir, result.fileName);
    fs.copyFileSync(result.filePath, outApkPath);

    console.log('\n=== APK BERHASIL DIBANGUN ===');
    console.log(`Nama Aplikasi : ${result.appName}`);
    console.log(`Package ID    : ${result.packageName}`);
    console.log(`Versi         : ${result.versionName} (${result.versionCode})`);
    console.log(`File APK      : ${outApkPath}`);
    console.log(`Ukuran        : ${(result.sizeBytes / 1024).toFixed(1)} KB`);

    // Export outputs for GitHub Actions if GITHUB_OUTPUT is set
    if (process.env.GITHUB_OUTPUT) {
      const lines = [
        `apk_path=${outApkPath}`,
        `apk_name=${result.fileName}`,
        `app_name=${result.appName}`,
        `package_name=${result.packageName}`,
        `version_name=${result.versionName}`,
        `size_kb=${(result.sizeBytes / 1024).toFixed(1)}`,
      ];
      fs.appendFileSync(process.env.GITHUB_OUTPUT, lines.join('\n') + '\n', 'utf8');
    }
  } finally {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {}
  }
}

main().catch((err) => {
  console.error(`\n[ERROR] ${err.message || err}`);
  process.exit(1);
});
