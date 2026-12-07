import { expect, isDomainApiRequest, test } from '../fixtures/authenticatedTest';
import type { Page } from '@playwright/test';
import { CALORIE_NOTICE, calorieCases } from '../fixtures/calorieCases';
import { mockRouteMountain } from '../fixtures/routeMountain';

test.beforeEach(async ({ page }) => {
  await mockRouteMountain(page);
});

const SEARCH_URL = '/routes/results?mountainId=1&startNodeId=10&endNodeId=20';

const SUCCESS_RESPONSE = {
  mountainId: '1',
  startNodeId: '10',
  endNodeId: '20',
  candidates: [
    {
      rank: 1,
      priorityCondition: 'DIST_FIRST',
      lengthM: 1234.5,
      estTimeMin: 52.0,
      estimatedSteps: 1815,
      stepLengthM: 0.68,
      estimatedCaloriesKcal: 382,
      calorieWeightKg: 70,
      calorieMet: 6,
      ascentM: 152.4,
      descentM: 38.6,
      edgeIds: ['3', '7'],
      geometry: {
        type: 'LineString',
        coordinates: [
          [126.9518, 37.4602],
          [126.9575, 37.4531],
          [126.9644, 37.4447],
        ],
      },
    },
    {
      rank: 2,
      priorityCondition: 'DIST_FIRST',
      lengthM: 860,
      estTimeMin: null,
      estimatedSteps: null,
      stepLengthM: null,
      estimatedCaloriesKcal: null,
      calorieWeightKg: 70,
      calorieMet: 6,
      // 고도 자료가 없는 후보. 0으로 채우지 않는다.
      ascentM: null,
      descentM: null,
      edgeIds: ['4'],
      geometry: {
        type: 'LineString',
        coordinates: [
          [126.9518, 37.4602],
          [126.9644, 37.4447],
        ],
      },
    },
  ],
};

function errorResponse(status: number, code: string) {
  return {
    status,
    code,
    message: '서버 메시지는 화면 분기에 쓰지 않는다',
    details: [],
    traceId: 'trace-test',
  };
}

async function mockRouteSearch(page: Page, status: number, body: object) {
  const requests: unknown[] = [];
  await page.route('**/api/routes/search', async (route) => {
    requests.push({ method: route.request().method(), body: route.request().postDataJSON() });
    await route.fulfill({ status, json: body });
  });
  return requests;
}

test('노드 ID가 있으면 경로 탐색 API 결과를 카드로 보여주고 없는 지표를 채우지 않는다', async ({
  page,
}) => {
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const requests: unknown[] = [];
  await page.route('**/api/routes/search', async (route) => {
    requests.push({ method: route.request().method(), body: route.request().postDataJSON() });
    await gate;
    await route.fulfill({ status: 200, json: SUCCESS_RESPONSE });
  });
  await page.setViewportSize({ width: 440, height: 956 });
  await page.goto(SEARCH_URL);

  await expect(page.getByRole('heading', { name: '경로 탐색 결과' })).toBeVisible();
  await expect(
    page.getByRole('status').filter({ hasText: '경로 후보를 탐색하고 있어요' }),
  ).toBeVisible();
  await expect(page.locator('[aria-busy="true"]')).toBeVisible();
  release();

  await expect(page.getByRole('article')).toHaveCount(2);
  expect(requests).toEqual([
    { method: 'POST', body: { mountainId: '1', startNodeId: '10', endNodeId: '20' } },
  ]);
  await expect(
    page.getByText('2개 경로 후보 · 거리, 예상 시간, 누적 상승은 서버 탐색 결과입니다.'),
  ).toBeVisible();
  await expect(page.getByText('예시 데이터')).toHaveCount(0);

  const first = page.getByRole('article', { name: '경로 후보 1: 거리 우선 경로' });
  const firstMetrics = first.getByRole('definition');
  await expect(firstMetrics).toHaveText(['1.23km', '52분', '152m', '약 1,815걸음', '382 kcal']);
  await expect(first.getByText('한 걸음 68cm 기준', { exact: true })).toBeVisible();
  await expect(first.getByText(/계단 \d+곳|시설 \d+곳/)).toHaveCount(0);
  await expect(first.getByRole('button', { name: '코스 편집' })).toHaveCount(0);

  const second = page.getByRole('article', { name: '경로 후보 2: 거리 우선 경로' });
  await expect(second.getByRole('definition')).toHaveText([
    '860m',
    '정보 없음',
    '정보 없음',
    '정보 없음',
    '정보 없음',
  ]);
  await expect(second.locator('.route-candidate__step-basis')).toHaveCount(0);

  const firstSelect = page.getByRole('button', { name: '경로 후보 1: 거리 우선 경로 선택' });
  const secondSelect = page.getByRole('button', { name: '경로 후보 2: 거리 우선 경로 선택' });
  await expect(firstSelect).toHaveAttribute('aria-pressed', 'true');
  await secondSelect.click();
  await expect(secondSelect).toHaveAttribute('aria-pressed', 'true');
  await expect(page).toHaveURL(/candidate=rank-2/);

  // 이 테스트는 탐색 결과와 후보 선택을 확인한다.
  // 지형 분석 동작은 route-elevation.spec.ts에서 별도로 검증한다.
  await expect(page.locator('.orda-map-layout__map-surface')).toHaveAttribute(
    'data-map-ready',
    'true',
  );
});

test('ROUTE_NOT_FOUND는 경로 없음 안내를 보여주고 후보와 선형을 만들지 않는다', async ({
  page,
}) => {
  await mockRouteSearch(page, 404, errorResponse(404, 'ROUTE_NOT_FOUND'));
  await page.goto(SEARCH_URL);

  const alert = page.getByRole('alert');
  await expect(alert).toContainText('이동 가능한 경로를 찾지 못했어요');
  await expect(alert).toContainText('출발지나 도착지를 바꿔 다시 탐색해주세요.');
  await expect(alert).not.toContainText('서버 메시지는 화면 분기에 쓰지 않는다');
  await expect(page.getByRole('article')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '다시 시도' })).toHaveCount(0);
});

test('ROUTE_SAME_POINT는 경로 없음과 다른 안내를 보여준다', async ({ page }) => {
  await mockRouteSearch(page, 400, errorResponse(400, 'ROUTE_SAME_POINT'));
  await page.goto('/routes/results?mountainId=1&startNodeId=10&endNodeId=10');

  const alert = page.getByRole('alert');
  await expect(alert).toContainText('출발지와 도착지가 같아요');
  await expect(alert).toContainText('서로 다른 지점을 출발지와 도착지로 선택해주세요.');
  await expect(alert).not.toContainText('이동 가능한 경로를 찾지 못했어요');
  await expect(page.getByRole('article')).toHaveCount(0);
});

test('UNAUTHORIZED는 저장된 토큰을 지우고 로그인 화면으로 이동한다', async ({ page }) => {
  await mockRouteSearch(page, 401, errorResponse(401, 'UNAUTHORIZED'));
  await page.goto('/routes/results?mountainId=1&startNodeId=10&endNodeId=20');

  await expect(page).toHaveURL(/\/login\?redirect=/);
  expect(await page.evaluate(() => localStorage.getItem('orda.accessToken'))).toBeNull();
});

test('빈 후보 목록은 결과 없음으로, 알 수 없는 서버 오류는 재시도로 안내한다', async ({ page }) => {
  let attempt = 0;
  await page.route('**/api/routes/search', async (route) => {
    attempt += 1;
    if (attempt === 1) {
      await route.fulfill({ status: 500, json: errorResponse(500, 'INTERNAL_SERVER_ERROR') });
    } else {
      await route.fulfill({ status: 200, json: { ...SUCCESS_RESPONSE, candidates: [] } });
    }
  });
  await page.goto(SEARCH_URL);

  await expect(page.getByRole('alert')).toContainText('경로를 탐색하지 못했어요');
  await page.getByRole('button', { name: '다시 시도' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: '탐색된 경로 후보가 없어요' }),
  ).toBeVisible();
  await expect(page.getByRole('article')).toHaveCount(0);
  expect(attempt).toBe(2);
});

test('노드 ID가 하나라도 없으면 API를 호출하지 않고 기존 예시 코스를 그대로 보여준다', async ({
  page,
}) => {
  const apiRequests: string[] = [];
  page.on('request', (request) => {
    if (isDomainApiRequest(request.url())) apiRequests.push(request.url());
  });

  for (const url of ['/routes/results', '/routes/results?mountainId=1&startNodeId=10']) {
    await page.goto(url);
    await expect(page.getByRole('heading', { name: '경로 분석 결과' })).toBeVisible();
    await expect(page.getByText('3개 코스 · 모든 지표는 예시 데이터입니다.')).toBeVisible();
    await expect(page.getByRole('article', { name: '예시 코스 1: 능선 조망 코스' })).toBeVisible();
  }
  expect(apiRequests).toEqual([]);
});

const GENTLE_SLOPE_CANDIDATE = {
  rank: 2,
  priorityCondition: 'GENTLE_SLOPE',
  lengthM: 1580,
  estTimeMin: 70,
  ascentM: 98.6,
  descentM: 21.2,
  edgeIds: ['8', '9'],
  geometry: {
    type: 'LineString',
    coordinates: [
      [126.9518, 37.4602],
      [126.9552, 37.4489],
      [126.9644, 37.4447],
    ],
  },
};

test('선택한 탐색 기준을 서버 코드로 보내고 기준별 후보 이름을 보여준다', async ({ page }) => {
  const requests = await mockRouteSearch(page, 200, {
    ...SUCCESS_RESPONSE,
    candidates: [SUCCESS_RESPONSE.candidates[0], GENTLE_SLOPE_CANDIDATE],
  });
  await page.goto(`${SEARCH_URL}&priorities=distance,gentle-slope`);

  await expect(page.getByRole('article')).toHaveCount(2);
  expect(requests).toEqual([
    {
      method: 'POST',
      body: {
        mountainId: '1',
        startNodeId: '10',
        endNodeId: '20',
        priorityConditions: ['DIST_FIRST', 'GENTLE_SLOPE'],
      },
    },
  ]);
  await expect(page.getByRole('article', { name: '경로 후보 1: 거리 우선 경로' })).toBeVisible();
  const gentle = page.getByRole('article', { name: '경로 후보 2: 완만한 경사 경로' });
  await expect(gentle.getByText('완만한 경사', { exact: true })).toBeVisible();
  await expect(gentle.getByRole('definition')).toHaveText([
    '1.58km',
    '1시간 10분',
    '99m',
    '정보 없음',
    '정보 없음',
  ]);
  await expect(gentle.locator('.route-candidate__step-basis')).toHaveCount(0);
  await expect(page.getByRole('note')).toHaveCount(0);
});

test('기준이 달라도 같은 경로라 후보가 합쳐지면 그 사실을 안내한다', async ({ page }) => {
  const requests = await mockRouteSearch(page, 200, {
    ...SUCCESS_RESPONSE,
    candidates: [SUCCESS_RESPONSE.candidates[0]],
  });
  // 서버는 같은 경로를 앞 순위(거리 우선) 후보 하나로 합쳐 돌려준다.
  await page.goto(`${SEARCH_URL}&priorities=distance,gentle-slope`);

  await expect(page.getByRole('article')).toHaveCount(1);
  expect(requests).toHaveLength(1);
  await expect(page.getByRole('note')).toHaveText(
    '완만한 경사 경로가 다른 후보와 같아 하나로 보여드려요.',
  );
});

test('반영할 탐색 기준이 없으면 기준 없이 요청한다', async ({ page }) => {
  const requests = await mockRouteSearch(page, 200, SUCCESS_RESPONSE);
  await page.goto(`${SEARCH_URL}&priorities=unknown`);

  await expect(page.getByRole('article')).toHaveCount(2);
  expect(requests).toEqual([
    { method: 'POST', body: { mountainId: '1', startNodeId: '10', endNodeId: '20' } },
  ]);
});

test('완만한 경사만 고르면 그 기준만 보낸다', async ({ page }) => {
  const requests = await mockRouteSearch(page, 200, {
    ...SUCCESS_RESPONSE,
    candidates: [{ ...GENTLE_SLOPE_CANDIDATE, rank: 1 }],
  });
  await page.goto(`${SEARCH_URL}&priorities=gentle-slope`);

  await expect(page.getByRole('article', { name: '경로 후보 1: 완만한 경사 경로' })).toBeVisible();
  expect(requests).toEqual([
    {
      method: 'POST',
      body: {
        mountainId: '1',
        startNodeId: '10',
        endNodeId: '20',
        priorityConditions: ['GENTLE_SLOPE'],
      },
    },
  ]);
  await expect(page.getByRole('note')).toHaveCount(0);
});

const walkingCases = [
  {
    name: '정상값',
    estimatedSteps: 1471,
    stepLengthM: 0.68,
    expectedSteps: '약 1,471걸음',
    expectedBasis: '한 걸음 68cm 기준',
  },
  {
    name: '실제 0',
    estimatedSteps: 0,
    stepLengthM: 0.68,
    expectedSteps: '0걸음',
    expectedBasis: '한 걸음 68cm 기준',
  },
  {
    name: 'null',
    estimatedSteps: null,
    stepLengthM: null,
    expectedSteps: '정보 없음',
    expectedBasis: null,
  },
  {
    name: '필드 누락',
    estimatedSteps: undefined,
    stepLengthM: undefined,
    expectedSteps: '정보 없음',
    expectedBasis: null,
  },
  {
    name: '보폭 변경',
    estimatedSteps: 1429,
    stepLengthM: 0.7,
    expectedSteps: '약 1,429걸음',
    expectedBasis: '한 걸음 70cm 기준',
  },
];

for (const scenario of walkingCases) {
  test(`경로 후보 걸음 수 표시: ${scenario.name}`, async ({ page }) => {
    await mockRouteSearch(page, 200, {
      ...SUCCESS_RESPONSE,
      candidates: [
        {
          ...SUCCESS_RESPONSE.candidates[0],
          lengthM: 1000,
          estimatedSteps: scenario.estimatedSteps,
          stepLengthM: scenario.stepLengthM,
        },
      ],
    });

    await page.goto(SEARCH_URL);

    const card = page.getByRole('article', {
      name: '경로 후보 1: 거리 우선 경로',
    });

    const metric = card.locator('.route-candidate__metrics > div').filter({
      has: page.getByText('예상 걸음 수', { exact: true }),
    });

    await expect(metric.getByRole('definition')).toHaveText(scenario.expectedSteps);

    const basis = card.locator('.route-candidate__step-basis');

    if (scenario.expectedBasis === null) {
      await expect(basis).toHaveCount(0);
    } else {
      await expect(basis).toHaveText(scenario.expectedBasis);
    }
  });
}

for (const scenario of calorieCases) {
  test(`경로 후보 칼로리 표시: ${scenario.name}`, async ({ page }) => {
    await mockRouteSearch(page, 200, {
      ...SUCCESS_RESPONSE,
      candidates: [
        {
          ...SUCCESS_RESPONSE.candidates[0],
          estimatedCaloriesKcal: undefined,
          calorieWeightKg: undefined,
          calorieMet: undefined,
          ...scenario.fields,
        },
      ],
    });
    await page.goto(SEARCH_URL);

    const card = page.getByRole('article', { name: '경로 후보 1: 거리 우선 경로' });
    const metric = card.locator('.route-candidate__metrics > div').filter({
      has: page.getByText('예상 소모 칼로리', { exact: true }),
    });
    await expect(metric.getByRole('definition')).toHaveText(scenario.expectedCalories);

    const basis = card.locator('.route-candidate__calorie-basis');
    if (scenario.expectedBasis === null) {
      await expect(basis).toHaveCount(0);
    } else {
      await expect(basis).toHaveText(`${scenario.expectedBasis} ${CALORIE_NOTICE}`);
    }
  });
}

test('결과 화면 지도 컨트롤에 탐색한 산 이름을 표시한다', async ({ page }) => {
  await mockRouteSearch(page, 200, SUCCESS_RESPONSE);
  await page.route('**/api/mountains/1', (route) =>
    route.fulfill({
      json: {
        mountainId: '1',
        mountainName: '북한산',
        sourceMountainCode: null,
        sourceOldMountainCode: null,
        serviceAvailable: true,
        addressLabel: '서울특별시 강북구',
        provinceName: '서울특별시',
        districtName: '강북구',
        elevationMeters: 836,
        geometry: { type: 'Point', coordinates: [126.978, 37.65863] },
      },
    }),
  );
  await page.goto(SEARCH_URL);

  await expect(page.getByRole('article')).toHaveCount(2);
  const controls = page.getByRole('group', { name: '지도 컨트롤' });
  await expect(controls).toContainText('북한산');
  await expect(controls).not.toContainText('관악산');
});

test('결과 화면 [맞춤 경로] 탭은 예시 화면이 아닌 현재 탐색 결과를 유지한다', async ({ page }) => {
  await mockRouteSearch(page, 200, SUCCESS_RESPONSE);
  // 하단 내비게이션은 모바일 화면에서만 보인다.
  await page.setViewportSize({ width: 440, height: 956 });
  await page.goto(`${SEARCH_URL}&candidate=rank-2`);
  await expect(page.getByRole('article')).toHaveCount(2);

  const routeTab = page
    .getByRole('navigation', { name: '코스 결과 내비게이션' })
    .getByRole('link', { name: '맞춤 경로' });
  await expect(routeTab).toHaveAttribute('aria-current', 'page');
  await routeTab.click();
  await expect(page).toHaveURL(`${SEARCH_URL}&candidate=rank-2`);
  await expect(page.getByRole('heading', { name: '경로 탐색 결과' })).toBeVisible();
  await expect(page.getByText('예시 데이터')).toHaveCount(0);
});
