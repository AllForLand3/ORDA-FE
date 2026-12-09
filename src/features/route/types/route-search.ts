import type { GeoJsonLineString } from '@/shared/types/geojson';

// POST /api/routes/search 계약. 식별자는 모두 문자열로 주고받는다.
export interface RouteSearchRequest {
  mountainId: string;
  startNodeId: string;
  endNodeId: string;
  // 없으면 서버가 거리 우선(DIST_FIRST)만 탐색한다.
  priorityConditions?: RouteSearchPriorityCondition[];
}

// 요청에 보낼 수 있는 탐색 기준. 서버는 DIST_FIRST, GENTLE_SLOPE 순으로 순위를 매긴다.
export type RouteSearchPriorityCondition = 'DIST_FIRST' | 'GENTLE_SLOPE';

// 응답 값. 알려진 값은 요청 기준과 같고, 그 밖의 값은 화면에서 코드 그대로 표시한다.
export type RoutePriorityCondition = string;

export interface RouteSearchCandidate {
  rank: number;
  priorityCondition: RoutePriorityCondition;
  lengthM: number;
  estTimeMin: number | null;
  // BE 배포 전 필드 누락도 결측으로 처리한다.
  estimatedSteps?: number | null;
  // 예상 걸음 수 계산에 사용한 한 걸음 길이(m).
  stepLengthM?: number | null;
  // 예상 시간 기준 총 에너지 소모량(kcal). 시간이 없으면 null이다.
  estimatedCaloriesKcal?: number | null;
  // 칼로리 계산에 실제 사용한 기준 체중(kg)과 활동 강도(MET).
  calorieWeightKg?: number | null;
  calorieMet?: number | null;
  // 진행 방향 기준 누적 상승·하강(m, 소수 첫째 자리). 고도 자료가 없으면 null이다.
  ascentM: number | null;
  descentM: number | null;
  edgeIds: string[];
  // EPSG:4326, [경도, 위도] 순서. 서버가 준 좌표 순서와 방향을 그대로 쓴다.
  geometry: GeoJsonLineString;
}

export interface RouteSearchResponse {
  mountainId: string;
  startNodeId: string;
  endNodeId: string;
  candidates: RouteSearchCandidate[];
}

export type RouteSearchErrorCode =
  | 'INVALID_REQUEST'
  | 'MOUNTAIN_NOT_FOUND'
  | 'ROUTE_NODE_NOT_FOUND'
  | 'ROUTE_SAME_POINT'
  | 'ROUTE_NOT_FOUND'
  | 'UNAUTHORIZED';
