export type {
  ModelExportFormat,
  PointCloudConfig,
  CameraConfig,
  UIConfig,
  ExportConfig,
  RigConfig,
  AppConfiguration,
  PartialAppConfiguration,
} from '../../types/viewerConfig';
import type { PartialAppConfiguration } from '../../types/viewerConfig';

export const CONFIG_VERSION = 1;

export interface ConfigValidationError {
  path: string;
  message: string;
  value?: unknown;
}

export interface ConfigValidationResult {
  valid: boolean;
  errors: ConfigValidationError[];
  config: PartialAppConfiguration | null;
}
