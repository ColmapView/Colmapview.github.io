import type { Vec2 } from '../utils/cameraUndistortion';
import type { CameraIntrinsics } from '../types/colmap';
import type { ProjectionClass } from '../utils/cameraModelRegistry';

/**
 * GLSL shaders for real-time image undistortion.
 * Implements distortion for COLMAP's 17 projective and fisheye camera models
 * (ids 0-16). The spherical model EQUIRECTANGULAR (id 17) has no planar
 * distortion and is treated as identity here; dedicated photosphere
 * rendering ships separately.
 *
 * Frustum textures use unflipped ImageBitmaps: UV y=0 samples the image's
 * top row, matching COLMAP's +Y-down camera coordinates.
 *
 * Two modes:
 * 1. Cropped mode (fullFrame=false): Output is rectangular perspective projection.
 *    For each output pixel, find where to sample in the distorted image.
 *    Edges outside the source image are transparent.
 *
 * 2. Full-frame mode (fullFrame=true): Shows the entire undistorted image with
 *    curved borders. Uses tessellated geometry where vertices are moved from
 *    distorted to undistorted positions.
 */

export const undistortionVertexShader = `
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

/**
 * Vertex shader for full-frame undistortion mode.
 * Moves vertices from distorted positions to undistorted positions.
 */
export const fullFrameVertexShader = `
uniform float fx;
uniform float fy;
uniform float cx;
uniform float cy;
uniform float imageWidth;
uniform float imageHeight;
uniform float planeWidth;
uniform float planeHeight;
uniform int modelId;
uniform float k1;
uniform float k2;
uniform float k3;
uniform float k4;
uniform float k5;
uniform float k6;
uniform float p1;
uniform float p2;
uniform float omega;
uniform float sx1;
uniform float sy1;
uniform float sx2;
uniform float sy2;
uniform float kDiv;
uniform float alpha;  // EUCM parameter
uniform float beta;   // EUCM parameter

varying vec2 vUv;
varying float vValid;

// Camera model constants
const int SIMPLE_PINHOLE = 0;
const int PINHOLE = 1;
const int SIMPLE_RADIAL = 2;
const int RADIAL = 3;
const int OPENCV = 4;
const int OPENCV_FISHEYE = 5;
const int FULL_OPENCV = 6;
const int FOV = 7;
const int SIMPLE_RADIAL_FISHEYE = 8;
const int RADIAL_FISHEYE = 9;
const int THIN_PRISM_FISHEYE = 10;
const int RAD_TAN_THIN_PRISM_FISHEYE = 11;
const int SIMPLE_DIVISION = 12;
const int DIVISION = 13;
const int SIMPLE_FISHEYE = 14;
const int FISHEYE = 15;
const int EUCM = 16;

// Convert UV to normalized camera coordinates (distorted space)
vec2 uvToDistortedNormalized(vec2 uv) {
  float px = uv.x * imageWidth;
  float py = uv.y * imageHeight;
  return vec2((px - cx) / fx, (py - cy) / fy);
}

// Fisheye angle-space coord (radius == theta) -> pinhole-normalized coord.
// valid=false for theta < 0, NaN, or >= ~90deg: tan(theta) diverges at 90deg and
// flips sign beyond it, so such rays cannot be placed on a flat pinhole plane.
// Using theta directly (instead of periodic cos(theta)) rejects angles >= 270deg.
vec2 fisheyeToPinhole(vec2 uu, out bool valid) {
  valid = true;
  float theta = length(uu);
  if (!(theta >= 0.0) || theta >= 1.5707963 - 0.001) {
    valid = false; // theta < 0, NaN, or >= ~90deg: unrepresentable on a flat plane
    return uu;
  }
  if (theta < 0.00001) {
    return uu; // near optical axis, scale ~ 1
  }
  return uu * (tan(theta) / theta);
}

vec2 inverseDistort(vec2 distorted, out bool valid) {
  valid = true;

  if (modelId == SIMPLE_PINHOLE || modelId == PINHOLE) {
    return distorted;
  }

  // Handle fisheye models separately - they need special two-step inversion.
  // SIMPLE_FISHEYE (14) and FISHEYE (15) are pure equidistant (zero poly
  // coefficients): radial stays 0.0 in the loop → fisheyeUndist = distorted →
  // fisheyeToPinhole applies the equidistant → pinhole conversion exactly.
  if (modelId == OPENCV_FISHEYE || modelId == SIMPLE_RADIAL_FISHEYE || modelId == RADIAL_FISHEYE
      || modelId == SIMPLE_FISHEYE || modelId == FISHEYE) {
    // Input is already in fisheye normalized space: (x-cx)/fx, (y-cy)/fy
    // Step 1: Iteratively remove polynomial distortion in fisheye space
    // The distortion is: distorted = undistorted * (1 + k1*θ² + k2*θ⁴ + ...)
    // where θ² = undistorted.x² + undistorted.y²
    vec2 fisheyeUndist = distorted;

    for (int i = 0; i < 10; i++) {
      float theta2 = fisheyeUndist.x * fisheyeUndist.x + fisheyeUndist.y * fisheyeUndist.y;
      float theta4 = theta2 * theta2;
      float theta6 = theta4 * theta2;
      float theta8 = theta4 * theta4;

      float radial = 0.0;
      if (modelId == OPENCV_FISHEYE) {
        radial = k1 * theta2 + k2 * theta4 + k3 * theta6 + k4 * theta8;
      } else if (modelId == SIMPLE_RADIAL_FISHEYE) {
        radial = k1 * theta2;
      } else if (modelId == RADIAL_FISHEYE) {
        radial = k1 * theta2 + k2 * theta4;
      }

      // Solve: distorted = fisheyeUndist * (1 + radial)
      // So: fisheyeUndist = distorted / (1 + radial)
      if (abs(1.0 + radial) < 1e-12) {
        valid = false;
        return distorted;
      }
      fisheyeUndist = distorted / (1.0 + radial);
    }

    // Verify residual convergence before projecting to pinhole.
    float fTheta2 = dot(fisheyeUndist, fisheyeUndist);
    float fTheta4 = fTheta2 * fTheta2;
    float fTheta6 = fTheta4 * fTheta2;
    float fTheta8 = fTheta4 * fTheta4;
    float fRadial = 0.0;
    if (modelId == OPENCV_FISHEYE) {
      fRadial = k1 * fTheta2 + k2 * fTheta4 + k3 * fTheta6 + k4 * fTheta8;
    } else if (modelId == SIMPLE_RADIAL_FISHEYE) {
      fRadial = k1 * fTheta2;
    } else if (modelId == RADIAL_FISHEYE) {
      fRadial = k1 * fTheta2 + k2 * fTheta4;
    }
    if (!(length(fisheyeUndist * (1.0 + fRadial) - distorted) <= 0.001)) {
      valid = false;
      return distorted;
    }

    // Step 2: Convert from fisheye to pinhole (NormalFromFisheye in COLMAP)
    // In fisheye space, θ = length(fisheyeUndist) represents the angle from optical axis
    // To convert to pinhole: scale by tan(θ)/θ
    return fisheyeToPinhole(fisheyeUndist, valid);
  }

  // THIN_PRISM_FISHEYE: fisheye + tangential + thin prism
  // Distortion order: 1) fisheye radial, 2) tangential + thin prism on scaled coords
  // Inverse order: 1) remove tangential + thin prism, 2) remove fisheye radial, 3) fisheye to pinhole
  if (modelId == THIN_PRISM_FISHEYE) {
    vec2 fisheyeUndist = distorted;

    for (int i = 0; i < 10; i++) {
      // First estimate what the fisheye-only point would be (before tangential/thin prism)
      float theta2 = fisheyeUndist.x * fisheyeUndist.x + fisheyeUndist.y * fisheyeUndist.y;
      float theta4 = theta2 * theta2;
      float theta6 = theta4 * theta2;
      float theta8 = theta4 * theta4;
      float radial = k1 * theta2 + k2 * theta4 + k3 * theta6 + k4 * theta8;

      // Compute tangential + thin prism delta at current estimate
      float x = fisheyeUndist.x;
      float y = fisheyeUndist.y;
      float r2d = x * x + y * y;
      float dx = 2.0 * p1 * x * y + p2 * (r2d + 2.0 * x * x) + sx1 * r2d;
      float dy = p1 * (r2d + 2.0 * y * y) + 2.0 * p2 * x * y + sy1 * r2d;

      // Remove tangential/thin prism, then remove radial
      if (abs(1.0 + radial) < 1e-12) {
        valid = false;
        return distorted;
      }
      vec2 withoutTangential = distorted - vec2(dx, dy);
      fisheyeUndist = withoutTangential / (1.0 + radial);
    }

    // Verify residual convergence before projecting to pinhole.
    {
      float theta2 = dot(fisheyeUndist, fisheyeUndist);
      float theta4 = theta2 * theta2;
      float theta6 = theta4 * theta2;
      float theta8 = theta4 * theta4;
      float radial = k1 * theta2 + k2 * theta4 + k3 * theta6 + k4 * theta8;
      float x = fisheyeUndist.x;
      float y = fisheyeUndist.y;
      float dx = x * radial + 2.0 * p1 * x * y + p2 * (theta2 + 2.0 * x * x) + sx1 * theta2;
      float dy = y * radial + p1 * (theta2 + 2.0 * y * y) + 2.0 * p2 * x * y + sy1 * theta2;
      if (!(length(vec2(x + dx, y + dy) - distorted) <= 0.001)) {
        valid = false;
        return distorted;
      }
    }

    return fisheyeToPinhole(fisheyeUndist, valid);
  }

  // RAD_TAN_THIN_PRISM_FISHEYE: 6-coeff radial scale in angle space, then
  // tangential + thin-prism on the radially-scaled (x,y).
  // NOTE: RAD_TAN_THIN_PRISM_FISHEYE is a fisheye model. resolveUndistortionMode()
  // always forces fisheye cameras to cropped mode, so this full-frame vertex-shader
  // branch is intentionally dead at runtime. The fixed-point inverse here is
  // deliberately simplified; see fisheyeRadTanStrategy.inverse in
  // src/utils/cameraUndistortion.ts for the accurate 2D Newton implementation.
  if (modelId == RAD_TAN_THIN_PRISM_FISHEYE) {
    vec2 uu = distorted; // initial guess

    for (int i = 0; i < 20; i++) {
      float theta2 = dot(uu, uu);
      float theta4 = theta2 * theta2;
      float theta6 = theta4 * theta2;
      float theta8 = theta4 * theta4;
      float theta10 = theta8 * theta2;
      float theta12 = theta10 * theta2;
      float thRadial = 1.0 + k1 * theta2 + k2 * theta4 + k3 * theta6
                           + k4 * theta8 + k5 * theta10 + k6 * theta12;
      float x = thRadial * uu.x;
      float y = thRadial * uu.y;
      float x2 = x * x;
      float y2 = y * y;
      float xy = x * y;
      float r2 = x2 + y2;
      float r4 = r2 * r2;
      // Tangential + thin-prism delta on (x,y) — COLMAP convention: p1=COLMAP p0, p2=COLMAP p1
      vec2 delta = vec2(
        p1 * (r2 + 2.0 * x2) + 2.0 * p2 * xy + sx1 * r2 + sy1 * r4,
        2.0 * p1 * xy + p2 * (r2 + 2.0 * y2) + sx2 * r2 + sy2 * r4
      );
      // Solve: distorted = thRadial * uu + delta  =>  uu = (distorted - delta) / thRadial
      if (abs(thRadial) < 1e-12) {
        valid = false;
        return distorted;
      }
      uu = (distorted - delta) / thRadial;
    }

    // Verify residual convergence before projecting to pinhole.
    {
      float theta2 = dot(uu, uu);
      float theta4 = theta2 * theta2;
      float theta6 = theta4 * theta2;
      float theta8 = theta4 * theta4;
      float theta10 = theta8 * theta2;
      float theta12 = theta10 * theta2;
      float thRadial = 1.0 + k1 * theta2 + k2 * theta4 + k3 * theta6
                           + k4 * theta8 + k5 * theta10 + k6 * theta12;
      float x = thRadial * uu.x;
      float y = thRadial * uu.y;
      float x2 = x * x;
      float y2 = y * y;
      float xy = x * y;
      float r2 = x2 + y2;
      float r4 = r2 * r2;
      vec2 delta = vec2(
        p1 * (r2 + 2.0 * x2) + 2.0 * p2 * xy + sx1 * r2 + sy1 * r4,
        2.0 * p1 * xy + p2 * (r2 + 2.0 * y2) + sx2 * r2 + sy2 * r4
      );
      if (!(length(vec2(x, y) + delta - distorted) <= 0.001)) {
        valid = false;
        return distorted;
      }
    }

    return fisheyeToPinhole(uu, valid);
  }

  // FOV model: exact closed-form inverse (COLMAP FOVCameraModel::Undistortion).
  if (modelId == FOV) {
    // omega -> 0 is the no-distortion limit; guard the 0/0 division.
    if (abs(omega) < 0.00001) {
      return distorted;
    }
    float tanHalfOmega = tan(omega / 2.0);
    float rd = length(distorted);
    if (rd < 0.00001) {
      // Exact L'Hopital limit as rd -> 0: omega / (2 * tan(omega / 2))
      return distorted * (omega / (2.0 * tanHalfOmega));
    }
    float arg = rd * omega;
    if (!(abs(arg) < 1.5707963 - 0.00001)) {
      valid = false; // past the tan() singularity
      return distorted;
    }
    return distorted * (tan(arg) / (rd * 2.0 * tanHalfOmega));
  }

  // DIVISION / SIMPLE_DIVISION: exact closed-form inverse (COLMAP CamFromImg w=1).
  //   undistorted = distorted / (1 + kDiv · |distorted|²)
  // Domain guard: for barrel distortion (kDiv < 0) denom vanishes at the horizon
  // r_d = 1/sqrt(|kDiv|) and turns negative beyond it — such rays have no flat-plane
  // pre-image, so blank them (mirrors the EUCM/FOV validity mechanism).
  if (modelId == SIMPLE_DIVISION || modelId == DIVISION) {
    float r2 = dot(distorted, distorted);
    float denom = 1.0 + kDiv * r2;
    if (denom <= 0.0) {
      valid = false;
      return distorted;
    }
    return distorted / denom;
  }

  // EUCM (id=16): exact closed-form inverse (COLMAP CamFromImg with w=1).
  //   radicand = 1 - (2·alpha - 1)·beta·r²
  //   helperDen = alpha·sqrt(radicand) + (1 - alpha)
  //   helper = (1 - alpha²·beta·r²) / helperDen
  //   undistorted = distorted / helper
  // Rays where radicand < 0 or !(helper > 0) are beyond the EUCM FOV. The
  // !(helper > 0) form also rejects the alpha=1, radicand=0 singularity where
  // helperDen=0 makes helper = 0/0 = NaN (helper <= 0 would pass NaN through).
  if (modelId == EUCM) {
    float r2 = dot(distorted, distorted);
    float radicand = 1.0 - (2.0 * alpha - 1.0) * beta * r2;
    if (radicand < 0.0) {
      valid = false;
      return distorted;
    }
    float gamma = 1.0 - alpha;
    float helperDen = alpha * sqrt(radicand) + gamma;
    float helper = (1.0 - alpha * alpha * beta * r2) / helperDen;
    if (!(helper > 0.0)) {
      valid = false;
      return distorted;
    }
    return distorted / helper;
  }

  // Perspective radial/tangential models: Newton's method on
  // f(u) = u + delta(u) = distorted, with Jacobian J = I + d(delta)/du.
  // (A plain fixed-point iteration converges only linearly and diverges for
  // strong barrel distortion; Newton is quadratic and stays accurate.)
  vec2 u = distorted;
  bool denValid = true;
  for (int i = 0; i < 15; i++) {
    float x = u.x;
    float y = u.y;
    float r2 = x * x + y * y;
    if (!(r2 < 1e12)) {
      denValid = false;
      break;
    }

    float R = 0.0;   // radial factor: delta_radial = u * R
    float Rp = 0.0;  // dR/d(r2)
    if (modelId == SIMPLE_RADIAL) {
      R = k1 * r2;
      Rp = k1;
    } else if (modelId == RADIAL) {
      R = k1 * r2 + k2 * r2 * r2;
      Rp = k1 + 2.0 * k2 * r2;
    } else if (modelId == OPENCV) {
      R = k1 * r2 + k2 * r2 * r2;
      Rp = k1 + 2.0 * k2 * r2;
    } else if (modelId == FULL_OPENCV) {
      float r4 = r2 * r2;
      float r6 = r4 * r2;
      float num = 1.0 + k1 * r2 + k2 * r4 + k3 * r6;
      float den = 1.0 + k4 * r2 + k5 * r4 + k6 * r6;
      if (abs(den) < 1e-12) {
        denValid = false;
        break;
      }
      R = num / den - 1.0;
      float numP = k1 + 2.0 * k2 * r2 + 3.0 * k3 * r4;
      float denP = k4 + 2.0 * k5 * r2 + 3.0 * k6 * r4;
      Rp = (numP * den - num * denP) / (den * den);
    }

    float dx = x * R;
    float dy = y * R;
    float j11 = 1.0 + R + 2.0 * x * x * Rp;
    float j12 = 2.0 * x * y * Rp;
    float j21 = 2.0 * x * y * Rp;
    float j22 = 1.0 + R + 2.0 * y * y * Rp;

    if (modelId == OPENCV || modelId == FULL_OPENCV) {
      dx += 2.0 * p1 * x * y + p2 * (r2 + 2.0 * x * x);
      dy += p1 * (r2 + 2.0 * y * y) + 2.0 * p2 * x * y;
      j11 += 2.0 * p1 * y + 6.0 * p2 * x;
      j12 += 2.0 * p1 * x + 2.0 * p2 * y;
      j21 += 2.0 * p1 * x + 2.0 * p2 * y;
      j22 += 6.0 * p1 * y + 2.0 * p2 * x;
    }

    vec2 g = vec2(x + dx, y + dy) - distorted;
    float det = j11 * j22 - j12 * j21;
    if (abs(det) > 0.000001) {
      vec2 stepv = vec2(j22 * g.x - j12 * g.y, j11 * g.y - j21 * g.x) / det;
      u -= stepv;
      if (dot(stepv, stepv) < 1e-12) {
        break;
      }
    } else {
      break;
    }
  }

  if (!denValid) {
    valid = false;
    return distorted;
  }

  // Evaluate residual and orientation-preserving Jacobian AFTER the final Newton
  // update. Rejects non-physical roots, NaN, and 180-deg-inverted branches.
  float fx = u.x;
  float fy = u.y;
  float fr2 = fx * fx + fy * fy;
  float fR = 0.0;
  float fRp = 0.0;
  if (modelId == SIMPLE_RADIAL) {
    fR = k1 * fr2;
    fRp = k1;
  } else if (modelId == RADIAL) {
    fR = k1 * fr2 + k2 * fr2 * fr2;
    fRp = k1 + 2.0 * k2 * fr2;
  } else if (modelId == OPENCV) {
    fR = k1 * fr2 + k2 * fr2 * fr2;
    fRp = k1 + 2.0 * k2 * fr2;
  } else if (modelId == FULL_OPENCV) {
    float fr4 = fr2 * fr2;
    float fr6 = fr4 * fr2;
    float num = 1.0 + k1 * fr2 + k2 * fr4 + k3 * fr6;
    float den = 1.0 + k4 * fr2 + k5 * fr4 + k6 * fr6;
    if (abs(den) < 1e-12) {
      valid = false;
      return distorted;
    }
    fR = num / den - 1.0;
    float numP = k1 + 2.0 * k2 * fr2 + 3.0 * k3 * fr4;
    float denP = k4 + 2.0 * k5 * fr2 + 3.0 * k6 * fr4;
    fRp = (numP * den - num * denP) / (den * den);
  }
  float fdx = fx * fR;
  float fdy = fy * fR;
  float fj11 = 1.0 + fR + 2.0 * fx * fx * fRp;
  float fj12 = 2.0 * fx * fy * fRp;
  float fj21 = 2.0 * fx * fy * fRp;
  float fj22 = 1.0 + fR + 2.0 * fy * fy * fRp;
  if (modelId == OPENCV || modelId == FULL_OPENCV) {
    fdx += 2.0 * p1 * fx * fy + p2 * (fr2 + 2.0 * fx * fx);
    fdy += p1 * (fr2 + 2.0 * fy * fy) + 2.0 * p2 * fx * fy;
    fj11 += 2.0 * p1 * fy + 6.0 * p2 * fx;
    fj12 += 2.0 * p1 * fx + 2.0 * p2 * fy;
    fj21 += 2.0 * p1 * fx + 2.0 * p2 * fy;
    fj22 += 6.0 * p1 * fy + 2.0 * p2 * fx;
  }
  float resid = length(vec2(fx + fdx, fy + fdy) - distorted);
  float fdet = fj11 * fj22 - fj12 * fj21;
  if (!(resid <= 0.001) || !(fdet > 0.0 && fj11 > 0.0 && fj22 > 0.0)) {
    valid = false;
  }
  return u;
}

void main() {
  vUv = uv;

  // Get this vertex's position in distorted normalized coordinates
  vec2 distortedNorm = uvToDistortedNormalized(uv);

  // Compute undistorted position. valid=false marks rays that cannot live on a
  // flat plane (wide fisheye / FOV singularity); the fragment shader discards them.
  bool valid;
  vec2 undistortedNorm = inverseDistort(distortedNorm, valid);
  vValid = valid ? 1.0 : 0.0;

  // Convert back to UV space
  float undistortedPx = undistortedNorm.x * fx + cx;
  float undistortedPy = undistortedNorm.y * fy + cy;
  float undistortedU = undistortedPx / imageWidth;
  float undistortedV = undistortedPy / imageHeight;

  // Compute new position using plane dimensions passed as uniforms
  // PlaneGeometry maps UV (0-1) to position (-width/2 to width/2)
  vec3 newPosition = position;
  newPosition.x = (undistortedU - 0.5) * planeWidth;
  newPosition.y = (undistortedV - 0.5) * planeHeight;

  gl_Position = projectionMatrix * modelViewMatrix * vec4(newPosition, 1.0);
}
`;

export const undistortionFragmentShader = `
precision highp float;

uniform sampler2D map;
uniform float opacity;
uniform vec3 color;
uniform bool undistortionEnabled;

// Camera model ID (matches COLMAP)
uniform int modelId;

// Image dimensions
uniform float imageWidth;
uniform float imageHeight;

// Camera intrinsics - up to 12 parameters
uniform float fx;
uniform float fy;
uniform float cx;
uniform float cy;
uniform float k1;
uniform float k2;
uniform float k3;
uniform float k4;
uniform float k5;
uniform float k6;
uniform float p1;
uniform float p2;
uniform float omega;  // FOV model parameter
uniform float sx1;    // Thin prism parameters
uniform float sy1;
uniform float sx2;    // RAD_TAN thin prism y-direction coefficients
uniform float sy2;
uniform float kDiv;   // Division model distortion coefficient
uniform float alpha;  // EUCM parameter
uniform float beta;   // EUCM parameter

varying vec2 vUv;

// Camera model constants (must match CameraModelId in colmap.ts)
const int SIMPLE_PINHOLE = 0;
const int PINHOLE = 1;
const int SIMPLE_RADIAL = 2;
const int RADIAL = 3;
const int OPENCV = 4;
const int OPENCV_FISHEYE = 5;
const int FULL_OPENCV = 6;
const int FOV = 7;
const int SIMPLE_RADIAL_FISHEYE = 8;
const int RADIAL_FISHEYE = 9;
const int THIN_PRISM_FISHEYE = 10;
const int RAD_TAN_THIN_PRISM_FISHEYE = 11;
const int SIMPLE_DIVISION = 12;
const int DIVISION = 13;
const int SIMPLE_FISHEYE = 14;
const int FISHEYE = 15;
const int EUCM = 16;

// Convert UV (0-1) to normalized camera coordinates
vec2 uvToNormalized(vec2 uv) {
  // UV goes from 0-1, convert to pixel coordinates
  float px = uv.x * imageWidth;
  float py = uv.y * imageHeight;

  // Convert to normalized camera coordinates (centered at principal point)
  float x = (px - cx) / fx;
  float y = (py - cy) / fy;

  return vec2(x, y);
}

// Convert normalized camera coordinates back to UV
vec2 normalizedToUv(vec2 normalized) {
  // Convert back to pixel coordinates
  float px = normalized.x * fx + cx;
  float py = normalized.y * fy + cy;

  // Convert to UV (0-1), with y=0 at the image's top row
  float u = px / imageWidth;
  float v = py / imageHeight;

  return vec2(u, v);
}

// ============ DISTORTION FUNCTIONS ============
// These compute the distortion delta for each model

// SIMPLE_RADIAL: du = u * k * r^2
vec2 distortSimpleRadial(vec2 p) {
  float r2 = dot(p, p);
  float radial = k1 * r2;
  return p * radial;
}

// RADIAL: du = u * (k1*r^2 + k2*r^4)
vec2 distortRadial(vec2 p) {
  float r2 = dot(p, p);
  float r4 = r2 * r2;
  float radial = k1 * r2 + k2 * r4;
  return p * radial;
}

// OPENCV: radial + tangential distortion
vec2 distortOpenCV(vec2 p) {
  float x = p.x;
  float y = p.y;
  float r2 = x * x + y * y;
  float r4 = r2 * r2;

  // Radial distortion
  float radial = k1 * r2 + k2 * r4;

  // Tangential distortion
  float dx = 2.0 * p1 * x * y + p2 * (r2 + 2.0 * x * x);
  float dy = p1 * (r2 + 2.0 * y * y) + 2.0 * p2 * x * y;

  return vec2(x * radial + dx, y * radial + dy);
}

// FULL_OPENCV: rational polynomial model
vec2 distortFullOpenCV(vec2 p, out bool valid) {
  float x = p.x;
  float y = p.y;
  float r2 = x * x + y * y;
  float r4 = r2 * r2;
  float r6 = r4 * r2;

  // Rational polynomial
  float num = 1.0 + k1 * r2 + k2 * r4 + k3 * r6;
  float denom = 1.0 + k4 * r2 + k5 * r4 + k6 * r6;
  if (!(abs(denom) >= 1e-12)) {
    valid = false;
    return vec2(0.0);
  }
  valid = true;
  float radial = num / denom - 1.0;

  // Tangential distortion
  float dx = 2.0 * p1 * x * y + p2 * (r2 + 2.0 * x * x);
  float dy = p1 * (r2 + 2.0 * y * y) + 2.0 * p2 * x * y;

  return vec2(x * radial + dx, y * radial + dy);
}

// FOV model distortion
vec2 distortFOV(vec2 p) {
  // omega -> 0 is the no-distortion limit; guard the 0/0 division.
  if (abs(omega) < 0.00001) return vec2(0.0);
  float twoTanHalf = 2.0 * tan(omega / 2.0);
  float r = length(p);
  if (r < 0.00001) {
    // Exact L'Hopital limit as r -> 0: 2 * tan(omega / 2) / omega
    return p * (twoTanHalf / omega - 1.0);
  }

  float rd = atan(r * twoTanHalf) / omega;
  float factor = rd / r - 1.0;

  return p * factor;
}

// OPENCV_FISHEYE: equidistant fisheye projection with k1-k4
// This computes the delta to go from perspective to fisheye projection
vec2 distortOpenCVFisheye(vec2 p) {
  float r = length(p);
  if (r < 0.00001) return vec2(0.0);

  float theta = atan(r);
  float theta2 = theta * theta;
  float theta4 = theta2 * theta2;
  float theta6 = theta4 * theta2;
  float theta8 = theta4 * theta4;

  float thetad = theta * (1.0 + k1 * theta2 + k2 * theta4 + k3 * theta6 + k4 * theta8);

  // The distorted point is p * (thetad / r)
  // So delta = p * (thetad/r - 1)
  return p * (thetad / r - 1.0);
}

// SIMPLE_RADIAL_FISHEYE: fisheye with single k parameter
vec2 distortSimpleRadialFisheye(vec2 p) {
  float r = length(p);
  if (r < 0.00001) return vec2(0.0);

  float theta = atan(r);
  float theta2 = theta * theta;

  float thetad = theta * (1.0 + k1 * theta2);
  float factor = thetad / r - 1.0;

  return p * factor;
}

// RADIAL_FISHEYE: fisheye with k1, k2
vec2 distortRadialFisheye(vec2 p) {
  float r = length(p);
  if (r < 0.00001) return vec2(0.0);

  float theta = atan(r);
  float theta2 = theta * theta;
  float theta4 = theta2 * theta2;

  float thetad = theta * (1.0 + k1 * theta2 + k2 * theta4);
  float factor = thetad / r - 1.0;

  return p * factor;
}

// THIN_PRISM_FISHEYE: fisheye + radial + tangential + thin prism.
// COLMAP evaluates the radial, tangential AND thin-prism terms in angle space
// (on the fisheye coords uu, radius == theta), not on the radially-scaled
// coords. Mirrors src/utils/cameraUndistortion.ts applyFisheyeDistortion.
vec2 distortThinPrismFisheye(vec2 p) {
  float r = length(p);
  if (r < 0.00001) return vec2(0.0);

  float theta = atan(r);
  vec2 uu = p * (theta / r); // angle-space coords (FisheyeFromNormal), radius theta
  float theta2 = dot(uu, uu);
  float theta4 = theta2 * theta2;
  float theta6 = theta4 * theta2;
  float theta8 = theta4 * theta4;
  float radial = k1 * theta2 + k2 * theta4 + k3 * theta6 + k4 * theta8;

  float x = uu.x;
  float y = uu.y;
  float dx = x * radial + 2.0 * p1 * x * y + p2 * (theta2 + 2.0 * x * x) + sx1 * theta2;
  float dy = y * radial + p1 * (theta2 + 2.0 * y * y) + 2.0 * p2 * x * y + sy1 * theta2;

  // Return delta from original perspective point p
  return vec2(uu.x + dx - p.x, uu.y + dy - p.y);
}

// RAD_TAN_THIN_PRISM_FISHEYE: fisheye projection + 6-coeff radial scale in
// angle space + tangential + thin-prism on the radially-scaled coords.
// Matches COLMAP's RAD_TAN_THIN_PRISM_FISHEYE::Distortion().
vec2 distortRadTanFisheye(vec2 p) {
  float r = length(p);
  if (r < 0.00001) return vec2(0.0);

  float theta = atan(r);  // FisheyeFromNormal
  vec2 uu = p * (theta / r);  // angle-space coord, radius = theta

  float theta2 = dot(uu, uu);  // = theta^2
  float theta4 = theta2 * theta2;
  float theta6 = theta4 * theta2;
  float theta8 = theta4 * theta4;
  float theta10 = theta8 * theta2;
  float theta12 = theta10 * theta2;

  float thRadial = 1.0 + k1 * theta2 + k2 * theta4 + k3 * theta6
                       + k4 * theta8 + k5 * theta10 + k6 * theta12;

  // Radially-scaled coords
  float x = thRadial * uu.x;
  float y = thRadial * uu.y;
  float x2 = x * x;
  float y2 = y * y;
  float xy = x * y;
  float r2 = x2 + y2;
  float r4 = r2 * r2;

  // Tangential on (x,y) — COLMAP convention: p1=COLMAP p0, p2=COLMAP p1
  // COLMAP: dx=2*p1*xy+p0*(r2+2*x2), dy=2*p0*xy+p1*(r2+2*y2)
  float dxTang = p1 * (r2 + 2.0 * x2) + 2.0 * p2 * xy;
  float dyTang = 2.0 * p1 * xy + p2 * (r2 + 2.0 * y2);

  // Thin-prism: x-direction (sx1, sy1), y-direction (sx2, sy2)
  float dxTp = sx1 * r2 + sy1 * r4;
  float dyTp = sx2 * r2 + sy2 * r4;

  // Return delta from original perspective point p
  return vec2(x + dxTang + dxTp - p.x, y + dyTang + dyTp - p.y);
}

// DIVISION / SIMPLE_DIVISION: exact closed-form forward (COLMAP ImgFromCam w=1).
//   distorted = r·p,  r = 2 / (1 + sqrt(1 − 4·rho2·kDiv))
// Returns the distortion delta (distorted − undistorted) = (r − 1)·p.
// If disc2 < 0 (outside the model's valid domain), sets valid = false so the
// fragment shader discards the pixel instead of snapping back to identity.
vec2 distortDivision(vec2 p, out bool valid) {
  float rho2 = dot(p, p);
  float disc2 = 1.0 - 4.0 * rho2 * kDiv;
  if (disc2 < 0.0) {
    valid = false;
    return vec2(0.0);
  }
  valid = true;
  float r = 2.0 / (1.0 + sqrt(disc2));
  return p * (r - 1.0);
}

// EUCM (id=16): exact closed-form forward (COLMAP ImgFromCam with w=1).
//   den = alpha * sqrt(beta * r² + 1) + (1 - alpha)
//   distorted = p / den
// Returns the distortion delta (distorted − undistorted) = p * (1/den − 1).
vec2 distortEUCM(vec2 p) {
  float r2 = dot(p, p);
  float den = alpha * sqrt(beta * r2 + 1.0) + (1.0 - alpha);
  return p * (1.0 / den - 1.0);
}

// Apply distortion based on model ID
vec2 applyDistortion(vec2 p, out bool valid) {
  valid = true;
  if (modelId == SIMPLE_PINHOLE || modelId == PINHOLE) {
    return vec2(0.0); // No distortion
  } else if (modelId == SIMPLE_RADIAL) {
    return distortSimpleRadial(p);
  } else if (modelId == RADIAL) {
    return distortRadial(p);
  } else if (modelId == OPENCV) {
    return distortOpenCV(p);
  } else if (modelId == OPENCV_FISHEYE) {
    return distortOpenCVFisheye(p);
  } else if (modelId == FULL_OPENCV) {
    return distortFullOpenCV(p, valid);
  } else if (modelId == FOV) {
    return distortFOV(p);
  } else if (modelId == SIMPLE_RADIAL_FISHEYE) {
    return distortSimpleRadialFisheye(p);
  } else if (modelId == RADIAL_FISHEYE) {
    return distortRadialFisheye(p);
  } else if (modelId == THIN_PRISM_FISHEYE) {
    return distortThinPrismFisheye(p);
  } else if (modelId == RAD_TAN_THIN_PRISM_FISHEYE) {
    return distortRadTanFisheye(p);
  } else if (modelId == SIMPLE_DIVISION || modelId == DIVISION) {
    return distortDivision(p, valid);
  } else if (modelId == SIMPLE_FISHEYE || modelId == FISHEYE) {
    // Pure equidistant fisheye (no polynomial distortion coefficients).
    // distortOpenCVFisheye with k1=k2=k3=k4=0 reduces to thetad=theta,
    // i.e. distorted_radius = atan(r) — the pure equidistant projection.
    return distortOpenCVFisheye(p);
  } else if (modelId == EUCM) {
    return distortEUCM(p);
  }
  return vec2(0.0);
}

// Given an undistorted (ideal perspective) coordinate, find the corresponding
// coordinate in the distorted (actual captured) image to sample from.
//
// For radial/tangential models: removes lens distortion aberrations
// For fisheye models: converts fisheye projection to perspective projection
//
// IMPORTANT: For fisheye cameras with wide FOV (>90 degrees), the edges of
// the perspective view will sample from the center of the fisheye image,
// and much of the fisheye image won't be visible. This is a fundamental
// limitation of projecting fisheye onto a flat perspective plane.
vec2 perspectiveToDistorted(vec2 undistorted, out bool valid) {
  valid = true;
  // For no-distortion models, return as-is
  if (modelId == SIMPLE_PINHOLE || modelId == PINHOLE) {
    return undistorted;
  }

  // COLMAP's distortion model: distorted = undistorted + delta(undistorted)
  // This is a direct computation, no iteration needed.
  return undistorted + applyDistortion(undistorted, valid);
}

void main() {
  vec2 sampleUv;

  if (undistortionEnabled && modelId != SIMPLE_PINHOLE && modelId != PINHOLE) {
    // Convert UV to normalized camera coordinates (perspective projection)
    vec2 normalized = uvToNormalized(vUv);

    // Find where to sample in the distorted image
    bool valid = true;
    vec2 distortedNormalized = perspectiveToDistorted(normalized, valid);
    if (!valid) {
      gl_FragColor = vec4(color, 0.0);
      return;
    }

    // Convert back to UV
    sampleUv = normalizedToUv(distortedNormalized);

    // Check bounds - NaN-rejecting check: if outside image or NaN, render as transparent.
    // This is common for fisheye undistortion where perspective FOV exceeds fisheye coverage.
    if (!(sampleUv.x >= 0.0 && sampleUv.x <= 1.0 && sampleUv.y >= 0.0 && sampleUv.y <= 1.0)) {
      gl_FragColor = vec4(color, 0.0);
      return;
    }
  } else {
    sampleUv = vUv;
  }

  vec4 texColor = texture2D(map, sampleUv);

  // The texture has colorSpace=SRGBColorSpace, so Three.js auto-converts sRGB->linear when sampling.
  // Use Three.js colorspace_fragment to convert back to sRGB for output (same as meshBasicMaterial).
  gl_FragColor = vec4(texColor.rgb, opacity);

  #include <colorspace_fragment>
}
`;

/**
 * Discard threshold for the interpolated per-vertex validity flag. vValid is 1.0
 * at valid vertices and 0.0 at invalid ones (rays past the FOV/fisheye
 * singularity), and interpolates across a triangle. A triangle that straddles the
 * validity boundary would otherwise stretch toward the invalid vertex's bogus
 * undistorted position. Requiring vValid ~ 1.0 blanks every fragment with any
 * meaningful contribution from an invalid vertex, so those mixed triangles are
 * dropped entirely rather than rendered stretched. Cost: a ~1-triangle-thick band
 * at the boundary is also blanked (sub-pixel at the 32x32 tessellation).
 */
export const FULLFRAME_VALID_DISCARD_THRESHOLD = 0.999;

/**
 * Fragment shader for full-frame undistortion mode.
 * Simply samples the texture at the original UV (distorted space).
 * The vertex shader has already moved vertices to undistorted positions.
 */
export const fullFrameFragmentShader = `
precision highp float;

uniform sampler2D map;
uniform float opacity;
uniform vec3 color;

varying vec2 vUv;
varying float vValid;

void main() {
  // Blank any fragment that draws on (or near) an invalid vertex. Using a
  // near-1.0 threshold discards whole triangles straddling the validity boundary
  // instead of cutting them along an arbitrary interpolated line and stretching
  // geometry toward the invalid vertex's bogus position.
  if (vValid < ${FULLFRAME_VALID_DISCARD_THRESHOLD}) {
    gl_FragColor = vec4(color, 0.0);
    return;
  }
  vec4 texColor = texture2D(map, vUv);
  gl_FragColor = vec4(texColor.rgb, opacity);
  #include <colorspace_fragment>
}
`;

export type { CameraIntrinsics } from '../types/colmap';

// ── Paired TS transcription of GLSL applyDistortion() active paths ─────────────
// KEEP IN SYNC WITH THE GLSL ABOVE (undistortionFragmentShader). Each helper
// below mirrors the corresponding GLSL distortion function line-for-line.
// applyDistortion() returns a delta (distorted − undistorted); each helper returns
// the full distorted point (p + delta) to match the DISTORTION_STRATEGIES API.
//
// Used exclusively by undistortionParity.test.ts to detect canonical↔GLSL
// divergence without requiring real WebGL (jsdom has no WebGL).
//
// RESIDUAL RISK: this is a transcription of the shader *string*, not the executed
// GLSL. Bugs present identically in both the shader and this transcription, or
// GLSL driver-specific behaviour, are not caught here. The structural exhaustiveness
// test (Part 1 of undistortionParity.test.ts) + a manual GPU check (Task 11) cover
// the remaining gap.
//
// 'perspective-radial' uses FULL_OPENCV (simpler sub-models reduce to it with zero
// higher-order coefficients). 'fisheye' uses THIN_PRISM_FISHEYE (simpler sub-models
// reduce to it with zero coefficients).
// The RAD_TAN vertex-shader inverse is intentionally out-of-scope: the full-frame
// path is disabled for fisheye cameras by resolveUndistortionMode().

// Mirrors distortFullOpenCV() — covers all perspective-radial sub-models.
function _glslFullOpenCV(p: Vec2, i: CameraIntrinsics): Vec2 {
  const x = p.x, y = p.y;
  const r2 = x * x + y * y;
  const r4 = r2 * r2;
  const r6 = r4 * r2;
  const num   = 1.0 + i.k1 * r2 + i.k2 * r4 + i.k3 * r6;
  const denom = 1.0 + i.k4 * r2 + i.k5 * r4 + i.k6 * r6;
  if (!(Math.abs(denom) >= 1e-12)) return { x: NaN, y: NaN };
  const radial = num / denom - 1.0;
  const dx = 2.0 * i.p1 * x * y + i.p2 * (r2 + 2.0 * x * x);
  const dy = i.p1 * (r2 + 2.0 * y * y) + 2.0 * i.p2 * x * y;
  return { x: x + x * radial + dx, y: y + y * radial + dy };
}

// Mirrors distortFOV().
function _glslFOV(p: Vec2, i: CameraIntrinsics): Vec2 {
  if (Math.abs(i.omega) < 0.00001) return { x: p.x, y: p.y };
  const twoTanHalf = 2.0 * Math.tan(i.omega / 2.0);
  const r = Math.hypot(p.x, p.y);
  if (r < 0.00001) {
    const f = twoTanHalf / i.omega;
    return { x: p.x * f, y: p.y * f };
  }
  const rd = Math.atan(r * twoTanHalf) / i.omega;
  const factor = rd / r - 1.0;
  return { x: p.x + p.x * factor, y: p.y + p.y * factor };
}

// Mirrors distortThinPrismFisheye() — covers all fisheye-class sub-models.
function _glslThinPrismFisheye(p: Vec2, i: CameraIntrinsics): Vec2 {
  const r = Math.hypot(p.x, p.y);
  if (r < 0.00001) return { x: p.x, y: p.y };
  const theta = Math.atan(r);
  const uux   = p.x * (theta / r);
  const uuy   = p.y * (theta / r);
  const theta2 = uux * uux + uuy * uuy; // = theta²
  const theta4 = theta2 * theta2;
  const theta6 = theta4 * theta2;
  const theta8 = theta4 * theta4;
  const radial = i.k1 * theta2 + i.k2 * theta4 + i.k3 * theta6 + i.k4 * theta8;
  const x = uux, y = uuy;
  const dx = x * radial + 2.0 * i.p1 * x * y + i.p2 * (theta2 + 2.0 * x * x) + i.sx1 * theta2;
  const dy = y * radial + i.p1 * (theta2 + 2.0 * y * y) + 2.0 * i.p2 * x * y + i.sy1 * theta2;
  // p + delta, where delta = vec2(uux + dx − p.x, uuy + dy − p.y)
  return { x: x + dx, y: y + dy };
}

// Mirrors distortRadTanFisheye().
function _glslRadTanFisheye(p: Vec2, i: CameraIntrinsics): Vec2 {
  const r = Math.hypot(p.x, p.y);
  if (r < 0.00001) return { x: p.x, y: p.y };
  const theta = Math.atan(r);
  const uux   = p.x * (theta / r);
  const uuy   = p.y * (theta / r);
  const theta2  = uux * uux + uuy * uuy; // = theta²
  const theta4  = theta2 * theta2;
  const theta6  = theta4 * theta2;
  const theta8  = theta4 * theta4;
  const theta10 = theta8 * theta2;
  const theta12 = theta10 * theta2;
  const thRadial = 1.0 + i.k1 * theta2 + i.k2 * theta4 + i.k3 * theta6
                       + i.k4 * theta8 + i.k5 * theta10 + i.k6 * theta12;
  const x  = thRadial * uux;
  const y  = thRadial * uuy;
  const x2 = x * x, y2 = y * y;
  const xy = x * y;
  const r2 = x2 + y2;
  const r4 = r2 * r2;
  // COLMAP convention: i.p1=COLMAP p0, i.p2=COLMAP p1
  const dxTang = i.p1 * (r2 + 2.0 * x2) + 2.0 * i.p2 * xy;
  const dyTang = 2.0 * i.p1 * xy + i.p2 * (r2 + 2.0 * y2);
  const dxTp = i.sx1 * r2 + i.sy1 * r4;
  const dyTp = i.sx2 * r2 + i.sy2 * r4;
  // p + delta, where delta = vec2(x + dxTang + dxTp − p.x, y + dyTang + dyTp − p.y)
  return { x: x + dxTang + dxTp, y: y + dyTang + dyTp };
}

// Mirrors distortDivision().
function _glslDivision(p: Vec2, i: CameraIntrinsics): Vec2 {
  const rho2 = p.x * p.x + p.y * p.y;
  const disc2 = 1.0 - 4.0 * rho2 * i.kDiv;
  if (disc2 < 0.0) return { x: NaN, y: NaN }; // disc2 < 0 → invalid (GLSL sets valid = false and discards)
  const r = 2.0 / (1.0 + Math.sqrt(disc2));
  return { x: p.x * r, y: p.y * r };
}

// Mirrors distortEUCM().
function _glslEUCM(p: Vec2, i: CameraIntrinsics): Vec2 {
  const r2  = p.x * p.x + p.y * p.y;
  const den = i.alpha * Math.sqrt(i.beta * r2 + 1.0) + (1.0 - i.alpha);
  return { x: p.x / den, y: p.y / den };
}

/**
 * TS transcription of the fragment-shader `applyDistortion()` active path,
 * dispatched by projectionClass. Returns the full distorted coordinate
 * (undistorted + delta), matching the `DISTORTION_STRATEGIES[cls].forward` API.
 *
 * KEEP IN SYNC WITH THE GLSL ABOVE (undistortionFragmentShader).
 */
export function glslForwardReference(cls: ProjectionClass, p: Vec2, i: CameraIntrinsics): Vec2 {
  switch (cls) {
    case 'perspective-radial': return _glslFullOpenCV(p, i);
    case 'fov':                return _glslFOV(p, i);
    case 'fisheye':            return _glslThinPrismFisheye(p, i);
    case 'fisheye-radtan':     return _glslRadTanFisheye(p, i);
    case 'division':           return _glslDivision(p, i);
    case 'eucm':               return _glslEUCM(p, i);
    case 'none':
    case 'spherical':          return { x: p.x, y: p.y };
  }
}

// ── Paired TS transcription of GLSL inverseDistort() active paths ──────────────
// KEEP IN SYNC WITH THE GLSL inverseDistort ABOVE (fullFrameVertexShader). Each
// helper below mirrors the corresponding GLSL branch line-for-line.
//
// Active paths covered (non-fisheye cameras in full-frame mode only):
//   perspective-radial: Newton's method, 15 iterations (FULL_OPENCV rational formula
//                        covers SIMPLE_RADIAL/RADIAL/OPENCV via zero-coeff reduction;
//                        tangential terms always included, they vanish when p1=p2=0).
//   fov:       exact closed-form
//   division:  exact closed-form
//   eucm:      exact closed-form
//
// EXPLICITLY EXCLUDED: fisheye / fisheye-radtan vertex inverse.
// resolveUndistortionMode() always forces fisheye cameras to cropped mode, so the
// full-frame vertex shader (and its fisheye inverseDistort branches) are DEAD CODE
// for those camera families. Testing dead branches adds noise without catching real
// active-path divergences.

// Mirrors the perspective-radial Newton loop in inverseDistort() — 15 iterations,
// FULL_OPENCV rational formula (covers SIMPLE_RADIAL, RADIAL, OPENCV, FULL_OPENCV
// via zero higher-order coefficients; tangential block always applied — it vanishes
// exactly when p1=p2=0, matching the GLSL "if (modelId == OPENCV || FULL_OPENCV)"
// guard for those sub-models).
function _glslInverseDistortPerspectiveRadial(
  distorted: Vec2,
  i: CameraIntrinsics,
): { x: number; y: number; valid: boolean } {
  let ux = distorted.x;
  let uy = distorted.y;
  let denValid = true;
  for (let iter = 0; iter < 15; iter++) {
    const x = ux, y = uy;
    const r2 = x * x + y * y;
    if (!(r2 < 1e12)) {
      denValid = false;
      break;
    }
    const r4 = r2 * r2;
    const r6 = r4 * r2;
    const num = 1.0 + i.k1 * r2 + i.k2 * r4 + i.k3 * r6;
    const den = 1.0 + i.k4 * r2 + i.k5 * r4 + i.k6 * r6;
    if (!Number.isFinite(den) || Math.abs(den) < 1e-12) {
      denValid = false;
      break;
    }
    const R = num / den - 1.0;
    const numP = i.k1 + 2.0 * i.k2 * r2 + 3.0 * i.k3 * r4;
    const denP = i.k4 + 2.0 * i.k5 * r2 + 3.0 * i.k6 * r4;
    const Rp = (numP * den - num * denP) / (den * den);
    let dx = x * R;
    let dy = y * R;
    let j11 = 1.0 + R + 2.0 * x * x * Rp;
    let j12 = 2.0 * x * y * Rp;
    let j21 = 2.0 * x * y * Rp;
    let j22 = 1.0 + R + 2.0 * y * y * Rp;
    // Tangential — mirrors GLSL "if (modelId == OPENCV || modelId == FULL_OPENCV)";
    // vanishes exactly when p1=p2=0 (SIMPLE_RADIAL, RADIAL sub-models).
    dx += 2.0 * i.p1 * x * y + i.p2 * (r2 + 2.0 * x * x);
    dy += i.p1 * (r2 + 2.0 * y * y) + 2.0 * i.p2 * x * y;
    j11 += 2.0 * i.p1 * y + 6.0 * i.p2 * x;
    j12 += 2.0 * i.p1 * x + 2.0 * i.p2 * y;
    j21 += 2.0 * i.p1 * x + 2.0 * i.p2 * y;
    j22 += 6.0 * i.p1 * y + 2.0 * i.p2 * x;
    const gx = x + dx - distorted.x;
    const gy = y + dy - distorted.y;
    const det = j11 * j22 - j12 * j21;
    if (Math.abs(det) > 0.000001) {
      const stepX = (j22 * gx - j12 * gy) / det;
      const stepY = (j11 * gy - j21 * gx) / det;
      ux -= stepX;
      uy -= stepY;
      if (stepX * stepX + stepY * stepY < 1e-12) {
        break;
      }
    } else {
      break;
    }
  }
  if (!denValid) {
    return { x: distorted.x, y: distorted.y, valid: false };
  }
  // Post-update residual & orientation-preserving branch verification
  const fx = ux, fy = uy;
  const fr2 = fx * fx + fy * fy;
  const fr4 = fr2 * fr2;
  const fr6 = fr4 * fr2;
  const num = 1.0 + i.k1 * fr2 + i.k2 * fr4 + i.k3 * fr6;
  const den = 1.0 + i.k4 * fr2 + i.k5 * fr4 + i.k6 * fr6;
  if (!Number.isFinite(den) || Math.abs(den) < 1e-12) {
    return { x: distorted.x, y: distorted.y, valid: false };
  }
  const fR = num / den - 1.0;
  const numP = i.k1 + 2.0 * i.k2 * fr2 + 3.0 * i.k3 * fr4;
  const denP = i.k4 + 2.0 * i.k5 * fr2 + 3.0 * i.k6 * fr4;
  const fRp = (numP * den - num * denP) / (den * den);
  const fdx = fx * fR + 2.0 * i.p1 * fx * fy + i.p2 * (fr2 + 2.0 * fx * fx);
  const fdy = fy * fR + i.p1 * (fr2 + 2.0 * fy * fy) + 2.0 * i.p2 * fx * fy;
  const fj11 = 1.0 + fR + 2.0 * fx * fx * fRp + 2.0 * i.p1 * fy + 6.0 * i.p2 * fx;
  const fj12 = 2.0 * fx * fy * fRp + 2.0 * i.p1 * fx + 2.0 * i.p2 * fy;
  const fj21 = 2.0 * fx * fy * fRp + 2.0 * i.p1 * fx + 2.0 * i.p2 * fy;
  const fj22 = 1.0 + fR + 2.0 * fy * fy * fRp + 6.0 * i.p1 * fy + 2.0 * i.p2 * fx;
  const resid = Math.hypot(fx + fdx - distorted.x, fy + fdy - distorted.y);
  const fdet = fj11 * fj22 - fj12 * fj21;
  const valid = resid <= 0.001 && fdet > 0.0 && fj11 > 0.0 && fj22 > 0.0;
  return { x: ux, y: uy, valid };
}

// Mirrors the FOV branch of inverseDistort().
function _glslInverseDistortFOV(
  distorted: Vec2,
  i: CameraIntrinsics,
): { x: number; y: number; valid: boolean } {
  if (Math.abs(i.omega) < 0.00001) {
    return { x: distorted.x, y: distorted.y, valid: true };
  }
  const tanHalfOmega = Math.tan(i.omega / 2.0);
  const rd = Math.hypot(distorted.x, distorted.y);
  if (rd < 0.00001) {
    const scale = i.omega / (2.0 * tanHalfOmega);
    return { x: distorted.x * scale, y: distorted.y * scale, valid: true };
  }
  const arg = rd * i.omega;
  if (!(Math.abs(arg) < 1.5707963 - 0.00001)) {
    return { x: distorted.x, y: distorted.y, valid: false }; // past the tan() singularity
  }
  const scale = Math.tan(arg) / (rd * 2.0 * tanHalfOmega);
  return { x: distorted.x * scale, y: distorted.y * scale, valid: true };
}

// Mirrors the DIVISION / SIMPLE_DIVISION branch of inverseDistort().
function _glslInverseDistortDivision(
  distorted: Vec2,
  i: CameraIntrinsics,
): { x: number; y: number; valid: boolean } {
  const r2 = distorted.x * distorted.x + distorted.y * distorted.y;
  const denom = 1.0 + i.kDiv * r2;
  // Domain guard: denom <= 0 is the division-model horizon (barrel kDiv < 0);
  // blank the ray to match the GLSL branch and the canonical strategy.
  if (denom <= 0.0) {
    return { x: distorted.x, y: distorted.y, valid: false };
  }
  return { x: distorted.x / denom, y: distorted.y / denom, valid: true };
}

// Mirrors the EUCM branch of inverseDistort().
function _glslInverseDistortEUCM(
  distorted: Vec2,
  i: CameraIntrinsics,
): { x: number; y: number; valid: boolean } {
  const r2 = distorted.x * distorted.x + distorted.y * distorted.y;
  const radicand = 1.0 - (2.0 * i.alpha - 1.0) * i.beta * r2;
  if (radicand < 0.0) {
    return { x: distorted.x, y: distorted.y, valid: false };
  }
  const gamma = 1.0 - i.alpha;
  const helperDen = i.alpha * Math.sqrt(radicand) + gamma;
  const helper = (1.0 - i.alpha * i.alpha * i.beta * r2) / helperDen;
  // NaN-safe rejection: !(helper > 0) rejects the alpha=1, radicand=0 singularity
  // (helperDen=0 → helper = 0/0 = NaN) that `helper <= 0` passes through.
  if (!(helper > 0.0)) {
    return { x: distorted.x, y: distorted.y, valid: false };
  }
  return { x: distorted.x / helper, y: distorted.y / helper, valid: true };
}

/**
 * TS transcription of the vertex-shader `inverseDistort()` active paths for
 * non-fisheye cameras in full-frame mode, dispatched by projectionClass.
 * Returns { x, y, valid } matching the `DISTORTION_STRATEGIES[cls].inverse` API.
 *
 * KEEP IN SYNC WITH THE GLSL inverseDistort ABOVE (fullFrameVertexShader).
 *
 * NOTE: fisheye / fisheye-radtan return identity here — resolveUndistortionMode()
 * always forces fisheye cameras to cropped mode, making those vertex-shader inverse
 * branches dead code at runtime. They are intentionally not transcribed.
 */
export function glslInverseReference(
  cls: ProjectionClass,
  d: Vec2,
  i: CameraIntrinsics,
): { x: number; y: number; valid: boolean } {
  switch (cls) {
    case 'perspective-radial': return _glslInverseDistortPerspectiveRadial(d, i);
    case 'fov':                return _glslInverseDistortFOV(d, i);
    case 'division':           return _glslInverseDistortDivision(d, i);
    case 'eucm':               return _glslInverseDistortEUCM(d, i);
    case 'none':
    case 'fisheye':
    case 'fisheye-radtan':
    case 'spherical':          return { x: d.x, y: d.y, valid: true };
  }
}
