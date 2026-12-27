import fs from 'node:fs/promises';
import path from 'node:path';

function sanitizeFilename(name) {
  return String(name)
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '_')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');
}

/**
 * Parse satu file .txt.
 * Mendukung header opsional di bagian atas file:
 *   @voice: rafandra
 *   @model: eleven_multilingual_v2
 *   @output: episode_01
 *   ---
 *   Isi naskah cerita...
 */
function parseTxtContent(raw, filePath, defaults) {
  const baseName = path.basename(filePath, path.extname(filePath));
  const lines = raw.replace(/^\uFEFF/, '').split(/\r?\n/);

  let voice = defaults.defaultVoice;
  let model = defaults.defaultModel;
  let outputName = baseName;

  let bodyStartIdx = 0;
  let foundHeader = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (line === '---' && foundHeader) {
      bodyStartIdx = i + 1;
      break;
    }
    const match = line.match(/^@(voice|model|output)\s*:\s*(.+)$/i);
    if (match) {
      foundHeader = true;
      const key = match[1].toLowerCase();
      const val = match[2].trim();
      if (key === 'voice' && val) voice = val;
      if (key === 'model' && val) model = val;
      if (key === 'output' && val) outputName = val;
      bodyStartIdx = i + 1;
      continue;
    }
    if (line === '' && foundHeader) {
      bodyStartIdx = i + 1;
      continue;
    }
    break;
  }

  const text = lines.slice(bodyStartIdx).join('\n').trim();
  if (!text) return [];

  return [
    {
      sourceFile: filePath,
      id: sanitizeFilename(outputName),
      voice,
      model,
      text
    }
  ];
}

/**
 * Parse satu file .json berisi array of objects:
 * [
 *   { "id": "ep01", "voice": "rafandra", "model": "eleven_flash_v2_5", "text": "Halo..." }
 * ]
 */
function parseJsonContent(raw, filePath, defaults) {
  const baseName = path.basename(filePath, path.extname(filePath));
  const parsed = JSON.parse(raw.replace(/^\uFEFF/, ''));
  const items = Array.isArray(parsed) ? parsed : [parsed];

  return items
    .map((item, idx) => {
      const text = String(item.text || '').trim();
      if (!text) return null;
      const rawId = item.id || item.output || `${baseName}_${String(idx + 1).padStart(2, '0')}`;
      return {
        sourceFile: filePath,
        id: sanitizeFilename(rawId),
        voice: item.voice || defaults.defaultVoice,
        model: item.model || defaults.defaultModel,
        text
      };
    })
    .filter(Boolean);
}

/**
 * Muat semua pekerjaan (jobs) dari folder scripts/ atau satu file tertentu.
 */
export async function loadScriptJobs(targetPath, defaults) {
  const stat = await fs.stat(targetPath);
  const files = [];

  if (stat.isFile()) {
    files.push(targetPath);
  } else {
    const entries = await fs.readdir(targetPath, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const ext = path.extname(entry.name).toLowerCase();
      if (ext === '.txt' || ext === '.json') {
        if (entry.name.toLowerCase() === 'readme.txt') continue;
        files.push(path.join(targetPath, entry.name));
      }
    }
    files.sort((a, b) => a.localeCompare(b));
  }

  const jobs = [];
  for (const filePath of files) {
    const ext = path.extname(filePath).toLowerCase();
    const raw = await fs.readFile(filePath, 'utf8');
    if (ext === '.txt') {
      jobs.push(...parseTxtContent(raw, filePath, defaults));
    } else if (ext === '.json') {
      jobs.push(...parseJsonContent(raw, filePath, defaults));
    }
  }

  return jobs;
}
