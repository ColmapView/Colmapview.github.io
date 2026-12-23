// Reconstruct ▸ Sparse Model (components/modals/pipeline/ReconstructModal.vue).
export default {
  preset: {
    low: { label: 'Low', blurb: 'Faster · looser gate, fewer bundle adjustment iterations' },
    medium: { label: 'Medium', blurb: 'Balanced default for most projects' },
    high: { label: 'High', blurb: 'Slower · tighter gate, more bundle adjustment iterations' },
  },
  // Photos that look like scanned film, their sensors not classified (core/sensors/filmGuess.js).
  // {why}: the signs, sidebar.sensors.filmSign.*.
  filmGuess: {
    text:
      '{n, plural, one {# photo looks} other {# photos look}} like scanned film ({why}), but ' +
      '{groups, plural, one {its sensor is} other {their # sensors are}} not set to Film: the focal starts from ' +
      'a digital camera’s guess, far too long for an aerial film camera. As film, it starts from a 6-inch lens on ' +
      '9-inch film, and self-calibration refines it.',
    film: 'Treat as film',
    digital: 'They are digital',
  },
  title: 'Sparse Reconstruction',
  titleGcp: 'Adjust with Ground Control',
  adjustIntro:
    'Rebuild the sparse model with the eligible GCPs included in bundle adjustment. When it succeeds, the model will ' +
    'automatically be fitted to the project CRS.',
  model: 'Model',
  mode: 'Mode',
  modes: { add: 'Add to the model', rebuild: 'Rebuild' },
  existingCameras: 'Existing cameras',
  existing: { auto: 'Auto (recommended)', fixed: 'Fixed', refined: 'Refined' },
  step: {
    register: 'Register images',
    ba: 'Bundle adjustment',
    calibration: 'Self-calibration',
    rollingShutter: 'Rolling shutter',
    rig: 'Camera rig',
    refraction: 'Atmospheric refraction',
  },
  minMatches: 'Min correspondences',
  minMatchesHint: 'Minimum 3D–2D pairs required to register a new camera via PnP.',
  pts: 'pts',
  reprj: 'Reprojection threshold',
  reprjHint:
    'Inlier threshold for camera-pose RANSAC. Lower = stricter. Measured at the detection resolution, so it scales ' +
    'automatically on downscaled images.',
  detectionPx: 'detection px',
  baIterations: 'Bundle adjustment iterations',
  baIterationsHint: 'Bundle-adjustment iterations per pass. 0 skips bundle adjustment — and with it self-calibration.',
  selfCal: 'Self-calibration',
  selfCalOption: {
    auto: 'Auto (recommended)',
    none: 'Off — use sensor table',
    f: 'Focal length',
    fcxcy: 'Focal + principal point',
    fk1: 'Focal + radial k1',
    fcxcyk123: 'Focal + principal point + k1,k2,k3',
    fcxcyk1234: 'Focal + principal point + k1–k4 (fisheye)',
    fcxcyk123pb: 'Full frame: + p1, p2, b1, b2',
  },
  selfCalHint: {
    auto:
      'Per camera group: one with a calibrated lens keeps it; the others solve focal + k1, then k2 / principal point / ' +
      'k3 (k4 on a four-term fisheye) as their own photos allow. Fixed ticks in the Sensors table are always held. ' +
      'Best for EXIF-only cameras and film scans.',
    none: 'Trust the sensor table as-is; bundle adjustment does not touch intrinsics.',
    f: 'Solve one shared focal length per sensor.',
    fcxcy: 'Solve focal length and principal point per sensor.',
    fk1: 'Solve focal length and the first radial distortion coefficient.',
    fcxcyk123: 'Solve focal, principal point and all three radial coefficients (needs many well-spread views).',
    fcxcyk1234:
      'Solve focal, principal point and all four fisheye terms of a Fisheye (k1–k4) lens; on any other lens the ' +
      'same as k1,k2,k3.',
    fcxcyk123pb:
      'Solve focal, principal point, k1–k3, the decentring p1, p2 and the frame terms b1 (affinity) and b2 ' +
      '(non-orthogonality), as Metashape’s full calibration does. Needs a strong calibration block; a film scan’s ' +
      'fiducials already take its affinity out. Check the result against checkpoints.',
  },
  rollingShutter: 'Rolling shutter',
  rollingShutterOption: { off: 'Off', on: 'Estimate the readout time' },
  rig: 'Multispectral rig',
  rigOption: { on: 'One pose per capture', off: 'One pose per photo' },
  refraction: 'Atmospheric refraction',
  refractionOption: { on: 'Correct', off: 'Off' },
  guidedMatching: 'Guided matching',
  guidedMatchingOption: { off: 'Off', on: 'Search the pairs again' },
  fixedWhileAdding: 'Fixed while adding images to the model: Rebuild to change it',
  needsBa: 'Needs bundle adjustment: set its iterations above 0',
  noRig: 'No multispectral camera rig among the images',
  cancel: 'Cancel',
  run: { gcp: 'Adjust & Georeference', add: 'Add Images', rebuild: 'Run Reconstruction' },
  // The step effects (core/stepEffects/sparse.js).
  effect: {
    add: {
      register:
        "{n, plural, one {# new image} other {# new images}} can join the model's {cams, plural, one {# camera} other {# cameras}}. " +
        'An image is added once at least {min, number} of its tie points see points already in it, and RANSAC finds its pose ' +
        'from them to within {px, number} px at the detection resolution.',
      ba: "The new cameras and the points they see are refined, up to {it, plural, one {# iteration} other {# iterations}} each time; the model's cameras hold them in place.",
      baOff: 'Off: the new cameras keep the poses registration found.',
      calibration: "Off while adding images: every camera keeps the model's calibration.",
      rollingShutter: 'Off while adding images: the new cameras are solved as a global shutter.',
      rig: 'Off while adding images: every new photo gets a pose of its own.',
      refraction: "Off while adding images: the model's photos keep their correction, the new ones get none.",
    },
    register: {
      noPairs: 'Match features first: images join the model through their matched pairs.',
      on:
        '{n, plural, one {# image} other {# images}} linked by {pairs, plural, one {# matched pair} other {# matched pairs}} can join the model. ' +
        'An image is added once at least {min, number} of its tie points see points already in it, and RANSAC finds its pose ' +
        'from them to within {px, number} px at the detection resolution.',
      guided:
        '{line} Once the photos are placed, each pair is searched again along the line where a feature’s partner must lie.',
    },
    ba: {
      on: 'Cameras and points are refined together, up to {it, plural, one {# iteration} other {# iterations}} each time the model is adjusted.',
      off: 'Off: poses and points are never refined together, and self-calibration does not run.',
    },
    sensors: ' ({n, plural, one {# sensor} other {# sensors}})',
    calibration: {
      notUsed: 'Not used: it runs inside bundle adjustment, which is off.',
      none: "Off: the sensor table's calibration is used as it is{per}.",
      reason: 'This project{per}: {reason}',
      auto: 'Per camera group{per}: a calibrated lens is kept, the others are solved, more terms as the model grows.',
      solved: 'Solved for each sensor{per}: {terms}.',
      loose:
        '{line} Nothing holds the block’s shape: with no GCPs or camera positions, the solved distortion can bend the ' +
        'whole block into a dome or a bowl over flat ground. Add control, or choose Off, if the block must stay flat.',
    },
    terms: {
      f: 'the focal length',
      fc: 'the focal length and principal point',
      fk1: 'the focal length and radial k1',
      fck3: 'the focal length, principal point and radial k1–k3',
      fck4: 'the focal length, principal point and k1–k4 on a fisheye lens (k1–k3 on any other)',
      fck3pb: 'the focal length, principal point, k1–k3, p1, p2 and the frame’s b1, b2',
    },
    rollingShutter: {
      off: 'Off: every row of a photo is taken as read at the same instant, right for a mechanical or global shutter.',
      notUsed: 'Not used: the readout time is estimated inside bundle adjustment, which is off.',
      none: "Nothing to estimate: no image has a capture time, which the cameras' motion is taken from.",
      few: "Nothing to estimate: only {n, plural, one {# image has} other {# images have}} a capture time, which the cameras' motion is taken from.",
      on:
        "{n, plural, one {# image} other {# images}} with a capture time: each camera's motion is taken from the photos " +
        'taken just before and after it, and each camera group gets a readout time, kept where it lowers the error.',
    },
    rig: {
      none: 'No multispectral camera among the photos: every photo gets a pose of its own.',
      off: 'Off: each of the {bands, number} band photos of a {label} capture gets a pose of its own.',
      on:
        '{captures, plural, one {# {label} capture} other {# {label} captures}}: the {bands, number} band photos of a capture share one ' +
        'pose, each band at its lens offset to {reference}, refined from the photos; ' +
        "a band that matches nothing (thermal) takes its capture's pose.{others}",
      reference: 'the reference band',
      others: ' (and {n, plural, one {# other camera} other {# other cameras}})',
    },
    refraction: {
      off: 'Off: every ray is taken as straight, as most software does.',
      notUsed: 'Not used: the correction is made inside bundle adjustment, which is off.',
      on:
        'Once GCPs or camera positions place the model, each photo taken high above the ground has the bend of ' +
        'the air removed ray by ray, oblique photos up to the horizon; drone photos are left as they are.',
    },
    splits: {
      one: '{label} may hold photos of {groups, number} cameras, which would share one calibration: split it in Sensors first (right-click it, then Split camera group…).',
      many: '{label} and {n, plural, one {# other camera group} other {# other camera groups}} may each hold photos of more than one camera, which would share one calibration: split them in Sensors first (right-click each, then Split camera group…).',
    },
    mode: {
      replace:
        'A new model from every image replaces the one with {n, plural, one {# camera} other {# cameras}}' +
        '{products, select, yes {; depth maps and the georeference are retired, and what was built is kept, marked outdated.} other {; its depth maps and georeference, if any, are retired.}}',
      blocked: 'Cannot add: {why}.',
      fixed:
        '{n, plural, one {# new image joins} other {# new images join}} the model; its {cams, plural, one {# camera stays where it is} other {# cameras stay where they are}}' +
        '{products, select, yes {, so depth maps, clouds and rasters built from them stay current} other {}}' +
        '{auto, select, yes { (Auto: something was built from them).} other {.}}',
      refined:
        '{n, plural, one {# new image joins} other {# new images join}} the model, then Optimize cameras refines every camera with them' +
        '{products, select, yes {; depth maps and the georeference are retired, and what was built is marked outdated} other {}}' +
        '{auto, select, yes { (Auto: nothing was built from the model yet).} other {.}}',
    },
    // Why Add to the model cannot run (core/sfm/extendModel.js extensionBlocker).
    blocker: {
      noModel: 'there is no sparse model yet',
      imported: 'an imported model keeps no observations to build on',
      noPixels: 'the model keeps no image observations; rebuild it once',
      nothingNew: 'every image with features is already in the model',
    },
  },
  short: {
    add: {
      register: '{n, plural, one {# new image} other {# new images}}',
      ba: 'new cameras only',
      calibration: "the model's",
    },
    matchFirst: 'match first',
    register: '{n, plural, one {# image} other {# images}} · {px, number} px',
    guided: '{line} · guided',
    ba: '≤ {n, plural, one {# iteration} other {# iterations}}',
    notUsed: 'not used',
    auto: 'auto',
    noControl: '{cal} · no control',
    noTimes: 'no capture times',
    readout: 'readout estimated',
    noRig: 'no rig',
    captures: '{n, plural, one {# capture} other {# captures}}',
    corrected: 'corrected',
  },
}
