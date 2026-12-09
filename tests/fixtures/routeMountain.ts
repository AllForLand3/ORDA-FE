import type { Page } from '@playwright/test';
import type { MountainDetail } from '../../src/features/course/types/mountain';

/** 경로 결과 화면의 산 이름 조회도 실제 Backend와 격리한다. */
export async function mockRouteMountain(page: Page) {
  const mountain: MountainDetail = {
    mountainId: '1',
    mountainName: '테스트 산',
    sourceMountainCode: null,
    sourceOldMountainCode: null,
    serviceAvailable: true,
    addressLabel: null,
    provinceName: null,
    districtName: null,
    elevationMeters: null,
    geometry: null,
  };
  await page.route('**/api/mountains/1', (route) => route.fulfill({ json: mountain }));
}
