import { useQuery } from '@tanstack/react-query';

import { useAccessToken } from '@/shared/hooks/useAccessToken';
import type { GeoJsonLineString } from '@/shared/types/geojson';

import { getRouteElevationProfile } from '../api/routeElevation';
import { terrainAnalysisConfig } from '../config/terrainAnalysis';

interface UseRouteElevationOptions {
  mountainId: string;
  geometry: GeoJsonLineString;
  userId: string | undefined;
}

export const routeElevationQueryKeys = {
  profile: (
    userId: string | undefined,
    token: string | null,
    mountainId: string,
    geometry: GeoJsonLineString,
    demId: string | null,
    sampleIntervalM: number | null,
  ) =>
    [
      'analysis',
      'route-elevation',
      userId,
      token,
      mountainId,
      geometry,
      demId,
      sampleIntervalM,
    ] as const,
};

/** 현재 선택한 후보의 형상과 분석 조건으로 조회 결과를 분리한다. */
export function useRouteElevation({ mountainId, geometry, userId }: UseRouteElevationOptions) {
  const token = useAccessToken();
  const config = terrainAnalysisConfig;
  const authenticated = Boolean(userId && token);

  const query = useQuery({
    queryKey: routeElevationQueryKeys.profile(
      userId,
      token,
      mountainId,
      geometry,
      config?.demId ?? null,
      config?.sampleIntervalM ?? null,
    ),
    queryFn: ({ signal }) => {
      if (!config || !userId || !token) {
        throw new Error('고도 분석 요청 조건을 확인할 수 없습니다.');
      }

      return getRouteElevationProfile(
        {
          mountainId,
          geometry,
          demId: config.demId,
          sampleIntervalM: config.sampleIntervalM,
        },
        signal,
      );
    },
    enabled: Boolean(authenticated && config && mountainId),
    // 후보를 다시 선택하면 같은 조건의 결과를 재사용한다.
    staleTime: 10 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
    // 이전 후보의 성공 결과를 새 후보의 임시 데이터로 사용하지 않는다.
    placeholderData: undefined,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  return {
    query,
    configured: config !== null,
    authenticated,
  };
}
