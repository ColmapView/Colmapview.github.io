import type { Point3D, Point3DId } from '../types/colmap';

export function writePlyHeader(count: number): string {
  return [
    'ply',
    'format ascii 1.0',
    `element vertex ${count}`,
    'property float x',
    'property float y',
    'property float z',
    'property uchar red',
    'property uchar green',
    'property uchar blue',
    'end_header',
  ].join('\n') + '\n';
}

/** Export 3D points as an ASCII PLY point cloud. */
export function writePointsPLY(points3D: Map<Point3DId, Point3D>): string {
  const header = writePlyHeader(points3D.size);
  const data: string[] = [];
  for (const pt of points3D.values()) {
    data.push(`${pt.xyz[0]} ${pt.xyz[1]} ${pt.xyz[2]} ${pt.rgb[0]} ${pt.rgb[1]} ${pt.rgb[2]}`);
  }

  return header + data.join('\n') + '\n';
}
