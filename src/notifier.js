import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';

function escapeXml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Tulis log error detail ke folder logs/ dan kembalikan path filenya.
 */
export async function writeErrorLog(logsDir, { code, message, detail, context }) {
  await fs.mkdir(logsDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const logFile = path.join(logsDir, `error-${stamp}.log`);

  const content = [
    `Timestamp : ${new Date().toLocaleString('id-ID')}`,
    `Code      : ${code || 'UNKNOWN'}`,
    `Message   : ${message || '-'}`,
    `Context   : ${context ? JSON.stringify(context, null, 2) : '-'}`,
    `Detail    : ${detail ? (typeof detail === 'string' ? detail : JSON.stringify(detail, null, 2)) : '-'}`,
    ''
  ].join('\n');

  await fs.writeFile(logFile, content, 'utf8');
  return logFile;
}

/**
 * Tampilkan Windows Toast Notification interaktif tanpa dependency eksternal.
 * Saat notifikasi diklik (atau tombol aksi diklik), Windows otomatis membuka
 * URL (misal halaman Billing/API Keys ElevenLabs) atau file/folder log error.
 */
export function notifyWindows({ title, message, actionTarget = null, actionLabel = 'Buka Lokasi' }) {
  if (process.platform !== 'win32') return;

  const safeTitle = escapeXml(title);
  const safeMessage = escapeXml(message);

  // Jika actionTarget adalah path lokal, ubah ke file:/// URI agar bisa dibuka saat klik toast
  let launchUri = '';
  if (actionTarget) {
    if (/^https?:\/\//i.test(actionTarget)) {
      launchUri = actionTarget;
    } else {
      const normalized = path.resolve(actionTarget).replace(/\\/g, '/');
      launchUri = `file:///${normalized}`;
    }
  }

  const safeLaunch = escapeXml(launchUri);
  const safeBtnLabel = escapeXml(actionLabel);

  const launchAttr = safeLaunch ? ` activationType="protocol" launch="${safeLaunch}"` : '';
  const actionsXml = safeLaunch
    ? `<actions><action content="${safeBtnLabel}" activationType="protocol" arguments="${safeLaunch}"/></actions>`
    : '';

  const toastXml = `<toast${launchAttr}><visual><binding template="ToastGeneric"><text>${safeTitle}</text><text>${safeMessage}</text></binding></visual>${actionsXml}</toast>`;

  const psScript = `
$ErrorActionPreference = 'SilentlyContinue'
[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null
[Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null
$xml = New-Object Windows.Data.Xml.Dom.XmlDocument
$xml.LoadXml(@'
${toastXml}
'@)
$toast = [Windows.UI.Notifications.ToastNotification]::new($xml)
$appId = '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe'
[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($appId).Show($toast)
`.trim();

  try {
    const child = spawn(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', psScript],
      { detached: true, stdio: 'ignore' }
    );
    child.unref();
  } catch {
    // Jangan gagalkan proses utama jika notifikasi OS tidak tersedia
  }
}
