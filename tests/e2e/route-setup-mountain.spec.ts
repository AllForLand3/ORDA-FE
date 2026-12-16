import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures/authenticatedTest';

import { mockSnap } from '../fixtures/routeSnap';

test.beforeEach(async ({ page }) => mockSnap(page));

const examplePlaces =
  'origin=seoul-national-university-research-center&destination=gwanaksan-yeonjudae&originNode=101&destinationNode=102';
const exampleConditions = `${examplePlaces}&priorities=gentle-slope&facilities=shelter`;
const apiPlaces =
  'origin=key-place%3A4201&destination=key-place%3A4202&originNode=84201&destinationNode=84202';
const apiConditions = `${apiPlaces}&priorities=gentle-slope&facilities=shelter`;
const mountain = {
  mountainId: '42',
  mountainName: '북한산',
  sourceMountainCode: null,
  sourceOldMountainCode: null,
  serviceAvailable: true,
  addressLabel: '서울특별시 강북구',
  provinceName: '서울특별시',
  districtName: '강북구',
  elevationMeters: 836,
  geometry: { type: 'Point', coordinates: [126.978, 37.65863] },
};

const serviceArea = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      id: 42,
      geometry: {
        type: 'MultiPolygon',
        coordinates: [
          [
            [
              [126.972, 37.652],
              [126.984, 37.652],
              [126.984, 37.665],
              [126.972, 37.665],
              [126.972, 37.652],
            ],
          ],
        ],
      },
      properties: {
        areaId: 42,
        areaName: '북한산 서비스 영역',
        mountainId: 42,
        datasetId: 1,
      },
    },
  ],
};

const keyPlaces = {
  mountainId: '42',
  items: [
    {
      placeId: '4201',
      nodeId: '84201',
      placeName: '북한산성탐방지원센터 방면',
      placeType: 'ENTRANCE',
      verifyStatus: 'NEARBY_CONFIRMED',
      geometry: { type: 'Point', coordinates: [126.9464, 37.6588] },
    },
    {
      placeId: '4202',
      nodeId: '84202',
      placeName: '백운대',
      placeType: 'SUMMIT',
      verifyStatus: 'VERIFIED_CURRENT_DB',
      geometry: { type: 'Point', coordinates: [126.978, 37.6586] },
    },
  ],
};

test.beforeEach(async ({ page }) => {
  await page.route('**/api/mountains/42/key-places', (route) => route.fulfill({ json: keyPlaces }));
  await page.route(
    (url) => url.pathname.startsWith('/api/mountains/') && url.pathname.endsWith('/service-area'),
    (route) => route.fulfill({ json: serviceArea }),
  );
});

test('데스크톱에서 산을 다시 선택하면 이전 산의 지점과 탐색 조건을 전달하지 않는다', async ({
  page,
}) => {
  const otherMountain = {
    ...mountain,
    mountainId: '43',
    mountainName: '관악산',
    geometry: { type: 'Point', coordinates: [126.963, 37.445] },
  };
  await page.route('**/api/mountains/42', (route) => route.fulfill({ json: mountain }));
  await page.route('**/api/mountains/43', (route) => route.fulfill({ json: otherMountain }));
  await page.route('**/api/mountains/43/key-places', (route) =>
    route.fulfill({ json: { mountainId: '43', items: [] } }),
  );
  await page.route('**/api/mountains?*', (route) =>
    route.fulfill({
      json: {
        items: [mountain, otherMountain],
        page: 0,
        size: 10,
        totalElements: 2,
        totalPages: 1,
      },
    }),
  );

  await page.goto(`/routes/setup?mountainId=42&${apiConditions}`);
  await expect(page.getByRole('button', { name: /북한산성탐방지원센터 방면/ })).toBeVisible();
  for (const nextMountain of [mountain, otherMountain]) {
    await page.getByRole('button', { name: '산 선택으로' }).click();
    await page.locator('.mountain-card').filter({ hasText: nextMountain.mountainName }).click();
    await page.getByRole('button', { name: '코스 탐색 설정' }).click();
    await expect(page).toHaveURL(`/routes/setup?mountainId=${nextMountain.mountainId}`);
    await expect(page.getByRole('button', { name: '출발지를 검색해주세요' })).toBeVisible();
    await expect(page.getByRole('button', { name: '도착지를 검색해주세요' })).toBeVisible();
    await expect(page.getByRole('button', { name: /다음/ })).toBeDisabled();
  }
});

async function expectSetupBlocked(page: Page) {
  for (const name of ['코스 설정 입력', '코스 설정 단계 이동']) {
    const controls = page
      .getByRole('group', { name, exact: true })
      .locator('button:not(.route-setup-footer__location-back), input');
    await expect(controls.first()).toBeAttached();
    for (const control of await controls.all()) await expect(control).toBeDisabled();
  }
}

test('잘못된 산 ID는 상세 API나 다른 API 경로를 호출하지 않는다', async ({ page }) => {
  test.setTimeout(60_000);
  const requests: string[] = [];
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    async (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === '/api/auth/me') return route.fallback();
      requests.push(path);
      await route.fulfill({ status: 404, json: {} });
    },
  );

  for (const id of [
    '',
    '.',
    '..',
    '../auth/me',
    '/',
    '\\',
    '42/../..',
    '42?x=1',
    '42#fragment',
    '%2e%2e',
    '0',
    '-1',
    '1.5',
    '1e3',
    '+42',
    'abc',
    ' 42',
    '４２',
    '9223372036854775808',
    '999999999999999999999999',
  ]) {
    await page.goto(
      `/routes/setup?mountainId=${encodeURIComponent(id)}&step=conditions&${apiConditions}`,
    );
    await expect(page.getByRole('alert')).toContainText('산 ID가 올바르지 않아요.');
    await expectSetupBlocked(page);
    await expect(page.getByRole('button', { name: '맞춤 경로 탐색하기' })).toBeDisabled();
    expect(requests, `invalid ID: ${id}`).toEqual([]);
  }
});

test('상세 API 클라이언트를 직접 호출해도 잘못된 ID는 요청 전에 거부한다', async ({ page }) => {
  const requests: string[] = [];
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    async (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === '/api/auth/me') return route.fallback();
      requests.push(path);
      await route.fulfill({ json: {} });
    },
  );
  await page.goto('/routes/setup?mountainId=bukhansan');
  const errors = await page.evaluate(async () => {
    const modulePath = '/src/features/course/api/mountains.ts';
    const api = await import(modulePath);
    const errors: string[] = [];
    for (const id of ['.', '..', '../auth/me', '42/extra', '0', '9223372036854775808']) {
      for (const request of [api.getMountain, api.getServiceArea, api.getKeyPlaces]) {
        try {
          await request(id);
          errors.push('request accepted');
        } catch (error) {
          errors.push(error instanceof TypeError ? 'TypeError' : 'unexpected error');
        }
      }
    }
    return errors;
  });
  expect(errors).toEqual(Array(18).fill('TypeError'));
  expect(requests).toEqual([]);
});

test('Long 범위의 큰 ID와 선행 0이 있는 양의 정수 ID는 문자열 그대로 요청한다', async ({
  page,
}) => {
  const ids: string[] = [];
  await page.route('**/api/mountains/**', async (route) => {
    const pathParts = new URL(route.request().url()).pathname.split('/');
    const isServiceArea = pathParts.at(-1) === 'service-area';
    const isKeyPlaces = pathParts.at(-1) === 'key-places';
    const id = pathParts.at(isServiceArea || isKeyPlaces ? -2 : -1) ?? '';
    if (isServiceArea) {
      await route.fulfill({ json: serviceArea });
      return;
    }
    if (isKeyPlaces) {
      await route.fulfill({ json: { ...keyPlaces, mountainId: id } });
      return;
    }
    ids.push(id);
    await route.fulfill({ json: { ...mountain, mountainId: id } });
  });
  const validIds = ['9007199254740993', '9223372036854775807', '00042'];
  for (const id of validIds) {
    await page.goto(`/routes/setup?mountainId=${id}&step=conditions&${apiConditions}`);
    await expect(page.getByRole('button', { name: '맞춤 경로 탐색하기' })).toBeEnabled();
  }
  expect(ids).toEqual(validIds);
  await page.getByRole('button', { name: '맞춤 경로 탐색하기' }).click();
  await expect(page).toHaveURL(/\/routes\/results\?mountainId=00042&/);
});

test('선택한 산의 주요 지점을 출발지와 도착지에 공통으로 표시하고 노드 ID를 사용한다', async ({
  page,
}) => {
  await page.route('**/api/mountains/42', (route) => route.fulfill({ json: mountain }));
  let snapRequests = 0;
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/api/routes/snap') snapRequests += 1;
  });

  await page.goto('/routes/setup?mountainId=42');
  await page.locator('.route-setup-location__select--origin').click();
  const originResults = page.getByRole('list', {
    name: '산별 출발·도착지 검색 결과',
  });
  await expect(originResults.getByText('북한산성탐방지원센터 방면')).toBeVisible();
  await expect(originResults.getByText('백운대')).toBeVisible();
  await expect(originResults.getByText('들머리 · 인근 등산로 노드 연결')).toBeVisible();

  await originResults.getByRole('button', { name: /북한산성탐방지원센터 방면/ }).click();
  await expect(page.getByText('등록된 등산로 지점에 바로 연결돼요.')).toBeVisible();
  await page.getByRole('button', { name: '출발지로 설정' }).click();
  await expect(page).toHaveURL(/origin=key-place%3A4201/);
  await expect(page).toHaveURL(/originNode=84201/);

  await page.locator('.route-setup-location__select--destination').click();
  const destinationResults = page.getByRole('list', {
    name: '산별 출발·도착지 검색 결과',
  });
  await expect(
    destinationResults.getByRole('button', {
      name: /북한산성탐방지원센터 방면/,
    }),
  ).toBeDisabled();
  await destinationResults.getByRole('button', { name: /백운대/ }).click();
  await page.getByRole('button', { name: '도착지로 설정' }).click();

  await expect(page).toHaveURL(/destination=key-place%3A4202/);
  await expect(page).toHaveURL(/destinationNode=84202/);
  await expect(page.getByRole('button', { name: /다음/ })).toBeEnabled();
  expect(snapRequests).toBe(0);
});

test('산별 주요 지점 조회의 로딩·오류·빈 목록을 선택창에서 구분한다', async ({ page }) => {
  await page.route('**/api/mountains/42', (route) => route.fulfill({ json: mountain }));
  let response: 'loading' | 'error' | 'empty' = 'loading';
  let release = () => {};
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/api/mountains/42/key-places', async (route) => {
    if (response === 'loading') await pending;
    if (response === 'error') {
      await route.fulfill({
        status: 500,
        json: {
          status: 500,
          code: 'INTERNAL_SERVER_ERROR',
          message: '조회 실패',
        },
      });
      return;
    }
    await route.fulfill({ json: { mountainId: '42', items: [] } });
  });

  await page.goto('/routes/setup?mountainId=42');
  await page.locator('.route-setup-location__select--origin').click();
  await expect(page.getByText('산별 출발·도착지를 불러오는 중이에요.')).toBeVisible();

  response = 'error';
  release();
  await expect(page.getByRole('alert')).toContainText('산별 출발·도착지를 불러오지 못했어요.');

  response = 'empty';
  await page.getByRole('button', { name: '다시 시도' }).click();
  await expect(page.getByText('이 산에 등록된 출발·도착지가 없어요.')).toBeVisible();
});

for (const step of ['locations', 'difficulty', 'conditions']) {
  test(`API 로딩 중 ${step} 입력·이동을 막고 성공 후 다시 허용한다`, async ({ page }) => {
    let release = () => {};
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route('**/api/mountains/42', async (route) => {
      await pending;
      await route.fulfill({ json: mountain });
    });
    await page.goto(`/routes/setup?mountainId=42&step=${step}&${apiConditions}`);
    await expect(page.getByText('산 위치를 확인하는 중이에요.')).toBeVisible();
    await expectSetupBlocked(page);
    release();
    const forward = page.getByRole('button', {
      name: step === 'conditions' ? '맞춤 경로 탐색하기' : /다음/,
    });
    await expect(forward).toBeEnabled();
    await expect(
      page
        .getByRole('group', { name: '코스 설정 입력', exact: true })
        .locator('button, input')
        .first(),
    ).toBeEnabled();
    await forward.click();
    if (step === 'conditions') {
      await expect(page).toHaveURL(/\/routes\/results\?mountainId=42&/);
    } else {
      await expect(page).toHaveURL(
        new RegExp(`step=${step === 'locations' ? 'difficulty' : 'conditions'}`),
      );
    }
  });
}

for (const status of [404, 500]) {
  test(`산 상세 ${status} 오류에서 완성된 조건 URL로 진입해도 진행할 수 없다`, async ({ page }) => {
    await page.route('**/api/mountains/42', (route) =>
      route.fulfill({
        status,
        json: {
          status,
          code: status === 404 ? 'MOUNTAIN_NOT_FOUND' : 'INTERNAL_SERVER_ERROR',
        },
      }),
    );
    await page.goto(`/routes/setup?mountainId=42&step=conditions&${apiConditions}`);
    await expect(page.getByRole('alert')).toContainText('산 위치를 표시할 수 없어요.');
    await expectSetupBlocked(page);
  });
}

test('대표 좌표가 없어도 서비스 구역으로 지도를 열 수 있다', async ({ page }) => {
  await page.route('**/api/mountains/42', (route) =>
    route.fulfill({ json: { ...mountain, geometry: null } }),
  );
  await page.route('**/api/mountains/42/service-area', (route) =>
    route.fulfill({
      json: {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            geometry: {
              type: 'MultiPolygon',
              coordinates: [
                [
                  [
                    [126.9, 37.4],
                    [127, 37.4],
                    [127, 37.5],
                    [126.9, 37.4],
                  ],
                ],
              ],
            },
          },
        ],
      },
    }),
  );
  await page.goto('/routes/setup?mountainId=42');
  await expect(page.locator('.orda-map-layout__map-surface')).toHaveAttribute(
    'data-map-center',
    /^126\.950000,37\.45/,
  );
  await expect(page.getByRole('group', { name: '코스 설정 입력', exact: true })).toBeEnabled();
});

for (const geometry of [null, { type: 'Point', coordinates: [200, 37] }]) {
  test(`좌표가 ${geometry ? '잘못된' : '없는'} API 산은 조건 입력과 결과 이동을 막는다`, async ({
    page,
  }) => {
    await page.route('**/api/mountains/42', (route) =>
      route.fulfill({ json: { ...mountain, geometry } }),
    );
    await page.route('**/api/mountains/42/service-area', (route) =>
      route.fulfill({ json: { type: 'FeatureCollection', features: [] } }),
    );
    await page.goto(`/routes/setup?mountainId=42&step=conditions&${apiConditions}`);
    await expect(page.getByRole('alert')).toContainText('산 위치를 표시할 수 없어요.');
    await expectSetupBlocked(page);
  });
}

test('서비스 불가 확인 전에는 진행할 수 없고 확인 후 산 선택으로 돌아간다', async ({ page }) => {
  let release = () => {};
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/api/mountains/42', async (route) => {
    await pending;
    await route.fulfill({ json: { ...mountain, serviceAvailable: false } });
  });
  await page.route('**/api/mountains?*', (route) =>
    route.fulfill({
      json: { items: [], page: 0, size: 10, totalElements: 0, totalPages: 0 },
    }),
  );
  await page.goto(`/routes/setup?mountainId=42&step=conditions&${apiConditions}`);
  await expectSetupBlocked(page);
  release();
  await expect(page).toHaveURL(/\/mountains$/);
});

test('성공 데이터가 캐시에 남아 있어도 재조회 오류가 나면 진행을 막는다', async ({ page }) => {
  let fail = false;
  await page.route('**/api/mountains/42', (route) =>
    route.fulfill(
      fail
        ? {
            status: 500,
            json: { status: 500, code: 'INTERNAL_SERVER_ERROR' },
          }
        : { json: mountain },
    ),
  );
  await page.goto(`/routes/setup?mountainId=42&step=conditions&${apiConditions}`);
  await expect(page.getByRole('button', { name: '맞춤 경로 탐색하기' })).toBeEnabled();
  fail = true;
  await page.evaluate(async () => {
    const modulePath = '/src/lib/queryClient.ts';
    const { queryClient } = await import(modulePath);
    await queryClient.refetchQueries({
      queryKey: ['mountains', 'detail', '42'],
    });
  });
  await expect(page.getByRole('alert')).toContainText('산 위치를 표시할 수 없어요.');
  await expectSetupBlocked(page);
  await expect(page.locator('.orda-map-layout__map-surface')).not.toHaveAttribute(
    'data-map-ready',
    'true',
  );
});

test('API 산의 서비스 영역을 코스 설정 지도에 함께 요청한다', async ({ page }) => {
  await page.route('**/api/mountains/42', (route) => route.fulfill({ json: mountain }));
  const serviceAreaRequest = page.waitForRequest('**/api/mountains/42/service-area');
  await page.route('**/api/mountains/42/service-area', (route) =>
    route.fulfill({ json: serviceArea }),
  );

  await page.goto('/routes/setup?mountainId=42');

  await serviceAreaRequest;
  await expect(page.locator('.orda-map-layout__map-surface')).toHaveAttribute(
    'data-map-ready',
    'true',
  );
});

test('코스 설정 지도에서 서비스 영역 로딩과 빈 결과를 구분해 안내한다', async ({ page }) => {
  let releaseServiceArea: (() => void) | undefined;
  const serviceAreaLoading = new Promise<void>((resolve) => {
    releaseServiceArea = resolve;
  });
  await page.route('**/api/mountains/42', (route) => route.fulfill({ json: mountain }));
  await page.route('**/api/mountains/42/service-area', async (route) => {
    await serviceAreaLoading;
    await route.fulfill({ json: { type: 'FeatureCollection', features: [] } });
  });

  await page.goto('/routes/setup?mountainId=42');
  await expect(page.getByText('서비스 영역을 불러오는 중이에요.')).toBeVisible();

  releaseServiceArea?.();
  await expect(page.getByText('표시할 서비스 영역이 없어요.')).toBeVisible();
  await expect(page.locator('.orda-map-layout__map-surface')).toHaveAttribute(
    'data-map-ready',
    'true',
  );
});

test('코스 설정 지도에서 서비스 영역 조회 실패를 안내하고 지도를 유지한다', async ({ page }) => {
  await page.route('**/api/mountains/42', (route) => route.fulfill({ json: mountain }));
  await page.route('**/api/mountains/42/service-area', (route) =>
    route.fulfill({
      status: 500,
      json: {
        status: 500,
        code: 'INTERNAL_SERVER_ERROR',
        message: '조회 실패',
      },
    }),
  );

  await page.goto('/routes/setup?mountainId=42');

  await expect(page.getByRole('alert')).toContainText('서비스 영역을 불러오지 못했어요.');
  await expect(page.locator('.orda-map-layout__map-surface')).toHaveAttribute(
    'data-map-ready',
    'true',
  );
});

test('Mock 산은 상세 API 없이 기존 조건 설정과 결과 이동을 유지한다', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.startsWith('/api/mountains')) requests.push(request.url());
  });
  await page.goto(`/routes/setup?mountainId=bukhansan&step=conditions&${exampleConditions}`);
  await expect(page.getByRole('note').filter({ hasText: '예시 산은' })).toHaveText(
    /예시 산은 경로 탐색을 지원하지 않아 관악산 등산로로 탐색해요\./,
  );
  await expect(page.getByRole('button', { name: /거리 우선/ })).toBeEnabled();
  await expect(page.getByRole('button', { name: '맞춤 경로 탐색하기' })).toBeEnabled();
  await page.getByRole('button', { name: '맞춤 경로 탐색하기' }).click();
  // 예시 산은 API 산 ID가 없어 관악산 등산로 네트워크로 탐색한다.
  await expect(page).toHaveURL(/\/routes\/results\?.*mountainId=2(&|$)/);
  expect(requests).toEqual([]);
});

test('산 ID 없이 들어오면 관악산 등산로로 탐색한다고 안내하고 산 선택으로 갈 수 있다', async ({
  page,
}) => {
  await page.route('**/api/mountains?*', (route) =>
    route.fulfill({
      json: { items: [], page: 0, size: 10, totalElements: 0, totalPages: 0 },
    }),
  );
  await page.goto(`/routes/setup?step=conditions&${exampleConditions}`);
  const notice = page.getByRole('note').filter({ hasText: '선택한 산이 없어' });
  await expect(notice).toContainText('선택한 산이 없어 관악산 등산로로 탐색해요.');
  await expect(page.getByRole('group', { name: '지도 컨트롤' })).toContainText('관악산');
  await expect(page.getByRole('button', { name: '맞춤 경로 탐색하기' })).toBeEnabled();
  await notice.getByRole('link', { name: '산 선택하기' }).click();
  await expect(page).toHaveURL(/\/mountains$/);
});

test('API 산으로 들어오면 관악산 대체 안내를 보여주지 않는다', async ({ page }) => {
  await page.route('**/api/mountains/42', (route) => route.fulfill({ json: mountain }));
  await page.goto(`/routes/setup?mountainId=42&step=conditions&${apiConditions}`);
  await expect(page.getByRole('button', { name: '맞춤 경로 탐색하기' })).toBeEnabled();
  await expect(page.getByText('관악산 등산로로 탐색해요')).toHaveCount(0);
});
