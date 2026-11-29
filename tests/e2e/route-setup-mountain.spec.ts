import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures/authenticatedTest';

import { mockSnap } from '../fixtures/routeSnap';

test.beforeEach(async ({ page }) => mockSnap(page));

const places =
  'origin=seoul-national-university-research-center&destination=gwanaksan-yeonjudae&originNode=101&destinationNode=102';
const conditions = `${places}&priorities=gentle-slope&facilities=shelter`;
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

test.beforeEach(async ({ page }) => {
  await page.route(
    (url) => url.pathname.startsWith('/api/mountains/') && url.pathname.endsWith('/service-area'),
    (route) => route.fulfill({ json: serviceArea }),
  );
});

async function expectSetupBlocked(page: Page) {
  for (const name of ['코스 설정 입력', '코스 설정 단계 이동']) {
    const controls = page.getByRole('group', { name, exact: true }).locator('button, input');
    expect(await controls.count()).toBeGreaterThan(0);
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
      `/routes/setup?mountainId=${encodeURIComponent(id)}&step=conditions&${conditions}`,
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
      for (const request of [api.getMountain, api.getServiceArea]) {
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
  expect(errors).toEqual(Array(12).fill('TypeError'));
  expect(requests).toEqual([]);
});

test('Long 범위의 큰 ID와 선행 0이 있는 양의 정수 ID는 문자열 그대로 요청한다', async ({
  page,
}) => {
  const ids: string[] = [];
  await page.route('**/api/mountains/**', async (route) => {
    const pathParts = new URL(route.request().url()).pathname.split('/');
    const isServiceArea = pathParts.at(-1) === 'service-area';
    const id = pathParts.at(isServiceArea ? -2 : -1) ?? '';
    if (isServiceArea) {
      await route.fulfill({ json: serviceArea });
      return;
    }
    ids.push(id);
    await route.fulfill({ json: { ...mountain, mountainId: id } });
  });
  const validIds = ['9007199254740993', '9223372036854775807', '00042'];
  for (const id of validIds) {
    await page.goto(`/routes/setup?mountainId=${id}&step=conditions&${conditions}`);
    await expect(page.getByRole('button', { name: '맞춤 경로 탐색하기' })).toBeEnabled();
    // 출발지가 지정된 URL은 산 중심 대신 선택한 출발지에 초점을 맞춘다.
    await expect(page.locator('.orda-map-layout__map-surface')).toHaveAttribute(
      'data-map-center',
      '126.951800,37.458700',
    );
  }
  expect(ids).toEqual(validIds);
  await page.getByRole('button', { name: '맞춤 경로 탐색하기' }).click();
  await expect(page).toHaveURL(/\/routes\/results\?mountainId=00042&/);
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
    await page.goto(`/routes/setup?mountainId=42&step=${step}&${conditions}`);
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
        json: { status, code: status === 404 ? 'MOUNTAIN_NOT_FOUND' : 'INTERNAL_SERVER_ERROR' },
      }),
    );
    await page.goto(`/routes/setup?mountainId=42&step=conditions&${conditions}`);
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
    await page.goto(`/routes/setup?mountainId=42&step=conditions&${conditions}`);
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
  await page.goto(`/routes/setup?mountainId=42&step=conditions&${conditions}`);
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
  await page.goto(`/routes/setup?mountainId=42&step=conditions&${conditions}`);
  await expect(page.getByRole('button', { name: '맞춤 경로 탐색하기' })).toBeEnabled();
  fail = true;
  await page.evaluate(async () => {
    const modulePath = '/src/lib/queryClient.ts';
    const { queryClient } = await import(modulePath);
    await queryClient.refetchQueries({ queryKey: ['mountains', 'detail', '42'] });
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
      json: { status: 500, code: 'INTERNAL_SERVER_ERROR', message: '조회 실패' },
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
  await page.goto(`/routes/setup?mountainId=bukhansan&step=conditions&${conditions}`);
  await expect(page.getByRole('button', { name: /거리 우선/ })).toBeEnabled();
  await expect(page.getByRole('button', { name: '맞춤 경로 탐색하기' })).toBeEnabled();
  await page.getByRole('button', { name: '맞춤 경로 탐색하기' }).click();
  // 예시 산은 API 산 ID가 없어 관악산 등산로 네트워크로 탐색한다.
  await expect(page).toHaveURL(/\/routes\/results\?.*mountainId=2(&|$)/);
  expect(requests).toEqual([]);
});
