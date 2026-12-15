import type { Page } from '@playwright/test';

// 경도와 위도가 모두 같은 예시 장소에만 해당 장소의 노드를 반환한다.
export async function mockSnap(page: Page) {
  const nodeByCoordinates: Record<string, string> = {
    '126.9518,37.4587': '101',
    '126.96444,37.44472': '102',
    '126.9523,37.4552': '103',
  };
  await page.route(
    (url) => url.pathname === '/api/routes/snap',
    async (route) => {
      const url = new URL(route.request().url());
      const longitude = Number(url.searchParams.get('longitude'));
      const latitude = Number(url.searchParams.get('latitude'));
      await route.fulfill({
        status: 200,
        json: {
          mountainId: '2',
          nodeId: nodeByCoordinates[`${longitude},${latitude}`] ?? '900',
          distanceM: 12.4,
          coordinates: [longitude + 0.0001, latitude + 0.0001],
        },
      });
    },
  );
}
