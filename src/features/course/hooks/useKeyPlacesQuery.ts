import { skipToken, useQuery } from '@tanstack/react-query';

import { getKeyPlaces } from '../api/mountains';
import { isValidMountainId } from '../utils/mountainId';
import { mountainQueryKeys } from './mountainQueryKeys';

export function useKeyPlacesQuery(mountainId: string | null) {
  return useQuery({
    queryKey: mountainQueryKeys.keyPlaces(mountainId),
    queryFn: isValidMountainId(mountainId) ? () => getKeyPlaces(mountainId) : skipToken,
    retry: false,
  });
}
