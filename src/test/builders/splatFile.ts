import { File as NodeFile } from 'node:buffer';
import { gzipSync } from 'fflate';

/** One SH0 Gaussian in NGSP v2. Discovery reads slices, which lack arrayBuffer in jsdom. */
export function buildSpzFile(name: string): File {
  const data = new Uint8Array(16 + 19);
  data.set([0x4e, 0x47, 0x53, 0x50, 2, 0, 0, 0, 1]);
  data[13] = 12; // fixed-point precision; xyz at the origin
  data.fill(128, 25); // alpha, RGB, log scales and quaternion xyz
  return new NodeFile([gzipSync(data, { mtime: 0 })], name) as unknown as File;
}
