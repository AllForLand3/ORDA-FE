import { useQueries } from '@tanstack/react-query';
import axios from 'axios';
import { useAccessToken } from '@/shared/hooks/useAccessToken';

import { getTrailSpot } from '../api/nearby';

export const trailSpotQueryKeys = {
  detail: (spotId: string, token: string | null) =>
    ['analysis', 'trail-spot', token, spotId] as const,
};

/**
 * 상세지점 상세(I-03)에서 원본 기타 메모를 조회한다. 상세를 펼쳤을 때만 요청한다.
 * 가까운 지점을 묶은 항목이면 지점마다 조회하고, 메모는 겹치지 않게 이어 붙인다.
 */
export function useSpotEtc(spotIds: readonly string[], enabled: boolean) {
  const token = useAccessToken();
  return useQueries({
    queries: spotIds.map((spotId) => ({
      queryKey: trailSpotQueryKeys.detail(spotId, token),
      queryFn: async ({ signal }: { signal: AbortSignal }) =>
        (await getTrailSpot(spotId, signal)).etc,
      enabled: enabled && Boolean(token),
      // 원본 메모는 자주 바뀌지 않아 같은 지점을 다시 펼쳐도 다시 요청하지 않는다.
      staleTime: 10 * 60 * 1000,
      retry: (failureCount: number, error: Error) =>
        !(axios.isAxiosError(error) && error.response && error.response.status < 500) &&
        failureCount < 1,
    })),
    combine: (results) => {
      const memos = [...new Set(results.flatMap((result) => (result.data ? [result.data] : [])))];
      return {
        isPending: results.some((result) => result.isPending),
        isError: results.some((result) => result.isError),
        data: memos.length > 0 ? memos.join(' / ') : null,
      };
    },
  });
}
