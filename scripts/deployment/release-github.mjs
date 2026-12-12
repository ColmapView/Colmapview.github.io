import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { fetchVerifiedArtifact, htmlSha256, productionManifest, verifyIndexHtml } from './artifact-verification.mjs';
import { HUB_FILES } from './hub-site.mjs';
import { GITHUB_ORIGIN } from './profiles.mjs';

const branch = 'refs/heads/gh-pages';
const redirects = ['index.html', '404.html', 'share-redirect.js'];
const rootAliases = new Set([...redirects, '.nojekyll']);
const hubFiles = new Set(['deployment.json', ...HUB_FILES].map(file => `hub/${file}`));
const archiveFile = /^v\d+\.\d+\.\d+\/(?:index\.html|fonts\/(?:JetBrainsMono-)?OFL\.txt)$/;

/** Use a private index and Git objects only. Never check out or execute the published tree. */
export function githubRelease({ cwd, env, fetcher, waitForPublic }) {
  const gitEnv = { ...process.env, GIT_INDEX_FILE: path.join(env.RUNNER_TEMP, 'viewer-release.index'), GIT_TERMINAL_PROMPT: '0' };
  delete gitEnv.CLOUDFLARE_API_TOKEN;
  delete gitEnv.GITHUB_TOKEN;
  const git = (args, input) => {
    const options = { cwd, input, env: gitEnv, timeout: 120_000, maxBuffer: 4 * 1024 * 1024, windowsHide: true };
    if (args[0] === 'push' && env.GITHUB_TOKEN) {
      // Only the fast-forward push receives a credential; never put it on the command line or disk.
      options.env = { ...gitEnv, GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'http.https://github.com/.extraheader',
        GIT_CONFIG_VALUE_0: `Authorization: Basic ${Buffer.from(`x-access-token:${env.GITHUB_TOKEN}`).toString('base64')}` };
    }
    const result = spawnSync('git', args, options);
    if (result.error || result.status !== 0) throw new Error(`GitHub release: git ${args[0]} failed.`);
    return result.stdout;
  };
  const text = (...args) => git(args).toString('utf8').trim();
  const head = () => {
    const line = text('ls-remote', '--exit-code', '--refs', 'origin', branch);
    assert.match(line, /^[0-9a-f]{40}\trefs\/heads\/gh-pages$/);
    return line.slice(0, 40);
  };
  const requireHead = expected => {
    if (head() !== expected) throw new Error('gh-pages changed outside this release; refusing to replace later edits.');
  };
  const push = (parent, commit) => {
    requireHead(parent);
    git(['push', 'origin', `${commit}:${branch}`]);
    requireHead(commit);
  };
  const commitTree = (tree, parent, message) => text('-c', 'user.name=github-actions[bot]',
    '-c', 'user.email=41898282+github-actions[bot]@users.noreply.github.com', 'commit-tree', tree, '-p', parent, '-m', message);

  function files(directory, prefix = '') {
    const root = path.join(cwd, '.tmp/deployment', directory);
    return readdirSync(root, { recursive: true, withFileTypes: true }).filter(entry => !entry.isDirectory()).map(entry => {
      const file = path.join(entry.parentPath, entry.name);
      const name = prefix + path.relative(root, file).split(path.sep).join('/');
      assert.ok(entry.isFile() && !/[\r\n\\]/.test(name) && !/(^|\/)\.git(\/|$)/i.test(name), 'Unsafe release artifact path.');
      return { file, name };
    });
  }

  function stage(entries) {
    // Hash exact smoke-tested bytes in one process, ignoring line ending filters and .gitignore.
    const input = entries.map(({ file }) => file.split(path.sep).join('/') + '\n').join('');
    const blobs = git(['hash-object', '-w', '--no-filters', '--stdin-paths'], input).toString('utf8').trim().split('\n');
    assert.equal(blobs.length, entries.length);
    const updates = entries.map(({ name }, index) => `100644 ${blobs[index]}\t${name}\0`);
    git(['update-index', '--add', '-z', '--index-info'], updates.join(''));
    return text('write-tree');
  }

  function aliases(commit) {
    const paths = [...rootAliases, 'latest/index.html', 'latest/deployment.json'];
    const tree = text('ls-tree', commit, '--', ...paths);
    const present = new Set();
    for (const line of tree.split('\n')) {
      assert.match(line, /^100644 blob [0-9a-f]{40}\t/, 'Unsafe published alias.');
      present.add(line.split('\t')[1]);
    }
    const blob = file => git(['show', `${commit}:${file}`]);
    const manifest = productionManifest(JSON.parse(blob('latest/deployment.json')), 'github');
    verifyIndexHtml(blob('latest/index.html'), manifest);
    assert.ok(present.has('index.html'), 'Missing GitHub root.');
    const root = redirects.map(file => present.has(file) ? htmlSha256(blob(file)) : null);
    return { manifest, root };
  }

  async function verifyAliases({ manifest, root }) {
    await fetchVerifiedArtifact(`${GITHUB_ORIGIN}/latest/`, manifest, fetcher);
    await Promise.all(redirects.map(async (file, index) => {
      const url = new URL(file === 'index.html' ? '/' : `/${file}`, GITHUB_ORIGIN);
      const response = await fetcher(url, { redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(10_000) });
      assert.equal(response.status, root[index] ? 200 : 404, 'GitHub root routing is not ready.');
      if (root[index]) assert.equal(htmlSha256(Buffer.from(await response.arrayBuffer())), root[index], 'GitHub root routing changed.');
    }));
  }

  async function prepare({ release, marker, dual, source }) {
    // preservePublishedHub fetched this exact snapshot. Never replay older Hub/archival bytes onto a later tree.
    const base = text('rev-parse', '--verify', 'FETCH_HEAD');
    assert.equal(base, env.ARCHIVE_SHA, 'Hub and archived pages were prepared from different commits.');
    requireHead(base);
    const previous = dual ? aliases(base) : null;
    if (dual) await verifyAliases(previous);
    const durable = files('version', `${release}/`);
    const mutable = files('github', 'latest/');
    for (const file of files('root')) {
      if (rootAliases.has(file.name)) mutable.push(file);
      else {
        assert.ok(hubFiles.has(file.name) || archiveFile.test(file.name), 'Unexpected GitHub root artifact.');
        durable.push(file);
      }
    }
    git(['read-tree', base]);
    // This tree retains the version, Hub and privacy patches, but still has the old aliases.
    const retained = stage(durable);
    for (const directory of [release, 'hub']) {
      const before = text('ls-tree', base, '--', directory);
      if (before && before !== text('ls-tree', retained, '--', directory)) {
        throw new Error(`Refusing to replace an existing /${directory}/ tree.`);
      }
    }
    const published = stage(mutable);
    const next = aliases(published);
    assert.equal(next.manifest.sourceSha, source);
    assert.equal(next.manifest.release, release);
    const deployed = commitTree(published, base, `Publish ${marker}`);
    // Compute the exact recovery commit *before* pushing. A lost push response cannot lose ownership.
    const restored = dual && retained !== published ? commitTree(retained, deployed, `Restore viewer aliases after ${marker}`) : deployed;
    return { base, deployed, restored, previous, next };
  }

  async function recover({ base, deployed, restored, previous }) {
    const current = head();
    if (current === deployed && restored !== deployed) {
      try { push(deployed, restored); }
      catch (error) {
        // An acknowledgement can be lost after the fast-forward reached GitHub. Read back, never force or replay.
        if (head() !== restored) throw error;
      }
    } else if (current !== base && current !== restored) throw new Error('gh-pages no longer belongs to this run.');
    await waitForPublic(() => verifyAliases(previous), 'GitHub prior aliases');
    requireHead(current === base ? base : restored);
  }

  return { prepare, requireHead, publish: ({ base, deployed }) => push(base, deployed), recover,
    async verify({ deployed, next }) {
      await verifyAliases(next);
      requireHead(deployed);
    } };
}
