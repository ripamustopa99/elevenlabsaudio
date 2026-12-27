import fs from 'node:fs/promises';
import path from 'node:path';

const BASE_URL = 'https://api.elevenlabs.io/v1';

/**
 * Muat variabel lingkungan dari file .env tanpa dependency tambahan.
 */
export async function loadEnv(envPath) {
  try {
    const raw = await fs.readFile(envPath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx === -1) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      let value = trimmed.slice(eqIdx + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      if (!process.env[key]) {
        process.env[key] = value;
      }
    }
  } catch {
    // Abaikan jika .env belum dibuat; akan divalidasi saat cek API key
  }
}

export class ElevenLabsError extends Error {
  constructor(message, { status = 0, code = 'UNKNOWN', actionUrl = null, detail = null } = {}) {
    super(message);
    this.name = 'ElevenLabsError';
    this.status = status;
    this.code = code;
    this.actionUrl = actionUrl;
    this.detail = detail;
  }
}

export class ElevenLabsClient {
  constructor(apiKey) {
    if (!apiKey || apiKey.includes('ISI_API_KEY')) {
      throw new ElevenLabsError(
        'API Key ElevenLabs belum diisi. Salin .env.example menjadi .env lalu masukkan ELEVENLABS_API_KEY Anda.',
        {
          code: 'MISSING_API_KEY',
          actionUrl: 'https://elevenlabs.io/app/settings/api-keys'
        }
      );
    }
    this.apiKey = apiKey.trim();
  }

  async _request(endpoint, options = {}) {
    const url = `${BASE_URL}${endpoint}`;
    const headers = {
      'xi-api-key': this.apiKey,
      ...(options.headers || {})
    };

    let response;
    try {
      response = await fetch(url, { ...options, headers });
    } catch (err) {
      throw new ElevenLabsError(`Gagal terhubung ke server ElevenLabs: ${err.message}`, {
        code: 'NETWORK_ERROR'
      });
    }

    if (!response.ok) {
      let bodyText = '';
      let detail = null;
      try {
        bodyText = await response.text();
        const parsed = JSON.parse(bodyText);
        detail = parsed.detail || parsed;
      } catch {
        detail = bodyText;
      }

      const detailMsg =
        typeof detail === 'object' && detail !== null
          ? detail.message || JSON.stringify(detail)
          : String(detail || response.statusText);
      const detailStatus =
        typeof detail === 'object' && detail !== null ? detail.status || '' : '';

      if (response.status === 401) {
        throw new ElevenLabsError(`API Key tidak valid atau ditolak: ${detailMsg}`, {
          status: 401,
          code: 'AUTH_ERROR',
          actionUrl: 'https://elevenlabs.io/app/settings/api-keys',
          detail
        });
      }

      if (
        response.status === 402 ||
        detailStatus === 'quota_exceeded' ||
        detailMsg.toLowerCase().includes('quota') ||
        detailMsg.toLowerCase().includes('credit')
      ) {
        throw new ElevenLabsError(`Kuota / kredit ElevenLabs habis: ${detailMsg}`, {
          status: response.status,
          code: 'QUOTA_EXCEEDED',
          actionUrl: 'https://elevenlabs.io/app/subscription',
          detail
        });
      }

      if (response.status === 429) {
        throw new ElevenLabsError(`Terlalu banyak permintaan (Rate Limit 429): ${detailMsg}`, {
          status: 429,
          code: 'RATE_LIMITED',
          detail
        });
      }

      throw new ElevenLabsError(`Error API ElevenLabs (${response.status}): ${detailMsg}`, {
        status: response.status,
        code: 'API_ERROR',
        detail
      });
    }

    return response;
  }

  /**
   * Ambil informasi kuota & langganan akun saat ini.
   */
  async getSubscription() {
    const res = await this._request('/user/subscription');
    const data = await res.json();
    const used = Number(data.character_count ?? 0);
    const limit = Number(data.character_limit ?? 0);
    const remaining = Math.max(0, limit - used);
    const nextResetUnix = data.next_character_count_reset_unix;
    return {
      tier: data.tier || 'unknown',
      status: data.status || 'unknown',
      used,
      limit,
      remaining,
      nextResetDate: nextResetUnix ? new Date(nextResetUnix * 1000).toLocaleString('id-ID') : '-'
    };
  }

  /**
   * Ambil semua daftar suara yang tersedia di akun (termasuk suara dari Voice Library yang sudah ditambahkan).
   */
  async listVoices() {
    const res = await this._request('/voices');
    const data = await res.json();
    return (data.voices || []).map((v) => ({
      voice_id: v.voice_id,
      name: v.name,
      category: v.category || '-',
      labels: v.labels || {}
    }));
  }

  /**
   * Resolve nama suara dinamis -> voice_id.
   * Urutan pencarian:
   * 1. Cek langsung di config.voices (case-insensitive)
   * 2. Jika terlihat seperti voice_id langsung (alphanumeric panjang 16-32), pakai langsung
   * 3. Cari otomatis berdasarkan nama di daftar suara akun ElevenLabs
   */
  async resolveVoiceId(voiceNameOrId, configVoices = {}) {
    const target = String(voiceNameOrId || '').trim();
    if (!target) {
      throw new ElevenLabsError('Nama suara (voice) kosong.', { code: 'VOICE_NOT_FOUND' });
    }

    const lowerTarget = target.toLowerCase();
    for (const [alias, id] of Object.entries(configVoices)) {
      if (alias.toLowerCase() === lowerTarget) {
        if (id && !String(id).startsWith('GANTI_DENGAN_')) {
          return { voiceId: id, resolvedFrom: `config.json (${alias})` };
        }
      }
    }

    // Jika input sudah berupa Voice ID langsung
    if (/^[A-Za-z0-9]{16,32}$/.test(target)) {
      return { voiceId: target, resolvedFrom: 'direct voice_id' };
    }

    // Fallback: cari di akun ElevenLabs berdasarkan nama
    const voices = await this.listVoices();
    const exact = voices.find((v) => v.name.toLowerCase() === lowerTarget);
    if (exact) {
      return { voiceId: exact.voice_id, resolvedFrom: `ElevenLabs account (${exact.name})` };
    }
    const partial = voices.find((v) => v.name.toLowerCase().includes(lowerTarget));
    if (partial) {
      return { voiceId: partial.voice_id, resolvedFrom: `ElevenLabs account (${partial.name})` };
    }

    throw new ElevenLabsError(
      `Suara "${target}" tidak ditemukan di config.json maupun di akun ElevenLabs Anda. Jalankan "node src/cli.js voices" untuk melihat daftar suara.`,
      {
        code: 'VOICE_NOT_FOUND',
        actionUrl: 'https://elevenlabs.io/app/voice-lab'
      }
    );
  }

  /**
   * Generate audio dari teks dan simpan langsung ke file outputPath.
   */
  async textToSpeech({ text, voiceId, modelId, outputFormat = 'mp3_44100_128', voiceSettings, outputPath }) {
    const endpoint = `/text-to-speech/${encodeURIComponent(voiceId)}?output_format=${encodeURIComponent(outputFormat)}`;
    const res = await this._request(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'audio/mpeg'
      },
      body: JSON.stringify({
        text,
        model_id: modelId,
        voice_settings: voiceSettings
      })
    });

    const buffer = Buffer.from(await res.arrayBuffer());
    await fs.mkdir(path.dirname(outputPath), { recursive: true });
    await fs.writeFile(outputPath, buffer);
    return {
      bytes: buffer.length,
      outputPath
    };
  }
}

/**
 * Estimasi konsumsi kredit berdasarkan model.
 * Flash v2.5 & Turbo v2.5 = 0.5 kredit/karakter; Multilingual v2 = 1 kredit/karakter.
 */
export function estimateCredits(text, modelId) {
  const chars = String(text || '').length;
  const isHalfCost = /flash|turbo/i.test(String(modelId || ''));
  return {
    chars,
    credits: isHalfCost ? Math.ceil(chars * 0.5) : chars
  };
}
