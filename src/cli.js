import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ElevenLabsClient, ElevenLabsError, estimateCredits, loadEnv } from './elevenlabs.js';
import { AudioCache } from './cache.js';
import { loadScriptJobs } from './parser.js';
import { notifyWindows, writeErrorLog } from './notifier.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const ENV_PATH = path.join(ROOT_DIR, '.env');
const CONFIG_PATH = path.join(ROOT_DIR, 'config.json');
const SCRIPTS_DIR = path.join(ROOT_DIR, 'scripts');
const OUTPUT_DIR = path.join(ROOT_DIR, 'output');
const LOGS_DIR = path.join(ROOT_DIR, 'logs');
const CACHE_PATH = path.join(ROOT_DIR, 'cache', 'index.json');

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseArgs(argv) {
  const args = argv.slice(2);
  const command = args[0] && !args[0].startsWith('-') ? args[0] : 'generate';
  const flags = {
    voice: null,
    model: null,
    input: null,
    dryRun: false,
    noCache: false,
    help: false
  };

  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--help' || a === '-h') flags.help = true;
    else if (a === '--dry-run') flags.dryRun = true;
    else if (a === '--no-cache') flags.noCache = true;
    else if ((a === '--voice' || a === '-v') && args[i + 1]) flags.voice = args[++i];
    else if ((a === '--model' || a === '-m') && args[i + 1]) flags.model = args[++i];
    else if ((a === '--input' || a === '-i') && args[i + 1]) flags.input = args[++i];
  }

  return { command, flags };
}

function printHelp() {
  console.log(`
ElevenLabs Auto Generator (API Resmi - Ringan & Cepat)

Penggunaan:
  node src/cli.js generate [opsi]    Generate semua script di folder scripts/
  node src/cli.js quota              Cek sisa kredit & tanggal reset akun
  node src/cli.js voices             Tampilkan semua suara & Voice ID di akun Anda

Opsi untuk generate:
  --voice, -v <nama/id>   Override nama suara untuk semua script (dinamis)
  --model, -m <model_id>  Override model (misal: eleven_flash_v2_5 atau eleven_multilingual_v2)
  --input, -i <path>      Target file atau folder script tertentu
  --dry-run               Simulasi saja (hitung karakter & kredit tanpa memanggil API)
  --no-cache              Paksa generate ulang walau sudah ada di cache
  --help, -h              Tampilkan bantuan ini
`);
}

async function loadConfig() {
  const raw = await fs.readFile(CONFIG_PATH, 'utf8');
  return JSON.parse(raw);
}

async function handleQuota(client) {
  const sub = await client.getSubscription();
  console.log('\n=== INFO KUOTA ELEVENLABS ===');
  console.log(`Paket          : ${sub.tier} (${sub.status})`);
  console.log(`Terpakai       : ${sub.used.toLocaleString('id-ID')} karakter`);
  console.log(`Batas Bulanan  : ${sub.limit.toLocaleString('id-ID')} karakter`);
  console.log(`Sisa Kredit    : ${sub.remaining.toLocaleString('id-ID')} karakter`);
  console.log(`Reset Berikutnya: ${sub.nextResetDate}`);
  console.log('=============================\n');
}

async function handleVoices(client, filterName) {
  const voices = await client.listVoices();
  const filtered = filterName
    ? voices.filter((v) => v.name.toLowerCase().includes(filterName.toLowerCase()))
    : voices;

  console.log(`\n=== DAFTAR SUARA DI AKUN ANDA (${filtered.length}) ===`);
  for (const v of filtered) {
    console.log(`- ${v.name}`);
    console.log(`  Voice ID : ${v.voice_id}  |  Kategori: ${v.category}`);
  }
  console.log('===========================================');
  console.log('Tip: Salin Voice ID di atas ke bagian "voices" pada file config.json.\n');
}

async function handleGenerate(config, flags) {
  const targetPath = flags.input ? path.resolve(ROOT_DIR, flags.input) : SCRIPTS_DIR;
  await fs.mkdir(SCRIPTS_DIR, { recursive: true });
  await fs.mkdir(OUTPUT_DIR, { recursive: true });

  const jobs = await loadScriptJobs(targetPath, {
    defaultVoice: flags.voice || config.defaultVoice,
    defaultModel: flags.model || config.defaultModel
  });

  if (jobs.length === 0) {
    console.log(`Tidak ada script ditemukan di: ${targetPath}`);
    console.log('Tambahkan file .txt atau .json ke folder scripts/ lalu jalankan ulang.');
    return;
  }

  // Terapkan override CLI jika user pakai --voice atau --model
  for (const job of jobs) {
    if (flags.voice) job.voice = flags.voice;
    if (flags.model) job.model = flags.model;
  }

  // Hitung estimasi total karakter & kredit sebelum menyentuh API
  let totalChars = 0;
  let totalEstCredits = 0;
  for (const job of jobs) {
    const est = estimateCredits(job.text, job.model);
    job.chars = est.chars;
    job.estCredits = est.credits;
    totalChars += est.chars;
    totalEstCredits += est.credits;
  }

  console.log(`\nDitemukan ${jobs.length} script (${totalChars.toLocaleString('id-ID')} karakter, estimasi ~${totalEstCredits.toLocaleString('id-ID')} kredit).`);

  if (flags.dryRun) {
    console.log('\n--- MODE DRY-RUN (Tidak memanggil API / 0 kredit terpakai) ---');
    for (const [idx, job] of jobs.entries()) {
      console.log(
        `[${idx + 1}/${jobs.length}] ${job.id}.mp3 | voice: ${job.voice} | model: ${job.model} | ${job.chars} kar (~${job.estCredits} kredit)`
      );
    }
    console.log('-------------------------------------------------------------\n');
    return;
  }

  const client = new ElevenLabsClient(process.env.ELEVENLABS_API_KEY);
  const cache = new AudioCache(CACHE_PATH);
  if (config.enableCache && !flags.noCache) {
    await cache.load();
  }

  // Cek sisa kuota di awal
  const sub = await client.getSubscription();
  console.log(`Sisa kredit akun (${sub.tier}): ${sub.remaining.toLocaleString('id-ID')} / ${sub.limit.toLocaleString('id-ID')}`);

  // Cache lokal untuk resolveVoiceId selama 1 sesi run agar tidak bolak-balik GET /voices
  const voiceResolutionMemo = new Map();
  async function getResolvedVoice(voiceName) {
    const key = String(voiceName).toLowerCase();
    if (voiceResolutionMemo.has(key)) return voiceResolutionMemo.get(key);
    const resolved = await client.resolveVoiceId(voiceName, config.voices);
    voiceResolutionMemo.set(key, resolved);
    return resolved;
  }

  // Hitung kebutuhan kredit aktual (mengecualikan item yang sudah ada di cache)
  let creditsNeededAfterCache = 0;
  for (const job of jobs) {
    const { voiceId } = await getResolvedVoice(job.voice);
    job.voiceId = voiceId;
    job.outputPath = path.join(OUTPUT_DIR, `${job.id}.mp3`);
    job.hash = cache.computeHash({
      text: job.text,
      voiceId: job.voiceId,
      modelId: job.model,
      outputFormat: config.outputFormat,
      voiceSettings: config.voiceSettings
    });
    job.fromCache =
      config.enableCache && !flags.noCache
        ? await cache.hasValidOutput(job.hash, job.outputPath)
        : false;
    if (!job.fromCache) {
      creditsNeededAfterCache += job.estCredits;
    }
  }

  if (creditsNeededAfterCache > sub.remaining) {
    throw new ElevenLabsError(
      `Kredit tidak cukup! Dibutuhkan ~${creditsNeededAfterCache.toLocaleString('id-ID')} kredit, sisa akun Anda ${sub.remaining.toLocaleString('id-ID')} kredit.`,
      {
        code: 'QUOTA_EXCEEDED',
        actionUrl: 'https://elevenlabs.io/app/subscription',
        detail: {
          creditsNeeded: creditsNeededAfterCache,
          remaining: sub.remaining,
          resetDate: sub.nextResetDate
        }
      }
    );
  }

  let generatedCount = 0;
  let cachedCount = 0;

  for (let i = 0; i < jobs.length; i++) {
    const job = jobs[i];
    const prefix = `[${i + 1}/${jobs.length}] ${job.id}.mp3`;

    if (job.fromCache) {
      console.log(`${prefix} -> SKIP (diambil dari cache, hemat ~${job.estCredits} kredit)`);
      cachedCount++;
      continue;
    }

    const startTime = Date.now();
    process.stdout.write(`${prefix} -> Generating (${job.voice} | ${job.model})... `);

    const result = await client.textToSpeech({
      text: job.text,
      voiceId: job.voiceId,
      modelId: job.model,
      outputFormat: config.outputFormat,
      voiceSettings: config.voiceSettings,
      outputPath: job.outputPath
    });

    const elapsedSec = ((Date.now() - startTime) / 1000).toFixed(1);
    const kb = (result.bytes / 1024).toFixed(1);
    console.log(`SELESAI (${kb} KB, ${elapsedSec}s)`);

    cache.set(job.hash, {
      outputPath: job.outputPath,
      voiceId: job.voiceId,
      modelId: job.model,
      chars: job.chars
    });
    await cache.save();
    generatedCount++;

    if (i < jobs.length - 1 && config.delayBetweenRequestsMs > 0) {
      await sleep(config.delayBetweenRequestsMs);
    }
  }

  const summary = `Selesai! ${generatedCount} audio baru dibuat, ${cachedCount} dari cache. Cek folder output/.`;
  console.log(`\n${summary}\n`);

  if (config.enableNotifications) {
    notifyWindows({
      title: 'ElevenLabs Auto — Selesai',
      message: summary,
      actionTarget: OUTPUT_DIR,
      actionLabel: 'Buka Folder Output'
    });
  }
}

async function main() {
  await loadEnv(ENV_PATH);
  const { command, flags } = parseArgs(process.argv);

  if (flags.help) {
    printHelp();
    return;
  }

  const config = await loadConfig();

  try {
    if (command === 'quota') {
      const client = new ElevenLabsClient(process.env.ELEVENLABS_API_KEY);
      await handleQuota(client);
    } else if (command === 'voices') {
      const client = new ElevenLabsClient(process.env.ELEVENLABS_API_KEY);
      await handleVoices(client, flags.voice);
    } else if (command === 'generate') {
      await handleGenerate(config, flags);
    } else {
      console.error(`Perintah tidak dikenal: ${command}`);
      printHelp();
      process.exitCode = 1;
    }
  } catch (err) {
    const code = err instanceof ElevenLabsError ? err.code : 'UNEXPECTED_ERROR';
    const message = err.message || String(err);
    const logPath = await writeErrorLog(LOGS_DIR, {
      code,
      message,
      detail: err instanceof ElevenLabsError ? err.detail : err.stack,
      context: { command, flags }
    });

    console.error(`\n[ERROR: ${code}] ${message}`);
    console.error(`Log tersimpan di: ${logPath}\n`);

    if (config.enableNotifications) {
      const hasActionUrl = err instanceof ElevenLabsError && err.actionUrl;
      notifyWindows({
        title: `ElevenLabs Auto — Butuh Tindakan (${code})`,
        message: message.slice(0, 180),
        actionTarget: hasActionUrl ? err.actionUrl : logPath,
        actionLabel: hasActionUrl ? 'Buka Halaman ElevenLabs' : 'Buka File Log Error'
      });
    }

    process.exitCode = 1;
  }
}

main();
