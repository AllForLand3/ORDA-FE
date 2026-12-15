import type { Page, Route } from '@playwright/test';

import type {
  RouteElevationRequest,
  RouteElevationResponse,
} from '../../src/features/analysis/types/routeElevation';
import type { RouteSearchResponse } from '../../src/features/route/types/route-search';
import type { GeoJsonLineString } from '../../src/shared/types/geojson';
import { expect, test } from '../fixtures/authenticatedTest';
import { mockRouteMountain } from '../fixtures/routeMountain';

const SEARCH_URL = '/routes/results?mountainId=1&startNodeId=10&endNodeId=20';

const PROBE_PATH = '/tests/fixtures/terrainChartProbe.ts';

const FIRST_GEOMETRY: GeoJsonLineString = {
  type: 'LineString',
  coordinates: [
    [126.9518, 37.4602],
    [126.9575, 37.4531],
    [126.9644, 37.4447],
  ],
};

const SECOND_GEOMETRY: GeoJsonLineString = {
  type: 'LineString',
  coordinates: [
    [126.9518, 37.4602],
    [126.9601, 37.4512],
    [126.9644, 37.4447],
  ],
};

const THIRD_GEOMETRY: GeoJsonLineString = {
  type: 'LineString',
  coordinates: [
    [126.9518, 37.4602],
    [126.9582, 37.4551],
    [126.9651, 37.4452],
  ],
};

const SEARCH_RESPONSE: RouteSearchResponse = {
  mountainId: '1',
  startNodeId: '10',
  endNodeId: '20',
  candidates: [
    {
      rank: 1,
      priorityCondition: 'DIST_FIRST',
      lengthM: 1234.5,
      estTimeMin: 52,
      ascentM: null,
      descentM: null,
      edgeIds: ['3', '7'],
      geometry: FIRST_GEOMETRY,
    },
    {
      rank: 2,
      priorityCondition: 'DIST_FIRST',
      lengthM: 860,
      estTimeMin: null,
      ascentM: null,
      descentM: null,
      edgeIds: ['4'],
      geometry: SECOND_GEOMETRY,
    },
  ],
};

const FIRST_PROFILE: RouteElevationResponse = {
  mountainId: '1',
  demId: '1',
  demName: '후보 A DEM',
  resolutionM: 30,
  sampleIntervalM: 25,
  lengthM: 50,
  analysis: {
    ascentM: 10,
    descentM: 5,
    maxElevationM: 110,
    minElevationM: 100,
    sampleCount: 3,
    missingCount: 0,
  },
  samples: [
    { seqNo: 1, distanceM: 0, elevationM: 100 },
    { seqNo: 2, distanceM: 25, elevationM: 110 },
    { seqNo: 3, distanceM: 50, elevationM: 105 },
  ],
};

const SECOND_PROFILE: RouteElevationResponse = {
  mountainId: '1',
  demId: '1',
  demName: '후보 B DEM',
  resolutionM: 30,
  sampleIntervalM: 25,
  lengthM: 75,
  analysis: {
    ascentM: 15,
    descentM: 0,
    maxElevationM: 215,
    minElevationM: 200,
    sampleCount: 4,
    missingCount: 0,
  },
  samples: [
    { seqNo: 1, distanceM: 0, elevationM: 200 },
    { seqNo: 2, distanceM: 25, elevationM: 205 },
    { seqNo: 3, distanceM: 50, elevationM: 210 },
    { seqNo: 4, distanceM: 75, elevationM: 215 },
  ],
};

const EMPTY_NEARBY = {
  mountainId: '1',
  radiusM: 200,
  spots: {
    dataAvailable: true,
    counts: {},
    items: [],
  },
  facilities: {
    dataAvailable: true,
    counts: {},
    items: [],
  },
};

type ElevationResponder = (
  route: Route,
  request: RouteElevationRequest,
  attempt: number,
) => Promise<void>;

/** 테스트가 원하는 시점에 응답을 진행하도록 한다. */
function createGate() {
  let release = () => {};

  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });

  return { promise, release };
}

function terrainPanel(page: Page) {
  return page.getByRole('region', {
    name: '후보 경로 고도 분석',
    exact: true,
  });
}

function completedResult(page: Page) {
  return page.getByRole('region', {
    name: '고도 분석 결과',
    exact: true,
  });
}

function metrics(page: Page) {
  return completedResult(page).locator('[aria-label="고도 분석 통계"] dd');
}

async function installElevationMock(page: Page, respond: ElevationResponder) {
  const requests: RouteElevationRequest[] = [];

  await page.route('**/api/routes/elevation-profile', async (route) => {
    const request = route.request().postDataJSON() as RouteElevationRequest;

    requests.push(request);

    await respond(route, request, requests.length);
  });

  return requests;
}

async function openTerrain(page: Page) {
  await page
    .getByRole('tab', {
      name: '지형 분석',
      exact: true,
    })
    .click();

  await expect(terrainPanel(page)).toBeVisible();
}

async function selectCandidate(page: Page, rank: number) {
  await page
    .getByRole('tab', {
      name: '코스 비교',
      exact: true,
    })
    .click();

  await page
    .getByRole('button', {
      name: `경로 후보 ${rank}: 거리 우선 경로 선택`,
      exact: true,
    })
    .click();

  await openTerrain(page);
}

async function waitForChart(page: Page) {
  const chart = page.locator('.elevation-profile__chart');

  await expect(chart.locator('svg')).toBeVisible({
    timeout: 15_000,
  });

  await expect(chart).toHaveAttribute('data-chart-ready', 'true');
}

async function readChart(page: Page) {
  return page.evaluate(async (path) => {
    const probe: typeof import('../fixtures/terrainChartProbe') = await import(path);

    return probe.readChart();
  }, PROBE_PATH);
}

test.beforeEach(async ({ page }) => {
  await mockRouteMountain(page);
  await page.route('https://*.tile.openstreetmap.org/**', (route) => route.abort());

  await page.route('**/api/routes/search', (route) => route.fulfill({ json: SEARCH_RESPONSE }));

  await page.route('**/api/routes/nearby', (route) => route.fulfill({ json: EMPTY_NEARBY }));
});

test('후보를 바꾸면 보행 요약의 예상 시간과 칼로리가 선택한 서버 값으로 바뀐다', async ({
  page,
}) => {
  await page.route('**/api/routes/search', (route) =>
    route.fulfill({
      json: {
        ...SEARCH_RESPONSE,
        candidates: SEARCH_RESPONSE.candidates.map((candidate, index) => ({
          ...candidate,
          estTimeMin: index === 0 ? 65.4 : 0,
          estimatedCaloriesKcal: index === 0 ? 1176 : 0,
          calorieWeightKg: index === 0 ? 82.5 : 70,
          calorieMet: index === 0 ? 7.5 : 6,
        })),
      },
    }),
  );
  await installElevationMock(page, (route) => route.fulfill({ json: FIRST_PROFILE }));
  await page.goto(SEARCH_URL);
  await openTerrain(page);

  const summary = page.getByRole('region', { name: '보행 요약', exact: true });
  const duration = summary
    .locator('dl > div')
    .filter({ has: page.getByText('예상 시간', { exact: true }) })
    .getByRole('definition');
  const calorie = summary
    .locator('dl > div')
    .filter({
      has: page.getByText('예상 소모 칼로리', { exact: true }),
    })
    .getByRole('definition');
  await expect(calorie).toHaveText('1,176 kcal');
  await expect(duration).toHaveText('1시간 5분');
  await summary.getByText('계산 기준 보기', { exact: true }).click();
  await expect(summary.locator('details p')).toContainText(
    '체중 82.5kg · 등산 7.5 MET 기준의 예상값입니다.',
  );

  await selectCandidate(page, 2);
  await expect(duration).toHaveText('0분');
  await expect(calorie).toHaveText('0 kcal');
  await summary.getByText('계산 기준 보기', { exact: true }).click();
  await expect(summary.locator('details p')).toContainText(
    '체중 70kg · 등산 6.0 MET 기준의 예상값입니다.',
  );
  await expect(summary).not.toContainText('82.5kg');
});

test('지형 분석 탭에서만 선택 후보를 요청하고 API 통계와 툴팁을 표시한다', async ({ page }) => {
  const requests = await installElevationMock(page, async (route) => {
    expect(route.request().method()).toBe('POST');
    expect(route.request().headers().authorization).toBe('Bearer e2e-access-token');

    // 샘플과 다른 통계를 전달해 FE 재계산 여부를 확인한다.
    await route.fulfill({
      json: {
        ...FIRST_PROFILE,
        analysis: {
          ...FIRST_PROFILE.analysis,
          ascentM: 123.44,
          descentM: 45.66,
          maxElevationM: 456.78,
          minElevationM: -3.26,
        },
      },
    });
  });

  await page.goto(SEARCH_URL);

  await expect(page.getByRole('article')).toHaveCount(2);
  expect(requests).toHaveLength(0);

  await openTerrain(page);
  await waitForChart(page);

  expect(requests).toEqual([
    {
      mountainId: '1',
      demId: '1',
      sampleIntervalM: 25,
      geometry: FIRST_GEOMETRY,
    },
  ]);

  // 총거리는 탐색 카드의 1234.5가 아닌 고도 API의 50을 사용한다.
  await expect(page.locator('[aria-label="보행 요약 지표"] dd').first()).toHaveText('50 m');
  await expect(metrics(page)).toHaveText(['123.4 m', '45.7 m', '456.8 m', '-3.3 m']);

  const chart = await readChart(page);

  expect(chart.data).toEqual([
    [0, 100],
    [25, 110],
    [50, 105],
  ]);
  expect(chart.max).toBe(50);

  await page.evaluate(async (path) => {
    const probe: typeof import('../fixtures/terrainChartProbe') = await import(path);

    probe.captureChart().chart.dispatchAction({
      type: 'showTip',
      seriesIndex: 0,
      dataIndex: 1,
    });
  }, PROBE_PATH);

  const svg = page.locator('.elevation-profile__chart svg');

  await expect(svg).toContainText('거리 25 m');
  await expect(svg).toContainText('고도 110 m');
});

test('후보를 바꾸면 그래프와 통계가 바뀌고 이전 후보는 캐시를 재사용한다', async ({ page }) => {
  const completionStatus = completedResult(page).getByRole('status').filter({
    hasText: '고도 분석이 완료됐어요.',
  });
  const requests = await installElevationMock(page, async (route, request) => {
    const first = JSON.stringify(request.geometry) === JSON.stringify(FIRST_GEOMETRY);

    await route.fulfill({
      json: first ? FIRST_PROFILE : SECOND_PROFILE,
    });
  });

  await page.goto(SEARCH_URL);
  await openTerrain(page);
  await waitForChart(page);

  await expect(
    completedResult(page).getByText('후보 A DEM', {
      exact: true,
    }),
  ).toBeVisible();

  await selectCandidate(page, 2);
  await waitForChart(page);
  await expect(completionStatus).toHaveText('고도 분석이 완료됐어요.');

  await expect(
    completedResult(page).getByText('후보 B DEM', {
      exact: true,
    }),
  ).toBeVisible();

  const walkingSummary = page.getByRole('region', { name: '보행 요약', exact: true });
  await expect(walkingSummary.getByRole('definition').first()).toHaveText('75 m');
  await expect(
    walkingSummary.locator('dl > div').filter({ hasText: '예상 시간' }).getByRole('definition'),
  ).toHaveText('정보 없음');
  await expect(metrics(page)).toHaveText(['15 m', '0 m', '215 m', '200 m']);

  expect((await readChart(page)).data).toEqual([
    [0, 200],
    [25, 205],
    [50, 210],
    [75, 215],
  ]);

  await expect(page.getByText('후보 A DEM', { exact: true })).toHaveCount(0);

  await selectCandidate(page, 1);
  await waitForChart(page);
  await expect(completionStatus).toHaveText('고도 분석이 완료됐어요.');

  await expect(
    completedResult(page).getByText('후보 A DEM', {
      exact: true,
    }),
  ).toBeVisible();

  expect(requests).toHaveLength(2);
});

test('이전 후보의 지연 응답이 현재 후보의 결과를 덮어쓰지 않는다', async ({ page }) => {
  const delayed = createGate();
  const finished = createGate();

  const requests = await installElevationMock(page, async (route, request) => {
    const first = JSON.stringify(request.geometry) === JSON.stringify(FIRST_GEOMETRY);

    if (!first) {
      await route.fulfill({ json: SECOND_PROFILE });
      return;
    }

    try {
      await delayed.promise;

      try {
        await route.fulfill({ json: FIRST_PROFILE });
      } catch (error) {
        // 후보 전환으로 취소된 요청은 응답 전달이 불가능할 수 있다.
        if (!route.request().failure()) {
          throw error;
        }
      }
    } finally {
      finished.release();
    }
  });

  try {
    await page.goto(SEARCH_URL);
    await openTerrain(page);

    await expect.poll(() => requests.length).toBe(1);

    await expect(
      terrainPanel(page).getByText('고도 정보를 불러오고 있어요', { exact: true }),
    ).toBeVisible();

    await expect(completedResult(page)).toHaveCount(0);

    await selectCandidate(page, 2);
    await waitForChart(page);

    await expect(
      completedResult(page).getByText('후보 B DEM', {
        exact: true,
      }),
    ).toBeVisible();

    delayed.release();
    await finished.promise;

    await expect(
      completedResult(page).getByText('후보 B DEM', {
        exact: true,
      }),
    ).toBeVisible();

    await expect(page.getByText('후보 A DEM', { exact: true })).toHaveCount(0);

    expect((await readChart(page)).data[0]).toEqual([0, 200]);
  } finally {
    delayed.release();
  }
});

test('재탐색에서 같은 rank의 형상이 바뀌면 이전 결과를 재사용하지 않는다', async ({ page }) => {
  const nextSearch: RouteSearchResponse = {
    ...SEARCH_RESPONSE,
    endNodeId: '30',
    candidates: [
      {
        ...SEARCH_RESPONSE.candidates[0],
        geometry: THIRD_GEOMETRY,
        edgeIds: ['8', '9'],
      },
    ],
  };

  await page.route('**/api/routes/search', async (route) => {
    const request = route.request().postDataJSON() as {
      endNodeId: string;
    };

    await route.fulfill({
      json: request.endNodeId === '30' ? nextSearch : SEARCH_RESPONSE,
    });
  });

  const requests = await installElevationMock(page, async (route, request) => {
    const next = JSON.stringify(request.geometry) === JSON.stringify(THIRD_GEOMETRY);

    await route.fulfill({
      json: next
        ? {
            ...SECOND_PROFILE,
            demName: '재탐색 DEM',
          }
        : FIRST_PROFILE,
    });
  });

  await page.goto(SEARCH_URL);
  await openTerrain(page);
  await waitForChart(page);

  await expect(
    completedResult(page).getByText('후보 A DEM', {
      exact: true,
    }),
  ).toBeVisible();

  // 새로고침 없이 이동해 같은 QueryClient의 캐시가 유지되게 한다.
  await page.evaluate(() => {
    history.pushState(
      {},
      '',
      '/routes/results?mountainId=1&startNodeId=10&endNodeId=30&candidate=rank-1&tab=terrain',
    );
    window.dispatchEvent(new PopStateEvent('popstate'));
  });

  await expect(
    completedResult(page).getByText('재탐색 DEM', {
      exact: true,
    }),
  ).toBeVisible();

  await expect(page.getByText('후보 A DEM', { exact: true })).toHaveCount(0);

  expect(requests).toHaveLength(2);
  expect(requests[1].geometry).toEqual(THIRD_GEOMETRY);
});

test('부분 결측을 유지하고 결측 구간의 그래프 선을 연결하지 않는다', async ({ page }) => {
  const elevations = [100, 110, null, 120, 130];

  const samples = elevations.map((elevationM, index) => ({
    seqNo: index + 1,
    distanceM: index * 25,
    elevationM,
  }));

  await installElevationMock(page, async (route) => {
    await route.fulfill({
      json: {
        ...FIRST_PROFILE,
        lengthM: 100,
        analysis: {
          ascentM: 20,
          descentM: 0,
          maxElevationM: 130,
          minElevationM: 100,
          sampleCount: 5,
          missingCount: 1,
        },
        samples,
      },
    });
  });

  await page.goto(SEARCH_URL);
  await openTerrain(page);
  await waitForChart(page);

  const chart = await readChart(page);

  expect(chart.data).toEqual([
    [0, 100],
    [25, 110],
    [50, null],
    [75, 120],
    [100, 130],
  ]);
  expect(chart.connectNulls).toBe(false);

  // 실제 SVG 선도 두 구간으로 나뉘는지 확인한다.
  expect(chart.linePaths.join(' ').match(/[Mm]/g)?.length).toBe(2);
  expect(chart.linePaths.join(' ')).not.toMatch(/NaN|Infinity/);

  await expect(
    completedResult(page).getByText('전체 5개 중 고도 미제공 1개', { exact: true }),
  ).toBeVisible();

  await page
    .getByText('고도 데이터 표 보기', {
      exact: true,
    })
    .click();

  await expect(page.locator('.elevation-profile__table tbody tr')).toHaveCount(5);

  await expect(
    page.locator('.elevation-profile__table td', {
      hasText: '고도 미제공',
    }),
  ).toHaveCount(1);
});

test('실제 고도와 상승·하강 0을 미제공으로 바꾸지 않는다', async ({ page }) => {
  await installElevationMock(page, async (route) => {
    await route.fulfill({
      json: {
        ...FIRST_PROFILE,
        analysis: {
          ascentM: 0,
          descentM: 0,
          maxElevationM: 0,
          minElevationM: 0,
          sampleCount: 3,
          missingCount: 0,
        },
        samples: [0, 25, 50].map((distanceM, index) => ({
          seqNo: index + 1,
          distanceM,
          elevationM: 0,
        })),
      },
    });
  });

  await page.goto(SEARCH_URL);
  await openTerrain(page);
  await waitForChart(page);

  await expect(page.locator('[aria-label="보행 요약 지표"] dd').first()).toHaveText('50 m');
  await expect(metrics(page)).toHaveText(['0 m', '0 m', '0 m', '0 m']);

  expect((await readChart(page)).data).toEqual([
    [0, 0],
    [25, 0],
    [50, 0],
  ]);

  await expect(
    completedResult(page).getByText('미제공', {
      exact: true,
    }),
  ).toHaveCount(0);
});

for (const scenario of [
  {
    code: 'ANALYSIS_NO_VALID_ELEVATION',
    title: '고도 데이터가 없어요',
  },
  {
    code: 'ANALYSIS_INSUFFICIENT_VALID_SEGMENTS',
    title: '고도 자료가 부족해요',
  },
]) {
  test(`${scenario.code}는 자료 없음 안내로 표시한다`, async ({ page }) => {
    const requests = await installElevationMock(page, async (route) => {
      await route.fulfill({
        status: 422,
        json: {
          status: 422,
          code: scenario.code,
          message: '화면 분기에 사용하지 않는 서버 메시지',
        },
      });
    });

    await page.goto(SEARCH_URL);
    await openTerrain(page);

    await expect(
      terrainPanel(page).getByText(scenario.title, {
        exact: true,
      }),
    ).toBeVisible();

    await expect(completedResult(page)).toHaveCount(0);

    await expect(
      terrainPanel(page).getByRole('button', {
        name: '다시 시도',
      }),
    ).toHaveCount(0);

    expect(requests).toHaveLength(1);
  });
}

test('본문 크기 초과를 안내하고 다른 후보의 고도 분석은 정상 표시한다', async ({ page }) => {
  const requests = await installElevationMock(page, async (route, request) => {
    const first = JSON.stringify(request.geometry) === JSON.stringify(FIRST_GEOMETRY);

    if (first) {
      await route.fulfill({
        status: 413,
        json: {
          status: 413,
          code: 'PAYLOAD_TOO_LARGE',
          message: '요청 본문이 너무 큽니다.',
        },
      });
      return;
    }

    await route.fulfill({ json: SECOND_PROFILE });
  });

  await page.goto(SEARCH_URL);
  await openTerrain(page);

  const alert = terrainPanel(page).getByRole('alert');

  await expect(alert).toContainText('경로 데이터가 너무 커서 분석할 수 없어요');
  await expect(alert).toContainText('다른 경로 후보를 선택해주세요.');
  await expect(completedResult(page)).toHaveCount(0);
  await expect(page.locator('.elevation-profile__chart')).toHaveCount(0);
  await expect(terrainPanel(page).getByRole('button', { name: '다시 시도' })).toHaveCount(0);
  expect(requests).toHaveLength(1);

  await selectCandidate(page, 2);
  await waitForChart(page);

  await expect(terrainPanel(page).getByRole('alert')).toHaveCount(0);
  await expect(page.locator('[aria-label="보행 요약 지표"] dd').first()).toHaveText('75 m');
  await expect(metrics(page)).toHaveText(['15 m', '0 m', '215 m', '200 m']);
  expect(requests).toHaveLength(2);
  expect(requests[1].geometry).toEqual(SECOND_GEOMETRY);
});

test('서버 오류를 안내하고 수동 재시도로 복구한다', async ({ page }) => {
  const requests = await installElevationMock(page, async (route, _request, attempt) => {
    if (attempt === 1) {
      await route.fulfill({
        status: 500,
        json: {
          status: 500,
          code: 'INTERNAL_SERVER_ERROR',
          message: '서버 오류',
        },
      });
      return;
    }

    await route.fulfill({ json: FIRST_PROFILE });
  });

  await page.goto(SEARCH_URL);
  await openTerrain(page);

  await expect(terrainPanel(page).getByRole('alert')).toContainText(
    '고도 정보를 불러오지 못했어요',
  );

  await expect(completedResult(page)).toHaveCount(0);
  expect(requests).toHaveLength(1);

  await terrainPanel(page)
    .getByRole('button', {
      name: '다시 시도',
      exact: true,
    })
    .click();

  await waitForChart(page);
  expect(requests).toHaveLength(2);
});

test('응답 분석 조건이 요청과 다르면 정상 결과로 표시하지 않는다', async ({ page }) => {
  await installElevationMock(page, async (route) => {
    await route.fulfill({
      json: {
        ...FIRST_PROFILE,
        demId: '99',
      },
    });
  });

  await page.goto(SEARCH_URL);
  await openTerrain(page);

  await expect(terrainPanel(page).getByRole('alert')).toContainText(
    '고도 정보를 불러오지 못했어요',
  );

  await expect(completedResult(page)).toHaveCount(0);
});

test('탭 이탈 시 차트를 해제하고 재진입 시 캐시를 사용한다', async ({ page }) => {
  const errors: string[] = [];

  page.on('pageerror', (error) => {
    errors.push(error.message);
  });

  const requests = await installElevationMock(page, async (route) => {
    await route.fulfill({ json: FIRST_PROFILE });
  });

  await page.goto(SEARCH_URL);
  await openTerrain(page);
  await waitForChart(page);

  const previous = await page.evaluateHandle(async (path) => {
    const probe: typeof import('../fixtures/terrainChartProbe') = await import(path);

    return probe.captureChart();
  }, PROBE_PATH);

  try {
    await page
      .getByRole('tab', {
        name: '코스 비교',
        exact: true,
      })
      .click();

    await expect(page.locator('.elevation-profile__chart')).toHaveCount(0);

    await expect
      .poll(() =>
        previous.evaluate(({ chart, element }) => ({
          disposed: chart.isDisposed(),
          ready: element.dataset.chartReady ?? null,
          width: element.dataset.chartWidth ?? null,
        })),
      )
      .toEqual({
        disposed: true,
        ready: null,
        width: null,
      });

    await openTerrain(page);
    await waitForChart(page);

    expect(requests).toHaveLength(1);
    expect(errors).toEqual([]);
  } finally {
    await previous.dispose();
  }
});

for (const width of [390, 1280]) {
  test(`${width}px에서 총거리와 고도 통계·차트가 넘치지 않는다`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });

    await installElevationMock(page, async (route) => {
      await route.fulfill({ json: FIRST_PROFILE });
    });

    await page.goto(SEARCH_URL);
    await openTerrain(page);
    await waitForChart(page);

    await expect(page.locator('[aria-label="보행 요약 지표"] dd')).toHaveCount(4);
    await expect(metrics(page)).toHaveCount(4);

    await expect
      .poll(async () => {
        const chart = await readChart(page);

        return chart.width > 0 && Math.abs(chart.width - chart.containerWidth) <= 1;
      })
      .toBe(true);

    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
    ).toBe(true);

    for (const metric of await metrics(page).all()) {
      await expect(metric).toBeVisible();

      expect(
        await metric.evaluate((element) => element.scrollWidth <= element.clientWidth + 1),
      ).toBe(true);
    }
  });
}
