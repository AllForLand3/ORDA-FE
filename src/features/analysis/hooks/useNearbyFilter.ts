import { useState } from 'react';

import { ALL_NEARBY_FILTER } from '../config/nearbyPlaces';
import type { NearbyFilter } from '../config/nearbyPlaces';

/**
 * 주변 정보 목록과 지도 마커가 함께 쓰는 분류 필터 상태.
 * 페이지에서 만들어 목록(NearbyFacilitiesPanel)과 지도(useNearbyPlacesLayer)에 같이 넘긴다.
 */
export function useNearbyFilter() {
  return useState<NearbyFilter>(ALL_NEARBY_FILTER);
}
