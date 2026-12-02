import { apiClient } from '@/lib/axios';
import { isValidMountainId } from '../utils/mountainId';

import type {
  MountainDetail,
  MountainListItem,
  MountainSearchParams,
  PageResponse,
  ServiceAreaFeatureCollection,
} from '../types/mountain';
import type { KeyPlaceListResponse } from '../types/key-place';

export async function getMountains(
  params: MountainSearchParams = {},
  signal?: AbortSignal,
): Promise<PageResponse<MountainListItem>> {
  const response = await apiClient.get<PageResponse<MountainListItem>>('/mountains', {
    params,
    signal,
  });

  return response.data;
}

function getMountainPath(mountainId: string) {
  if (!isValidMountainId(mountainId)) {
    throw new TypeError('유효한 산 ID가 필요합니다.');
  }

  return `/mountains/${encodeURIComponent(mountainId)}`;
}

export async function getMountain(mountainId: string): Promise<MountainDetail> {
  const response = await apiClient.get<MountainDetail>(getMountainPath(mountainId));

  return response.data;
}

export async function getServiceArea(mountainId: string): Promise<ServiceAreaFeatureCollection> {
  const response = await apiClient.get<ServiceAreaFeatureCollection>(
    `${getMountainPath(mountainId)}/service-area`,
  );

  return response.data;
}

export async function getKeyPlaces(mountainId: string): Promise<KeyPlaceListResponse> {
  const response = await apiClient.get<KeyPlaceListResponse>(
    `${getMountainPath(mountainId)}/key-places`,
  );

  return response.data;
}

export function getImportMountains(page: number, signal?: AbortSignal) {
  return getMountains({ page, size: 100 }, signal);
}
