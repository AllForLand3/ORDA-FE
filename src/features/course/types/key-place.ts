import type { PointGeometry } from './mountain';

export interface KeyPlaceItem {
  placeId: string;
  nodeId: string;
  placeName: string;
  placeType: string;
  verifyStatus: string;
  geometry: PointGeometry;
}

export interface KeyPlaceListResponse {
  mountainId: string;
  items: KeyPlaceItem[];
}
