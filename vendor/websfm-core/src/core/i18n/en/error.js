// Errors the user can act on (userError, core/i18n/msg.js): what is missing and what to
// do. Errors that only describe a file or an internal limit stay English, like the logs.
export default {
  chooseFilmSensor: 'Choose a film sensor',
  setScanPitch: 'Sensor {sensor}: set the scan pixel size (mm/px) first',
  setFocalMm: 'Sensor {sensor}: set the focal length in mm first',
  rasterUnavailable: 'The pixel data of "{name}" is unavailable: import it again',
  rawRasterUnavailable: 'The raw pixels of this raster are unavailable: import the original raster again',
  demNoGrid: '{label}: could not rasterise the cloud (needs a denser cloud or a smaller GSD)',
  orthoNoPlane: 'Orthophoto: could not fit a plane (needs at least three spread points)',
  findGcps: {
    needsWeights: '{detector} and its LightGlue weights are needed for the coarse look',
    needsOrthoRaster: 'Build an orthophoto and choose a reference raster first',
    needsOrthoDem: 'Build an orthophoto and choose a reference DEM first',
    refUnavailable: 'The original reference raster is unavailable: import it again',
    terrainProjected: 'Terrain matching needs a reference DEM in a projected (metric) CRS',
  },
  demLayerCrs: 'Limiting the comparison to a layer needs a DEM in a CRS',
  coreg: {
    needsDems: 'Co-register DEM needs a DEM and a reference DEM',
    rebuild: '{label}: the DEM was built before the georeference last changed; rebuild it first',
  },
  metashape: {
    zipMissing: '{base}project.zip is missing: pick the folder that holds the .psx and its .files folder',
    pickPsz: 'Pick a .psz file, or the folder that holds a .psx and its .files folder',
  },
  terrain: {
    noCrs: 'The DEM has no coordinate system to find the terrain under it',
    noLonLat: 'The DEM cannot be placed in longitude/latitude',
    pastLat: 'The background terrain stops at 85° latitude, short of this DEM',
    unread: 'The background terrain could not be read',
    unreadWhy: 'The background terrain could not be read: {why}',
  },
  texture: {
    noCameras: 'No registered cameras to texture from',
    unseen: 'No registered photo sees this mesh: is it in the model frame of the cameras?',
  },
  selection: {
    fewObs: 'The selection would leave a camera with fewer than six observations',
    disconnect: 'The selection would disconnect the camera network',
    none: 'No points selected',
    sixPoints: 'The selection must leave at least six points',
  },
  model: {
    fewObs: 'The model would leave a camera with fewer than six observations',
    disconnect: 'The model would disconnect the camera network',
    sixPoints: 'The model needs at least six points with two or more observations',
    noAnchor: 'No GCPs or camera positions to hold the model to; the original model is unchanged',
  },
  lasLimit: 'LAS/LAZ import exceeds the 1 GiB working-memory limit; split or subsample the cloud first',
  copernicus: {
    noCrs: 'The DEM has no coordinate system: georeference the model and build the DEM in the project CRS',
    noArea: 'The project has no camera positions or GCPs to fetch the Copernicus DEM around',
    antimeridian:
      'The area reaches across the 180° meridian, where the Copernicus DEM cannot be joined into one reference; import a reference DEM of the area instead',
    noTile: 'The Copernicus DEM has no tile over this area (open sea has none)',
    offline: 'Copernicus DEM: no connection to the Planetary Computer',
  },
  clipTooLarge:
    'The clip area spans {w, number}×{h, number} px of the orthophoto; a clip holds at most {max, number} px. Clip a smaller area, or export the COG and clip it in a GIS',
  colmapMissing: 'No COLMAP database or complete sparse model was found',
  projectOpenElsewhere: 'This project is already open in another tab. Close it there before opening it here.',
  findGcpsLocal:
    'The polygons of “{name}” are in local coordinates, which do not say where on the ground they lie. Set the project CRS first, or choose Auto as the search area.',
  findGcpsNoPrior:
    'Terrain matching needs a starting position: footprints of near-vertical photos, GPS, or a georeferenced orthophoto',
  exportNoPoints: 'No point is left after the Points filters: tick more classes, or untick Only inside the Region',
  // A project folder that cannot be used (stores/useProjectsStore.js, core/io/folderProject.js),
  // shown under a toast's title or in the reconnect dialog.
  folder: {
    linkLost: 'the folder link was lost — pick the folder again',
    noPermission: 'permission to read the folder was not granted',
    gone: 'the folder is no longer there — pick it again',
    projectNotFound: 'project not found',
    alreadyInFolder: 'that project is already in a folder',
    alreadyInBrowser: 'that project is already in browser storage',
    connectFirst: 'connect to the folder first',
    copyUnverified: 'copy did not verify ({copied, number}/{total, number} files)',
    copyUnverifiedBrowser:
      'copy did not verify ({copied, number}/{total, number} files) — the project was left in browser storage',
    copyUnverifiedFolder:
      'copy did not verify ({copied, number}/{total, number} files) — the project was left in its folder',
    empty: 'that folder is empty — create a new project in it instead',
    foreign: 'that folder does not contain a WebSfM project (no project.json)',
    hasProject: 'that folder already holds a WebSfM project — open it instead of creating a new one',
    notEmpty: 'that folder is not empty',
  },
}
