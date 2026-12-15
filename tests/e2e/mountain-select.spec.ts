import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures/authenticatedTest';

const MOUNTAINS = [
  {
    mountainId: '1',
    mountainName: '관악산',
    addressLabel: '서울특별시 관악구',
    provinceName: '서울특별시',
    districtName: '관악구',
    elevationMeters: 629,
    geometry: { type: 'Point', coordinates: [126.96444, 37.44472] },
  },
  {
    mountainId: '2',
    mountainName: '북한산',
    addressLabel: '서울특별시 강북구',
    provinceName: '서울특별시',
    districtName: '강북구',
    elevationMeters: null,
    geometry: { type: 'Point', coordinates: [126.978, 37.65863] },
  },
  {
    mountainId: '3',
    mountainName: '청계산',
    addressLabel: '경기도 과천시',
    provinceName: '경기도',
    districtName: '과천시',
    geometry: { type: 'Point', coordinates: [127.0543676446, 37.4416867721] },
  },
];

const MOUNTAIN_DETAILS = {
  '1': {
    ...MOUNTAINS[0],
    sourceMountainCode: 'MNT-001',
    sourceOldMountainCode: 'OLD-001',
    serviceAvailable: true,
  },
  '2': {
    ...MOUNTAINS[1],
    sourceMountainCode: 'MNT-002',
    sourceOldMountainCode: null,
    serviceAvailable: true,
  },
  '3': {
    ...MOUNTAINS[2],
    sourceMountainCode: 'MNT-003',
    sourceOldMountainCode: null,
    serviceAvailable: false,
  },
};

function getServiceArea(mountainId: keyof typeof MOUNTAIN_DETAILS) {
  const [longitude, latitude] = MOUNTAIN_DETAILS[mountainId].geometry.coordinates;
  const offset = 0.006;

  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        id: Number(mountainId),
        geometry: {
          type: 'MultiPolygon',
          coordinates: [
            [
              [
                [longitude - offset, latitude - offset],
                [longitude + offset, latitude - offset],
                [longitude + offset, latitude + offset],
                [longitude - offset, latitude + offset],
                [longitude - offset, latitude - offset],
              ],
            ],
          ],
        },
        properties: {
          areaId: Number(mountainId),
          areaName: `${MOUNTAIN_DETAILS[mountainId].mountainName} 서비스 영역`,
          mountainId: Number(mountainId),
          datasetId: 1,
        },
      },
    ],
  };
}

function getMountainPage(url: URL) {
  const keyword = url.searchParams.get('keyword')?.trim() ?? '';
  const page = Number(url.searchParams.get('page') ?? 0);
  const size = Number(url.searchParams.get('size') ?? 10);
  const filtered = keyword
    ? MOUNTAINS.filter((mountain) => mountain.mountainName.includes(keyword))
    : MOUNTAINS;

  return {
    items: filtered.slice(page * size, (page + 1) * size),
    page,
    size,
    totalElements: filtered.length,
    totalPages: filtered.length === 0 ? 0 : Math.ceil(filtered.length / size),
  };
}

async function installMountainRoute(page: Page) {
  await page.route('**/api/mountains?*', async (route) => {
    await route.fulfill({ json: getMountainPage(new URL(route.request().url())) });
  });
  await page.route('**/api/mountains/**', async (route) => {
    const pathParts = new URL(route.request().url()).pathname.split('/');
    const isServiceArea = pathParts.at(-1) === 'service-area';
    const mountainId = pathParts.at(isServiceArea ? -2 : -1) ?? '';
    const detail = MOUNTAIN_DETAILS[mountainId as keyof typeof MOUNTAIN_DETAILS];

    if (isServiceArea && detail) {
      await route.fulfill({
        json: getServiceArea(mountainId as keyof typeof MOUNTAIN_DETAILS),
      });
      return;
    }

    await route.fulfill(
      detail
        ? { json: detail }
        : { status: 404, json: { code: 'MOUNTAIN_NOT_FOUND', message: '산을 찾을 수 없습니다.' } },
    );
  });
}

test('산 선택 화면은 API 목록과 지도 패널을 표시한다', async ({ page }) => {
  await installMountainRoute(page);
  await page.setViewportSize({ width: 440, height: 956 });
  await page.goto('/mountains');

  await expect(page.getByRole('heading', { name: '어느 산으로 갈까요?' })).toBeVisible();
  const panel = page.getByRole('complementary', { name: '산 선택 패널' });
  await expect(panel.getByRole('searchbox', { name: '산 이름 검색' })).toBeVisible();
  await expect(page.locator('.orda-map-layout__header').getByRole('searchbox')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'ORDA 산 탐색으로 이동' })).toBeVisible();
  await expect(page.getByText('산 목록 3')).toBeVisible();
  await expect(page.locator('.mountain-card')).toHaveCount(3);
  await expect(page.locator('.mountain-card').filter({ hasText: '관악산' })).toContainText(
    '서울특별시 관악구 · 629m',
  );
  await expect(page.getByText('서비스 대상 산')).toHaveCount(0);
  await expect(page.getByText('경기도 과천시', { exact: true })).toBeVisible();
  await expect(page.getByText('서울특별시 강북구', { exact: true })).toBeVisible();
  await expect(page.getByText('상세 정보 확인 가능')).toHaveCount(0);
  await expect(page.locator('.orda-map-layout__map-surface')).toHaveAttribute(
    'data-map-ready',
    'true',
  );
  await expect(page.getByRole('link', { name: '산 탐색, 현재 화면' })).toBeVisible();

  const layout = await page.evaluate(() => ({
    documentWidth: document.documentElement.scrollWidth,
    viewportWidth: window.innerWidth,
    panelTop: document.querySelector('.orda-responsive-panel__surface')?.getBoundingClientRect()
      .top,
    navigationTop: document
      .querySelector('.orda-map-layout__bottom-navigation')
      ?.getBoundingClientRect().top,
  }));

  expect(layout.documentWidth).toBeLessThanOrEqual(layout.viewportWidth);
  expect(layout.panelTop).toBeCloseTo(514, 0);
  expect(layout.navigationTop).toBeGreaterThan(800);
  await page.screenshot({ path: 'test-results/mountain-select-440.png' });
});

test('모바일 하단 내비게이션은 내 코스와 같은 아이콘·글자 크기를 사용한다', async ({ page }) => {
  await installMountainRoute(page);
  await page.setViewportSize({ width: 440, height: 956 });

  const readNavigationMetrics = async (navigationName: string) => {
    const links = page.getByRole('navigation', { name: navigationName }).getByRole('link');
    await expect(links).toHaveCount(3);

    return links.evaluateAll((items) =>
      items.map((link) => {
        const image = link.querySelector('img');
        const label = link.querySelector('span');
        const imageBox = image?.getBoundingClientRect();

        return {
          fontSize: label ? getComputedStyle(label).fontSize : null,
          imageHeight: imageBox?.height ?? null,
          imageWidth: imageBox?.width ?? null,
        };
      }),
    );
  };

  await page.goto('/my-courses');
  const myCoursesMetrics = await readNavigationMetrics('내 코스 내비게이션');

  await page.goto('/mountains');
  const mountainMetrics = await readNavigationMetrics('산 선택 화면 내비게이션');

  expect(mountainMetrics).toEqual(myCoursesMetrics);
});

test('산 선택 레이아웃은 360·768·1024px에서 넘치지 않고 패널과 지도를 분리한다', async ({
  page,
}) => {
  await installMountainRoute(page);

  for (const viewport of [
    { width: 360, height: 800 },
    { width: 768, height: 1024 },
    { width: 1024, height: 768 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto('/mountains');
    await expect(page.getByRole('heading', { name: '어느 산으로 갈까요?' })).toBeVisible();

    const layout = await page.evaluate(() => {
      const panel = document
        .querySelector('.orda-responsive-panel__surface')
        ?.getBoundingClientRect();
      const map = document.querySelector('.orda-map-layout__map')?.getBoundingClientRect();

      return {
        documentWidth: document.documentElement.scrollWidth,
        viewportWidth: window.innerWidth,
        panelRight: panel?.right ?? 0,
        mapLeft: map?.left ?? 0,
      };
    });

    expect(layout.documentWidth).toBeLessThanOrEqual(viewport.width);

    if (viewport.width >= 768) {
      expect(layout.mapLeft).toBeGreaterThanOrEqual(layout.panelRight - 1);
      await expect(page.getByRole('navigation', { name: '주요 메뉴' })).toHaveCount(0);
      await expect(page.getByRole('link', { name: '내 코스', exact: true })).toBeVisible();
      await expect(page.getByRole('link', { name: '마이페이지로 이동' })).toBeVisible();

      if (viewport.width === 1024) {
        const mountainMyCourses = await page
          .getByRole('link', { name: '내 코스', exact: true })
          .boundingBox();
        const mountainMyPage = await page
          .getByRole('link', { name: '마이페이지로 이동' })
          .boundingBox();

        await page.goto('/my-courses');

        const myCoursesMyCourses = await page
          .getByRole('link', { name: '내 코스', exact: true })
          .boundingBox();
        const myCoursesMyPage = await page
          .getByRole('link', { name: '마이페이지', exact: true })
          .boundingBox();

        expect({ width: mountainMyCourses?.width, height: mountainMyCourses?.height }).toEqual({
          width: myCoursesMyCourses?.width,
          height: myCoursesMyCourses?.height,
        });
        expect({ width: mountainMyPage?.width, height: mountainMyPage?.height }).toEqual({
          width: myCoursesMyPage?.width,
          height: myCoursesMyPage?.height,
        });
      }
    }
  }
});

test('키워드 검색은 인증된 산 목록 API 요청을 사용한다', async ({ page }) => {
  const requests: Array<{ authorization?: string; url: URL }> = [];

  await page.route('**/api/mountains?*', async (route) => {
    requests.push({
      authorization: route.request().headers().authorization,
      url: new URL(route.request().url()),
    });
    await route.fulfill({ json: getMountainPage(new URL(route.request().url())) });
  });
  await page.setViewportSize({ width: 440, height: 956 });
  await page.goto('/mountains');

  await expect(page.locator('.mountain-card')).toHaveCount(3);
  expect(requests.at(-1)?.url.searchParams.get('page')).toBe('0');
  expect(requests.at(-1)?.url.searchParams.get('size')).toBe('10');
  expect(requests.at(-1)?.authorization).toBe('Bearer e2e-access-token');

  await page.getByRole('searchbox', { name: '산 이름 검색' }).fill('관악산');
  await expect(page.locator('.mountain-card')).toHaveCount(1);
  await expect(page.locator('.mountain-card')).toContainText('관악산');
  expect(requests.at(-1)?.url.searchParams.get('keyword')).toBe('관악산');

  await page.getByRole('searchbox', { name: '산 이름 검색' }).fill('없는 산 이름');
  await expect(page.getByText('검색 결과가 없어요.')).toBeVisible();
  await page.getByRole('button', { name: '검색 초기화' }).click();
  await expect(page.locator('.mountain-card')).toHaveCount(3);
});

test('검색 결과가 바뀌어도 기존 산 선택을 유지한다', async ({ page }) => {
  await page.clock.install();
  await installMountainRoute(page);
  await page.goto('/mountains');

  const bukhansan = page.locator('.mountain-card').filter({ hasText: '북한산' });
  await bukhansan.click();
  await page.clock.fastForward(300);
  await expect(bukhansan).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: '코스 탐색 설정' })).toBeEnabled();

  await page.getByRole('searchbox', { name: '산 이름 검색' }).fill('관악산');
  await page.clock.fastForward(300);

  await expect(page.locator('.mountain-card')).toHaveCount(1);
  await expect(page.locator('.mountain-card')).toContainText('관악산');
  await expect(page.getByText('선택한 산: 북한산')).toBeVisible();
  await expect(page.getByRole('button', { name: '코스 탐색 설정' })).toBeEnabled();
});

test('산 선택 시 상세 조회 결과로 서비스 가능 여부를 처리한다', async ({ page }) => {
  await installMountainRoute(page);
  await page.goto('/mountains');

  const gwanaksanDetailResponse = page.waitForResponse(
    (response) => response.url().endsWith('/api/mountains/1') && response.status() === 200,
  );
  await page.locator('.mountain-card').filter({ hasText: '관악산' }).click();

  await gwanaksanDetailResponse;
  await expect(page.getByRole('region', { name: '선택한 산 상세' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '코스 탐색 설정' })).toBeEnabled();

  const cheonggyesanDetailResponse = page.waitForResponse(
    (response) => response.url().endsWith('/api/mountains/3') && response.status() === 200,
  );
  await page.locator('.mountain-card').filter({ hasText: '청계산' }).click();
  await cheonggyesanDetailResponse;
  await expect(page.getByText('현재 코스 탐색 서비스를 제공하지 않는 산이에요.')).toBeVisible();
  await expect(page.getByRole('button', { name: '코스 탐색 설정' })).toBeDisabled();
});

test('산 상세 정보를 확인하는 동안 비활성 버튼의 사유를 안내한다', async ({ page }) => {
  let releaseDetail: (() => void) | undefined;
  const detailLoading = new Promise<void>((resolve) => {
    releaseDetail = resolve;
  });

  await installMountainRoute(page);
  await page.route('**/api/mountains/1', async (route) => {
    await detailLoading;
    await route.fulfill({ json: MOUNTAIN_DETAILS['1'] });
  });
  await page.goto('/mountains');

  await page.locator('.mountain-card').filter({ hasText: '관악산' }).click();

  await expect(page.getByText('산 정보를 확인하는 중이에요.')).toBeVisible();
  await expect(page.getByRole('button', { name: '코스 탐색 설정' })).toBeDisabled();

  releaseDetail?.();
  await expect(page.getByText('산 정보를 확인하는 중이에요.')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '코스 탐색 설정' })).toBeEnabled();
});

test('산 상세 조회에서 산 미존재 오류를 안내한다', async ({ page }) => {
  await installMountainRoute(page);
  await page.route('**/api/mountains/1', async (route) => {
    await route.fulfill({
      status: 404,
      json: { code: 'MOUNTAIN_NOT_FOUND', message: '사용 가능한 산을 찾을 수 없습니다.' },
    });
  });
  await page.goto('/mountains');

  await page.locator('.mountain-card').filter({ hasText: '관악산' }).click();

  await expect(page.getByRole('alert')).toContainText('선택한 산 정보를 찾을 수 없어요.');
  await expect(page.getByRole('button', { name: '코스 탐색 설정' })).toBeDisabled();
});

test('산 상세 일반 실패는 선택을 취소할 수 있고 탐색을 비활성화한다', async ({ page }) => {
  await installMountainRoute(page);
  await page.route('**/api/mountains/1', (route) =>
    route.fulfill({
      status: 500,
      json: { status: 500, code: 'INTERNAL_SERVER_ERROR', message: '조회 실패' },
    }),
  );
  await page.goto('/mountains');
  await page.locator('.mountain-card').filter({ hasText: '관악산' }).click();
  await expect(page.getByRole('alert')).toContainText('산 상세 정보를 불러오지 못했어요.');
  await expect(page.getByRole('button', { name: '코스 탐색 설정' })).toBeDisabled();
  await page.getByRole('button', { name: '선택 취소' }).click();
  await expect(page.getByText('산을 선택하지 않았습니다.')).toBeVisible();
});

test('검색은 마지막 입력 300ms 후 요청하고 페이지를 초기화한다', async ({ page }) => {
  const keywords: string[] = [];
  await page.clock.install();
  await page.route('**/api/mountains?*', async (route) => {
    const url = new URL(route.request().url());
    const keyword = url.searchParams.get('keyword') ?? '';
    keywords.push(keyword);
    await route.fulfill({ json: { ...getMountainPage(url), totalPages: 2 } });
  });
  await page.goto('/mountains');
  await expect(page.locator('.mountain-card')).toHaveCount(3);
  await page
    .getByRole('navigation', { name: '산 목록 페이지' })
    .getByRole('button', { name: '다음' })
    .click();
  await expect(page.getByText('검색 결과가 없어요.')).toBeVisible();
  const search = page.getByRole('searchbox', { name: '산 이름 검색' });
  await search.fill('관');
  await page.clock.fastForward(200);
  await search.fill('관악산');
  await page.clock.fastForward(299);
  expect(keywords).toEqual(['', '']);
  const response = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return (
      url.pathname === '/api/mountains' &&
      url.searchParams.get('keyword') === '관악산' &&
      url.searchParams.get('page') === '0'
    );
  });
  await page.clock.fastForward(1);
  await response;
  await expect(page.locator('.mountain-card')).toHaveCount(1);
  expect(keywords).toEqual(['', '', '관악산']);
});

test('산 목록은 이전·다음 페이지를 이동한다', async ({ page }) => {
  await installMountainRoute(page);
  await page.route('**/api/mountains?*', async (route) => {
    const url = new URL(route.request().url());
    const pageNumber = Number(url.searchParams.get('page') ?? 0);
    const items = pageNumber === 0 ? MOUNTAINS.slice(0, 2) : MOUNTAINS.slice(2);

    await route.fulfill({
      json: {
        items,
        page: pageNumber,
        size: 2,
        totalElements: 3,
        totalPages: 2,
      },
    });
  });
  await page.goto('/mountains');

  const pagination = page.getByRole('navigation', { name: '산 목록 페이지' });
  await expect(pagination.getByText('1 / 2')).toBeVisible();
  await expect(pagination.getByRole('button', { name: '이전' })).toBeDisabled();
  await page.locator('.mountain-card').filter({ hasText: '관악산' }).click();
  await expect(page.getByRole('button', { name: '코스 탐색 설정' })).toBeEnabled();
  await pagination.getByRole('button', { name: '다음' }).click();
  await expect(page.locator('.mountain-card')).toHaveCount(1);
  await expect(page.locator('.mountain-card')).toContainText('청계산');
  await expect(page.getByText('선택한 산: 관악산')).toBeVisible();
  await expect(page.getByRole('button', { name: '코스 탐색 설정' })).toBeEnabled();
  await expect(pagination.getByText('2 / 2')).toBeVisible();
  await expect(pagination.getByRole('button', { name: '다음' })).toBeDisabled();

  await pagination.getByRole('button', { name: '이전' }).click();
  await expect(page.locator('.mountain-card')).toHaveCount(2);
});

test('산 목록 로딩과 조회 실패 상태에서 안내와 재시도를 제공한다', async ({ page }) => {
  let shouldFail = true;
  let releaseLoading: (() => void) | undefined;
  const loading = new Promise<void>((resolve) => {
    releaseLoading = resolve;
  });

  await page.route('**/api/mountains?*', async (route) => {
    await loading;

    if (shouldFail) {
      await route.fulfill({ status: 500, json: { code: 'INTERNAL_SERVER_ERROR' } });
      return;
    }

    await route.fulfill({ json: getMountainPage(new URL(route.request().url())) });
  });
  await page.goto('/mountains');

  await expect(page.getByText('산 목록을 불러오는 중이에요.')).toBeVisible();
  releaseLoading?.();
  await expect(page.getByRole('alert')).toContainText('산 목록을 불러오지 못했어요.');

  shouldFail = false;
  await page.getByRole('button', { name: '다시 시도' }).click();
  await expect(page.locator('.mountain-card')).toHaveCount(3);
});

test('산 카드는 키보드 선택과 Escape·버튼 선택 취소를 지원한다', async ({ page }) => {
  await installMountainRoute(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/mountains');

  const gwanaksan = page.locator('.mountain-card').filter({ hasText: '관악산' });
  const bukhansan = page.locator('.mountain-card').filter({ hasText: '북한산' });
  const mapSurface = page.locator('.orda-map-layout__map-surface');
  await expect(mapSurface).toHaveAttribute('data-map-ready', 'true');
  await expect(gwanaksan).toHaveAttribute('aria-pressed', 'false');
  await expect(bukhansan).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByRole('button', { name: '코스 탐색 설정' })).toBeDisabled();
  await gwanaksan.focus();
  await page.keyboard.press('Enter');
  await expect(gwanaksan).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: '코스 탐색 설정' })).toBeEnabled();
  const initialMapRevision = await mapSurface.getAttribute('data-map-view-revision');
  await bukhansan.focus();
  await page.keyboard.press('Enter');
  await expect(bukhansan).toHaveAttribute('aria-pressed', 'true');
  await expect(gwanaksan).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByText('선택한 산: 북한산')).toBeVisible();
  await expect.poll(() => mapSurface.getAttribute('data-map-center')).toBe('126.978000,37.658630');
  await expect
    .poll(() => mapSurface.getAttribute('data-map-view-revision'))
    .not.toBe(initialMapRevision);

  await page.keyboard.press('Escape');
  await expect(bukhansan).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByText('산을 선택하지 않았습니다.')).toBeVisible();

  await gwanaksan.scrollIntoViewIfNeeded();
  await gwanaksan.click();
  await page.getByRole('button', { name: '선택 취소' }).click();
  await expect(gwanaksan).toHaveAttribute('aria-pressed', 'false');
});

test('지도 산 마커 선택은 패널 선택 상태와 지도 포커스를 함께 갱신한다', async ({ page }) => {
  await installMountainRoute(page);
  await page.goto('/mountains');

  const mapSurface = page.locator('.orda-map-layout__map-surface');
  const bukhansan = page.locator('.mountain-card').filter({ hasText: '북한산' });
  await expect(mapSurface).toHaveAttribute('data-map-ready', 'true');
  await expect(bukhansan).toBeVisible();

  const box = await mapSurface.boundingBox();
  if (!box) throw new Error('산 선택 지도가 없습니다.');
  const center = (await mapSurface.getAttribute('data-map-center'))?.split(',').map(Number) as
    [number, number] | undefined;
  const zoom = Number(await mapSurface.getAttribute('data-map-zoom'));
  if (!center || center.some((coordinate) => !Number.isFinite(coordinate))) {
    throw new Error('지도 중심 좌표를 확인할 수 없습니다.');
  }

  const worldSize = 256 * 2 ** zoom;
  const toWorldPixel = ([longitude, latitude]: readonly [number, number]) => {
    const latitudeRadians = (latitude * Math.PI) / 180;
    return [
      ((longitude + 180) / 360) * worldSize,
      (0.5 - Math.log(Math.tan(Math.PI / 4 + latitudeRadians / 2)) / (2 * Math.PI)) * worldSize,
    ];
  };
  const [centerX, centerY] = toWorldPixel(center);
  const [longitude, latitude] = MOUNTAINS[1].geometry.coordinates;
  const [markerX, markerY] = toWorldPixel([longitude, latitude]);
  const markerPixel = [box.width / 2 + markerX - centerX, box.height / 2 + markerY - centerY];
  const serviceAreaResponse = page.waitForResponse(
    (response) => response.url().endsWith('/api/mountains/2/service-area') && response.ok(),
  );
  await page.mouse.click(box.x + markerPixel[0], box.y + markerPixel[1]);

  await serviceAreaResponse;
  await expect(bukhansan).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('선택한 산: 북한산')).toBeVisible();
  await expect.poll(() => mapSurface.getAttribute('data-map-center')).toBe('126.978000,37.658630');
  await expect(mapSurface).toHaveAttribute('data-map-zoom', '14');
});

test('잘못된 서비스 영역 좌표가 와도 산 선택 지도를 유지한다', async ({ page }) => {
  const pageErrors: Error[] = [];
  page.on('pageerror', (error) => pageErrors.push(error));
  await installMountainRoute(page);
  await page.route('**/api/mountains/1/service-area', (route) =>
    route.fulfill({
      json: {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            id: 1,
            geometry: { type: 'MultiPolygon', coordinates: null },
            properties: {
              areaId: 1,
              areaName: '잘못된 서비스 영역',
              mountainId: 1,
              datasetId: 1,
            },
          },
        ],
      },
    }),
  );
  await page.goto('/mountains');

  const serviceAreaResponse = page.waitForResponse(
    (response) => response.url().endsWith('/api/mountains/1/service-area') && response.ok(),
  );
  const gwanaksan = page.locator('.mountain-card').filter({ hasText: '관악산' });
  await gwanaksan.click();

  await serviceAreaResponse;
  await expect(gwanaksan).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.orda-map-layout__map-surface')).toHaveAttribute(
    'data-map-ready',
    'true',
  );
  await expect(page.getByRole('button', { name: '코스 탐색 설정' })).toBeEnabled();
  expect(pageErrors).toEqual([]);
});

test('서비스 영역 로딩과 빈 결과를 지도 근처에 구분해 안내한다', async ({ page }) => {
  let releaseServiceArea: (() => void) | undefined;
  const serviceAreaLoading = new Promise<void>((resolve) => {
    releaseServiceArea = resolve;
  });
  await installMountainRoute(page);
  await page.route('**/api/mountains/1/service-area', async (route) => {
    await serviceAreaLoading;
    await route.fulfill({ json: { type: 'FeatureCollection', features: [] } });
  });
  await page.goto('/mountains');

  await page.locator('.mountain-card').filter({ hasText: '관악산' }).click();
  await expect(page.getByText('서비스 영역을 불러오는 중이에요.')).toBeVisible();

  releaseServiceArea?.();
  await expect(page.getByText('표시할 서비스 영역이 없어요.')).toBeVisible();
  await expect(page.locator('.orda-map-layout__map-surface')).toHaveAttribute(
    'data-map-ready',
    'true',
  );
});

for (const [width, height] of [
  [320, 640],
  [390, 844],
]) {
  test(`${width}px에서 서비스 영역 오류 안내가 헤더와 지도 컨트롤에 가려지지 않는다`, async ({
    page,
  }) => {
    await installMountainRoute(page);
    await page.route('**/api/mountains/1/service-area', (route) =>
      route.fulfill({
        status: 500,
        json: { status: 500, code: 'INTERNAL_SERVER_ERROR', message: '조회 실패' },
      }),
    );
    await page.setViewportSize({ width, height });
    await page.goto('/mountains');
    await page.locator('.mountain-card').filter({ hasText: '관악산' }).click();

    const note = page.getByRole('alert').filter({ hasText: '서비스 영역을 불러오지 못했어요.' });
    await expect(note).toHaveText('서비스 영역을 불러오지 못했어요.');
    await expect(note).toBeInViewport({ ratio: 1 });
    const noteBox = await note.boundingBox();
    if (!noteBox) throw new Error('서비스 영역 오류 안내가 보여야 합니다.');
    for (const overlay of [
      page.getByRole('button', { name: '이용 안내', exact: true }),
      page.locator('.orda-map-layout__header'),
      page.getByRole('group', { name: '지도 컨트롤' }),
      page.locator('.ol-zoom'),
      page.locator('.ol-attribution'),
      page.getByRole('complementary', { name: '산 선택 패널' }),
    ]) {
      await expect(overlay).toBeVisible();
      const box = await overlay.boundingBox();
      if (!box) throw new Error('지도 위 UI가 보여야 합니다.');
      expect(box.y + box.height <= noteBox.y || noteBox.y + noteBox.height <= box.y).toBe(true);
    }
  });
}

test('서비스 영역 조회 실패를 안내하면서 산 선택 지도는 유지한다', async ({ page }) => {
  await installMountainRoute(page);
  await page.route('**/api/mountains/1/service-area', (route) =>
    route.fulfill({
      status: 500,
      json: { status: 500, code: 'INTERNAL_SERVER_ERROR', message: '조회 실패' },
    }),
  );
  await page.goto('/mountains');

  const gwanaksan = page.locator('.mountain-card').filter({ hasText: '관악산' });
  await gwanaksan.click();

  await expect(page.getByRole('alert')).toContainText('서비스 영역을 불러오지 못했어요.');
  await expect(gwanaksan).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.orda-map-layout__map-surface')).toHaveAttribute(
    'data-map-ready',
    'true',
  );
});
