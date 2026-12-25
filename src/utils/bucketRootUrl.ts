/** Pure S3/R2 root URL inference shared by low-level access checks and bucket helpers. */
export function inferBucketRootUrl(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password) return null;
    const host = url.hostname;
    const pathStyle = host.endsWith('.r2.cloudflarestorage.com')
      || /^s3(?:[.-](?:dualstack\.)?[a-z0-9-]+)?\.amazonaws\.com$/.test(host);
    const virtualHosted = /^[a-z0-9.-]+\.s3(?:[.-](?:dualstack\.)?[a-z0-9-]+)?\.amazonaws\.com$/.test(host);
    if (!pathStyle && !virtualHosted) return null;
    const bucket = url.pathname.split('/')[1];
    if (pathStyle && !bucket) return null;
    url.pathname = pathStyle ? `/${bucket}/` : '/';
    url.search = '';
    url.hash = '';
    const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if ((url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) || url.username || url.password) {
      return null;
    }
    url.pathname = url.pathname.replace(/\/?$/, '/');
    return url.href;
  } catch {
    return null;
  }
}
