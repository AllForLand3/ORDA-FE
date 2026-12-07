import type { GeoJsonLineString } from '@/shared/types/geojson';

import type { TerrainAnalysisSample, TerrainAnalysisSummary } from './terrainAnalysis';

export interface RouteElevationRequest {
  mountainId: string;
  demId: string;
  sampleIntervalM: number;
  geometry: GeoJsonLineString;
}

export interface RouteElevationResponse {
  mountainId: string;
  demId: string;
  demName: string;
  resolutionM: number;
  sampleIntervalM: number;
  lengthM: number;
  analysis: TerrainAnalysisSummary;
  samples: TerrainAnalysisSample[];
}
