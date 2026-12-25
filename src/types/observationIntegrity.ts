export interface ObservationIntegrity {
  status: 'valid' | 'invalid' | 'unavailable';
  checkedTracks: number;
  checkedObservations: number;
  issues: {
    missingImage: number;
    invalidIndex: number;
    conflictingPoint: number;
    duplicateTrack: number;
    missingTrack: number;
    nonfiniteTrackedXY: number;
  };
  example?: string;
}
