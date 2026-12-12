import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fetchVerifiedArtifact, productionManifest } from './artifact-verification.mjs';
import { CUSTOM_ORIGIN } from './profiles.mjs';

const domain = new URL(CUSTOM_ORIGIN).hostname;
const validId = id => typeof id === 'string' && /^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/.test(id);
function requireCondition(condition, message) {
  if (!condition) throw new Error(message);
}

function status({ latest_stage: stage }) {
  if (stage?.name === 'deploy' && stage.status === 'success') return 'deployed';
  if (['failure', 'canceled', 'skipped'].includes(stage?.status)) return 'failed';
  return 'pending';
}

/** Never log, serialize or assert on an API response: it can contain project and deployment environment variables. */
export function productionPages({ cwd, env, fetcher, waitForPublic, delay }, { marker, source, release }) {
  const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_PAGES_PROJECT: name, CLOUDFLARE_API_TOKEN: token } = env;
  requireCondition(token && /^[a-f0-9]{32}$/i.test(account) && /^[a-z0-9][a-z0-9-]{0,57}[a-z0-9]$/.test(name), 'Missing production Pages access.');
  const base = `https://api.cloudflare.com/client/v4/accounts/${account}/pages/projects/${name}`;
  async function api(resource, method = 'GET') {
    let response, data;
    try {
      response = await fetcher(base + resource, {
        method, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(15_000),
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: method === 'POST' ? '{}' : undefined,
      });
      data = await response.json();
    } catch {
      throw new Error(`Pages ${method} unavailable or response unreadable.`);
    }
    requireCondition(response.ok && data?.success === true && data.result, `Pages ${method} failed (HTTP ${response.status}).`);
    return data.result;
  }

  async function project(previous) {
    const value = await api('');
    requireCondition(validId(value.id) && value.name === name && value.production_branch === 'main' && !value.source
      && typeof value.subdomain === 'string' && /^[a-z0-9-]+\.pages\.dev$/.test(value.subdomain)
      && Array.isArray(value.domains) && value.domains.includes(domain)
      && validId(value.canonical_deployment?.id), 'Expected a configured Direct Upload project with main and a canonical production deployment.');
    requireCondition(!previous || previous.projectId === value.id && previous.subdomain === value.subdomain,
      'The Pages project identity changed.');
    return { projectId: value.id, subdomain: value.subdomain, canonical: value.canonical_deployment.id };
  }

  async function requireDomain() {
    const binding = await api(`/domains/${domain}`);
    requireCondition(binding?.name === domain && binding.status === 'active', 'Production Pages domain is not active.');
  }

  // A rollback need not be the newest deployment, and a preview is never evidence of production ownership.
  async function inspect(previous) {
    const deployments = await api('/deployments?env=production');
    requireCondition(Array.isArray(deployments) && deployments.length > 0 && deployments.every(item =>
      item?.environment === 'production' && validId(item.id)), 'Cannot identify the production deployment history.');
    requireCondition(!deployments.slice(1).some(item => status(item) === 'pending'), 'Another production deployment is in progress.');
    const [latest, preceding] = deployments;
    const current = await project(previous);
    return { ...current, head: latest.id, preceding: preceding?.id, stage: status(latest) };
  }

  async function deployment(point, id) {
    requireCondition(validId(id), 'Invalid Pages deployment ID.');
    const value = await api(`/deployments/${id}`);
    const metadata = value.deployment_trigger?.metadata;
    requireCondition(value.id === id && value.project_id === point.projectId && value.project_name === name
      && value.environment === 'production' && metadata?.branch === 'main'
      && typeof metadata.commit_hash === 'string' && /^[a-f0-9]{40}$/.test(metadata.commit_hash),
      'Pages deployment is not a production build of this project.');
    // Only a single deployment label under this project's pages.dev subdomain; never follow redirects or send auth here.
    requireCondition(typeof value.url === 'string' && /^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.pages\.dev\/?$/.test(value.url)
      && new URL(value.url).hostname.endsWith(`.${point.subdomain}`), 'Unexpected Pages deployment URL.');
    return { id, sha: metadata.commit_hash, url: new URL('/', value.url), stage: status(value),
      ours: metadata.commit_hash === source && metadata.commit_message === marker };
  }

  async function previousBuild(point) {
    const prior = await deployment(point, point.canonical);
    requireCondition(prior.stage === 'deployed' && !prior.ours && (!point.manifest || prior.sha === point.manifest.sourceSha),
      'The previous Pages production build is not a valid rollback target.');
    return prior;
  }

  async function unchanged(point) {
    await requireDomain();
    const current = await inspect(point);
    requireCondition(current.canonical === point.canonical && current.head === point.head && current.stage !== 'pending',
      'Pages production changed or another deployment is in flight.');
  }

  async function capture() {
    const { projectId, subdomain, canonical, head, stage } = await inspect();
    requireCondition(stage !== 'pending', 'A production deployment is in flight.');
    const point = { projectId, subdomain, canonical, head };
    const prior = await previousBuild(point);
    const response = await fetcher(new URL('deployment.json', prior.url), {
      redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(10_000),
    });
    requireCondition(response.status === 200, 'The prior deployment manifest is not public.');
    point.manifest = productionManifest(await response.json(), 'custom', prior.sha);
    await fetchVerifiedArtifact(prior.url, point.manifest, fetcher);
    await fetchVerifiedArtifact(CUSTOM_ORIGIN, point.manifest, fetcher);
    await unchanged(point);
    return point;
  }

  function receipt(required) {
    const file = path.join(env.RUNNER_TEMP, 'wrangler-release.ndjson');
    let id, detailed = false;
    if (existsSync(file)) {
      for (const line of readFileSync(file, 'utf8').split(/\r?\n/).filter(Boolean)) {
        let entry;
        try { entry = JSON.parse(line); } catch { throw new Error('Unreadable Wrangler receipt.'); }
        if (!['pages-deploy', 'pages-deploy-detailed'].includes(entry?.type)) continue;
        requireCondition(entry.pages_project === name && validId(entry.deployment_id) && (!id || id === entry.deployment_id),
          'Wrong project or conflicting Wrangler deployment IDs.');
        id = entry.deployment_id;
        if (entry.type === 'pages-deploy-detailed') {
          const hash = entry.deployment_trigger?.metadata?.commit_hash;
          requireCondition(entry.environment === 'production' && (!hash || hash === source),
            'Wrangler did not upload the expected production build.');
          detailed = true;
        }
      }
    }
    requireCondition(!required || detailed, 'Missing detailed Wrangler deployment receipt.');
    return id;
  }

  // A failed Wrangler invocation may have lost the response *after* Pages accepted the deployment.
  // Wait for its history entry, terminal stage and canonical pointer; never claim an unrelated same-SHA run.
  async function candidate(point, recovering) {
    const id = receipt(!recovering);
    for (let attempt = 0; attempt < 25; attempt++) {
      if (attempt) await delay(5_000);
      const current = await inspect(point);
      // An accepted upload can remain invisible for the entire polling window.
      if (current.head === point.head) continue;
      requireCondition(current.preceding === point.head && (!id || current.head === id)
        && [point.canonical, current.head].includes(current.canonical), 'Production history changed outside this release.');
      if (current.stage === 'pending') continue;
      const build = await deployment(point, current.head);
      requireCondition(build.ours && build.id !== point.canonical, 'Production deployment does not belong to this Actions attempt.');
      if (build.stage === 'failed') {
        requireCondition(recovering && current.canonical === point.canonical, 'Production deployment failed.');
        return build;
      }
      if (build.stage === 'deployed' && current.canonical === build.id) return build;
    }
    throw new Error('Pages production did not settle; upload outcome indeterminate. Check for pending or late deployments manually.');
  }

  async function verify(point) {
    const build = await candidate(point, false);
    const manifest = productionManifest(JSON.parse(readFileSync(path.join(cwd, '.tmp/deployment/custom/deployment.json'))), 'custom', source);
    requireCondition(manifest.release === release, 'Prepared custom release mismatch.');
    await fetchVerifiedArtifact(build.url, manifest, fetcher);
    await fetchVerifiedArtifact(CUSTOM_ORIGIN, manifest, fetcher);
    const current = await inspect(point);
    requireCondition(current.head === build.id && current.canonical === build.id, 'Pages production ownership changed during verification.');
  }

  async function recover(point, markRollback) {
    let observed = point.rollbackFrom || point.head;
    if (env.UPLOAD_OUTCOME === 'skipped') {
      await unchanged(point);
    } else if (!point.rollbackFrom) {
      const build = await candidate(point, true);
      observed = build.id;
      if (build.stage === 'deployed') {
        const prior = await previousBuild(point);
        await fetchVerifiedArtifact(prior.url, point.manifest, fetcher);
        // No conditional mutation is available in the Pages rollback API. Recheck both pointers immediately before POST.
        const current = await inspect(point);
        requireCondition(current.head === build.id && current.canonical === build.id && current.stage === 'deployed', 'Pages changed before rollback.');
        point.rollbackFrom = build.id;
        markRollback();
        try {
          await api(`/deployments/${point.canonical}/rollback`, 'POST');
        } catch {
          // A lost rollback response is ambiguous. Poll the pointer below, never retry a mutation blindly.
        }
      }
    }
    if (point.rollbackFrom) {
      for (let attempt = 0; ; attempt++) {
        const current = await inspect(point);
        requireCondition([point.rollbackFrom, point.canonical, point.head].includes(current.head)
          && [point.rollbackFrom, point.canonical].includes(current.canonical), 'Pages changed during rollback.');
        if (current.canonical === point.canonical && current.stage !== 'pending') break;
        requireCondition(attempt < 24, 'Pages did not restore the prior deployment.');
        await delay(5_000);
      }
    }
    await waitForPublic(() => fetchVerifiedArtifact(CUSTOM_ORIGIN, point.manifest, fetcher), 'prior custom production');
    const final = await inspect(point);
    requireCondition(final.canonical === point.canonical && final.stage !== 'pending'
      && [observed, point.head, point.canonical].includes(final.head), 'Pages production changed after rollback.');
  }

  return { capture, unchanged, verify, recover };
}
