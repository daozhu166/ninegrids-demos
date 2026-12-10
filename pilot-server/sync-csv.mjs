import { createHash } from 'node:crypto';
import { readdir, readFile, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { feedLimit, parseFeedCsv } from '../pilot/feed-schema.mjs';

const kind = process.argv[2];
const folder = resolve(process.argv[3] || '.');
const continuous = process.argv.includes('--watch');
const token = process.env.NINEGRIDS_FEED_TOKEN || '';
const endpoint = 'https://ninegrids-collaboration-pilot.elvenacorn69.chatgpt.site/api/data/push';
if (!['pos', 'inspection'].includes(kind) || !process.argv[3] || !/^[a-f\d]{64}$/.test(token)) {
  console.error('Usage: set NINEGRIDS_FEED_TOKEN in the process environment, then node pilot-server/sync-csv.mjs pos|inspection <directory> [--watch]');
  process.exit(2);
}
const sentFiles = new Map();
const checksum = (value) => createHash('sha256').update(value).digest('hex');

async function send(rows) {
  const body = { batch: checksum(kind + ':' + JSON.stringify(rows)), rows };
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const result = await fetch(endpoint, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(25_000),
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify(body)
      });
      const receipt = await result.json();
      if (result.ok) return receipt;
      if (result.status >= 400 && result.status < 500 && result.status !== 429) {
        const details = receipt.details?.slice(0, 3).map(detail => 'row ' + detail.row + ': ' + detail.message).join('; ');
        throw Object.assign(new Error([receipt.error, details].filter(Boolean).join(' ')), { permanent: true });
      }
      throw new Error('Sync endpoint returned HTTP ' + result.status);
    } catch (error) {
      if (error.permanent || attempt >= 2) throw error;
      await delay(1000 * (attempt + 1));
    }
  }
}

async function pushFiles() {
  const names = (await readdir(folder, { withFileTypes: true }))
    .filter(entry => entry.isFile() && entry.name.toLowerCase().endsWith('.csv')).map(entry => entry.name).sort();
  let failed = false;
  for (const name of names) {
    try {
      const file = resolve(folder, name);
      const metadata = await stat(file);
      if (metadata.size > 2_000_000) throw new Error('Split files larger than 2 MB');
      if (continuous && Date.now() - metadata.mtimeMs < 2500) continue;
      const text = await readFile(file, 'utf8');
      const fingerprint = checksum(text);
      if (sentFiles.get(name) === fingerprint) continue;
      const rows = parseFeedCsv(text, kind);
      const keys = rows.map(row => (kind === 'pos' ? row.date : row.id));
      if (new Set(keys).size !== keys.length) throw new Error('Duplicate business date or record ID in this file');
      let changed = 0;
      for (let start = 0; start < rows.length; start += feedLimit) changed += (await send(rows.slice(start, start + feedLimit))).changed;
      sentFiles.set(name, fingerprint);
      console.log(name + ': received ' + rows.length + ', applied ' + changed);
    } catch (error) {
      failed = true;
      console.error(name + ': ' + error.message);
    }
  }
  return failed;
}

do {
  const failed = await pushFiles();
  if (!continuous) { process.exitCode = failed ? 1 : 0; break; }
  await delay(60_000);
} while (continuous);
