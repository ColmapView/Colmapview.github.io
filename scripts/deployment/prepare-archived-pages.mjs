import { spawnSync } from 'node:child_process';
import { appendFileSync, copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { safeOutputDirectory } from './profiles.mjs';

const MAX_ARCHIVE_PAGE_BYTES = 128 * 1024;
const GOOGLE_RESOURCE = /(?:googletagmanager|google-analytics)\.com|fonts\.(?:googleapis|gstatic)\.com|\bgtag\s*\(/i;
const INITIALIZER = /^\s*window\.dataLayer\s*=\s*window\.dataLayer\s*\|\|\s*\[\];\s*function gtag\(\)\s*\{\s*dataLayer\.push\(arguments\);?\s*\}\s*gtag\(['"]js['"],\s*new Date\(\)\);\s*gtag\(['"]config['"],\s*['"]G-7K5H83SEMY['"]\);\s*$/;

/** Hosted archive privacy patch; original release tags and viewer bundles stay intact. */
export function archivedPage(html) {
  const clean = html.replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi, (block, attributes, body) => {
    if (/\bsrc\s*=\s*["']https:\/\/www\.googletagmanager\.com\/gtag\/js\?id=G-7K5H83SEMY["']/i.test(attributes)) return '';
    if (INITIALIZER.test(body)) return '';
    return block;
  }).replace(/<link\b[^>]*>/gi, block =>
    /\bhref\s*=\s*["']https:\/\/fonts\.(?:googleapis|gstatic)\.com(?:\/|["'])/i.test(block) ? '' : block);
  // Never publish an archive we do not recognize or silently leave a Google request behind.
  if (GOOGLE_RESOURCE.test(clean)) throw new Error('Unrecognized archived Google integration. Review before publishing.');
  if (clean === html) return html;
  if (!/<\/head>/i.test(clean)) throw new Error('Archived page has no head.');
  return clean.replace(/<\/head>/i, '<meta name="colmapview-hosted-privacy-update" content="2026-10-24"></head>');
}

function defaultGit(args) {
  const env = { ...process.env, GIT_TERMINAL_PROMPT: '0' };
  delete env.CLOUDFLARE_API_TOKEN;
  delete env.GITHUB_TOKEN;
  return spawnSync('git', args, { env, maxBuffer: 2 * 1024 * 1024, timeout: 60_000, windowsHide: true });
}

export async function prepareArchivedPages(output, git = defaultGit) {
  const run = args => {
    const result = git(args);
    if (result.error || result.status !== 0) throw new Error(`Archive preparation failed: git ${args[0]} failed.`);
    return Buffer.from(result.stdout);
  };
  const commit = run(['rev-parse', '--verify', 'FETCH_HEAD^{commit}']).toString('utf8').trim();
  if (!/^[a-f0-9]{40}$/.test(commit)) throw new Error('Invalid archive commit.');
  const versions = [];
  for (const line of run(['ls-tree', commit]).toString('utf8').split(/\r?\n/)) {
    const match = line.match(/^040000 tree [a-f0-9]{40,64}\t(v\d+\.\d+\.\d+)$/);
    if (match) versions.push(match[1]);
  }
  const verifiedObjects = new Set();
  for (let start = 0; start < versions.length; start += 64) {
    const batch = versions.slice(start, start + 64);
    for (const line of run(['ls-tree', commit, '--', ...batch.map(version => `${version}/index.html`)]).toString('utf8').split(/\r?\n/)) {
      if (!line) continue;
      const match = line.match(/^100644 blob ([a-f0-9]{40,64})\t(v\d+\.\d+\.\d+\/index\.html)$/);
      if (!match) throw new Error(`Unsafe archived page entry: ${line}`);
      verifiedObjects.add(match[2]);
    }
  }
  let patched = 0;
  for (const version of versions) {
    const object = `${version}/index.html`;
    if (!verifiedObjects.has(object)) throw new Error(`Missing or unsafe archived page: ${object}`);
    const bytes = run(['show', `${commit}:${object}`]);
    if (bytes.length > MAX_ARCHIVE_PAGE_BYTES) throw new Error('Archive metadata or page exceeds 128 KiB.');
    const html = bytes.toString('utf8');
    const clean = archivedPage(html);
    // Older Fontsource builds use these same OFL families. Include their notices
    // with every hosted archive, including versions predating the policy pages.
    const fonts = path.join(output, version, 'fonts');
    mkdirSync(fonts, { recursive: true });
    for (const name of ['OFL.txt', 'JetBrainsMono-OFL.txt']) {
      copyFileSync(new URL(`../../public/fonts/${name}`, import.meta.url), path.join(fonts, name));
    }
    if (clean === html) continue;
    const directory = path.join(output, version);
    mkdirSync(directory, { recursive: true });
    writeFileSync(path.join(directory, 'index.html'), clean);
    patched++;
  }
  console.log(`Checked ${versions.length} hosted release pages; prepared ${patched} privacy patches from ${commit}.`);
  return commit;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const commit = await prepareArchivedPages(safeOutputDirectory(process.argv.find(arg => arg.startsWith('--out='))?.slice(6) || '.tmp/deployment/root'));
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `commit=${commit}\n`);
}
