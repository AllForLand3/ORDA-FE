// 주변 정보 탭의 항목 종류·분류 기준이다.
// 화장실·주차장은 시설 자료(I-02), 나머지는 산림청 상세지점 태그(I-01)에서 온다.
// 상세지점의 TOILET·PARKING 태그는 시설 자료와 겹치므로 쓰지 않는다.

export type NearbyPlaceKind =
  | 'TOILET'
  | 'PARKING'
  | 'SHELTER'
  | 'WATER'
  | 'STAIR'
  | 'STEEP'
  | 'ROPE'
  | 'DANGER'
  | 'VIEW'
  | 'PEAK'
  | 'HELIPAD';

export const NEARBY_KIND_LABELS: Record<NearbyPlaceKind, string> = {
  TOILET: '화장실',
  PARKING: '주차장',
  SHELTER: '쉼터',
  WATER: '샘터·물',
  STAIR: '계단',
  STEEP: '급경사',
  ROPE: '로프',
  DANGER: '위험',
  VIEW: '조망',
  PEAK: '정상',
  HELIPAD: '헬기장',
};

/** 상세지점 태그 → 화면 항목 종류. 쉼터만 이름이 다르고(REST), 표에 없는 태그는 쓰지 않는다. */
export const SPOT_TAG_KINDS: ReadonlyMap<string, NearbyPlaceKind> = new Map([
  ['REST', 'SHELTER'],
  ['WATER', 'WATER'],
  ['STAIR', 'STAIR'],
  ['STEEP', 'STEEP'],
  ['ROPE', 'ROPE'],
  ['DANGER', 'DANGER'],
  ['VIEW', 'VIEW'],
  ['PEAK', 'PEAK'],
  ['HELIPAD', 'HELIPAD'],
]);

/**
 * 태그가 여러 개인 지점의 대표 종류(아이콘·이름) 우선순위.
 * 벤치·이정표처럼 장소 성격이 분명한 태그를 먼저 쓰고, 주의 태그는 그 다음에 쓴다.
 */
export const KIND_PRIORITY: readonly NearbyPlaceKind[] = [
  'TOILET',
  'PARKING',
  'SHELTER',
  'WATER',
  'PEAK',
  'VIEW',
  'HELIPAD',
  'DANGER',
  'ROPE',
  'STEEP',
  'STAIR',
];

export type NearbyGroupId = 'AMENITY' | 'CAUTION' | 'LANDMARK';

export const NEARBY_GROUPS: readonly {
  id: NearbyGroupId;
  label: string;
  kinds: readonly NearbyPlaceKind[];
}[] = [
  { id: 'AMENITY', label: '편의시설', kinds: ['TOILET', 'PARKING', 'SHELTER', 'WATER'] },
  { id: 'CAUTION', label: '주의 구간', kinds: ['STAIR', 'STEEP', 'ROPE', 'DANGER'] },
  { id: 'LANDMARK', label: '조망·지점', kinds: ['VIEW', 'PEAK', 'HELIPAD'] },
];

/** 목록·지도에 함께 적용하는 분류 필터. kind를 고르면 group보다 우선한다. 둘 다 null이면 전체다. */
export interface NearbyFilter {
  group: NearbyGroupId | null;
  kind: NearbyPlaceKind | null;
}

export const ALL_NEARBY_FILTER: NearbyFilter = { group: null, kind: null };

export function matchesNearbyFilter(
  place: { kinds: readonly NearbyPlaceKind[] },
  filter: NearbyFilter,
): boolean {
  if (filter.kind !== null) return place.kinds.includes(filter.kind);
  const kinds = NEARBY_GROUPS.find((group) => group.id === filter.group)?.kinds;
  return !kinds || place.kinds.some((kind) => kinds.includes(kind));
}

/** 주의 구간 종류. 지도 마커 테두리를 다른 색으로 구분한다. */
export const CAUTION_KINDS: ReadonlySet<NearbyPlaceKind> = new Set([
  'STAIR',
  'STEEP',
  'ROPE',
  'DANGER',
]);

/** 여러 종류를 가진 항목의 분류 표시. 종류 이름에 '·'가 있어 쉼표로 잇는다. */
export function kindLabels(kinds: readonly NearbyPlaceKind[]): string {
  return kinds.map((kind) => NEARBY_KIND_LABELS[kind]).join(', ');
}

/** 경로선에서 떨어진 거리. 반경이 최대 500m라 m 단위로만 쓴다. */
export function formatDistance(distanceM: number): string {
  return `${distanceM.toLocaleString('ko-KR', { maximumFractionDigits: 1 })}m`;
}

/** 출발점에서 경로를 따라 간 거리. 1km 이상은 km로 줄여 쓴다. */
export function formatDistanceFromStart(distanceM: number): string {
  // 999.5m 이상은 반올림하면 1,000m가 되므로 km로 쓴다.
  return distanceM < 999.5
    ? `${Math.round(distanceM).toLocaleString('ko-KR')}m`
    : `${(distanceM / 1000).toLocaleString('ko-KR', { maximumFractionDigits: 1 })}km`;
}

export const VERIFY_STATUS_LABELS: Record<string, string> = {
  UNVERIFIED: '검수 전',
  VERIFIED: '검수 완료',
  REJECTED: '검수 반려',
};

export const LOCATION_BASIS_LABELS: Record<string, string> = {
  SOURCE_COORD: '원천 자료 좌표',
  GEOCODE: '주소로 찾은 위치 (실제 위치와 다를 수 있어요)',
  FIELD: '현장 확인 위치',
};
