import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

export class AudioCache {
  constructor(cacheFilePath) {
    this.cacheFilePath = cacheFilePath;
    this.data = {};
  }

  async load() {
    try {
      const raw = await fs.readFile(this.cacheFilePath, 'utf8');
      this.data = JSON.parse(raw);
    } catch {
      this.data = {};
    }
  }

  async save() {
    await fs.mkdir(path.dirname(this.cacheFilePath), { recursive: true });
    await fs.writeFile(this.cacheFilePath, JSON.stringify(this.data, null, 2), 'utf8');
  }

  computeHash({ text, voiceId, modelId, outputFormat, voiceSettings }) {
    const payload = JSON.stringify({
      text: String(text).trim(),
      voiceId,
      modelId,
      outputFormat,
      voiceSettings
    });
    return crypto.createHash('sha256').update(payload).digest('hex');
  }

  async hasValidOutput(hash, expectedOutputPath) {
    const entry = this.data[hash];
    if (!entry) return false;
    try {
      await fs.access(entry.outputPath);
      // Jika file output target berbeda dari file cache yang sudah ada, salin saja dari cache
      if (path.resolve(entry.outputPath) !== path.resolve(expectedOutputPath)) {
        await fs.mkdir(path.dirname(expectedOutputPath), { recursive: true });
        await fs.copyFile(entry.outputPath, expectedOutputPath);
      }
      return true;
    } catch {
      return false;
    }
  }

  set(hash, { outputPath, voiceId, modelId, chars }) {
    this.data[hash] = {
      outputPath,
      voiceId,
      modelId,
      chars,
      createdAt: new Date().toISOString()
    };
  }
}
