// 경로 탐색 API 후보를 카드에 표시하기 위한 화면 모델이다. API 응답 타입과 구분한다.
// 계단·시설 수는 페이지에서 따로 받아 카드에 넘긴다.
export interface RouteSearchCandidateView {
  id: string;
  source: 'api';
  rank: number;
  name: string;
  priorityLabel: string;
  distanceM: number;
  durationMinutes: number | null;
  estimatedSteps: number | null;
  stepLengthM: number | null;
  estimatedCaloriesKcal: number | null;
  calorieWeightKg: number | null;
  calorieMet: number | null;
  // 누적 상승(m). 고도 자료가 없으면 null이다.
  ascentM: number | null;
}

// 후보 주변 조회 결과를 페이지에서 받아 카드에 표시하는 계단·시설 수다.
// 자료가 없거나 조회 전이면 null이다.
export interface RouteCandidateNearbyCounts {
  stairs: number | null;
  facilities: number | null;
}
