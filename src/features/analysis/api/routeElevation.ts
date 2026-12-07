import { apiClient } from '@/lib/axios';

import type { RouteElevationRequest, RouteElevationResponse } from '../types/routeElevation';

/** 저장 전 경로 형상의 고도 프로파일을 동기 계산한다. */
export async function getRouteElevationProfile(
  request: RouteElevationRequest,
  signal?: AbortSignal,
): Promise<RouteElevationResponse> {
  const response = await apiClient.post<RouteElevationResponse>(
    '/routes/elevation-profile',
    request,
    { signal },
  );

  const result = response.data;

  if (
    result.mountainId !== request.mountainId ||
    result.demId !== request.demId ||
    result.sampleIntervalM !== request.sampleIntervalM
  ) {
    throw new Error('고도 분석 응답 조건이 요청과 일치하지 않습니다.');
  }

  return result;
}
