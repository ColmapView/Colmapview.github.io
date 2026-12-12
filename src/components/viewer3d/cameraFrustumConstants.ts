export const COS_90_DEG = Math.cos(Math.PI / 2);
export const CAMERA_FRUSTUM_CURSOR_OWNER = 'camera-frustums';

// At 128px per side: at most 4 MiB RGBA previews and ~5.3 MiB mipmapped
// textures. Selection owns one slot, plus its single full-size map.
export const MAX_IMAGE_PLANE_TEXTURES = 64;
export const MAX_NEARBY_IMAGE_PLANE_BITMAPS = 8;
