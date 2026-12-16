import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures/authenticatedTest';

const SEARCH_URL = '/routes/results?mountainId=1&startNodeId=10&endNodeId=20';

const line = {
  type: 'LineString',
  coordinates: [
    [126.9518, 37.4602],
    [126.9644, 37.4447],
  ],
};
const SEARCH_RESPONSE = {
  mountainId: '1',
  startNodeId: '10',
  endNodeId: '20',
  candidates: [
    {
      rank: 1,
      priorityCondition: 'DIST_FIRST',
      lengthM: 1234.5,
      estTimeMin: 52,
      ascentM: 152.4,
      descentM: 38.6,
      edgeIds: ['3', '7'],
      geometry: line,
    },
    {
      rank: 2,
      priorityCondition: 'DIST_FIRST',
      lengthM: 860,
      estTimeMin: null,
      ascentM: null,
      descentM: null,
      edgeIds: ['4'],
      geometry: line,
    },
  ],
};

// 후보 1: 계단 2곳, 시설 = 화장실 1 + 주차장 1 + 쉼터 1 = 3곳
const FIRST_NEARBY = {
  mountainId: '1',
  radiusM: 200,
  spots: {
    dataAvailable: true,
    counts: { STAIR: 2, REST: 1, TOILET: 1 },
    items: [
      {
        spotId: '10',
        sourceClass: '벤치',
        detail: '원본 쉼터 메모',
        distanceM: 20,
        tags: [{ tag: 'REST' }, { tag: 'STAIR' }],
        geometry: { type: 'Point', coordinates: [126.98802, 37.43829] },
      },
      {
        spotId: '11',
        sourceClass: '기타',
        detail: '목계단',
        distanceM: 5,
        tags: [{ tag: 'STAIR' }],
      },
    ],
  },
  facilities: {
    dataAvailable: true,
    counts: { TOILET: 1, PARKING: 1 },
    items: [
      {
        facilityId: '61',
        type: 'TOILET',
        name: '관악산입구',
        address: '과천시',
        distanceM: 10.9,
        geometry: { type: 'Point', coordinates: [126.988706, 37.433694] },
      },
      // 위치가 없는 시설은 지도에 그리지 않고 목록에만 둔다.
      { facilityId: '62', type: 'PARKING', name: '공영주차장', address: null, distanceM: 40 },
    ],
  },
};
const SECOND_NEARBY = {
  mountainId: '1',
  radiusM: 200,
  spots: { dataAvailable: true, counts: {}, items: [] },
  facilities: { dataAvailable: true, counts: { TOILET: 0, PARKING: 0 }, items: [] },
};

async function mockNearby(page: Page, respond: (edgeIds: string[]) => object | number) {
  const requests: unknown[] = [];
  await page.route('**/api/routes/nearby', async (route) => {
    const body = route.request().postDataJSON() as { edgeIds: string[] };
    requests.push(body);
    const result = respond(body.edgeIds);
    if (typeof result === 'number') {
      await route.fulfill({
        status: result,
        json: {
          status: result,
          code: 'INVALID_REQUEST',
          message: '요청 형식이나 입력값을 확인해주세요.',
        },
      });
      return;
    }
    await route.fulfill({ json: result });
  });
  return requests;
}

function card(page: Page, rank: number) {
  return page.getByRole('article', { name: `경로 후보 ${rank}: 거리 우선 경로` });
}

async function openFacilities(page: Page) {
  await page.getByRole('tab', { name: '주변 시설', exact: true }).click();
  return page.getByRole('region', { name: '주변 시설 정보', exact: true });
}

test.beforeEach(async ({ page }) => {
  await page.route('https://*.tile.openstreetmap.org/**', (route) => route.abort());
  await page.route('**/api/routes/search', (route) => route.fulfill({ json: SEARCH_RESPONSE }));
  await page.route('**/api/mountains/1/key-places', (route) =>
    route.fulfill({
      json: {
        mountainId: '1',
        items: [
          {
            placeId: '101',
            nodeId: '10',
            placeName: '관악산 서울대입구',
            placeType: 'ENTRANCE',
            verifyStatus: 'VERIFIED_CURRENT_DB',
            geometry: { type: 'Point', coordinates: [126.9523, 37.45] },
          },
          {
            placeId: '102',
            nodeId: '20',
            placeName: '관악산 연주대',
            placeType: 'SUMMIT',
            verifyStatus: 'VERIFIED_CURRENT_DB',
            geometry: { type: 'Point', coordinates: [126.9644, 37.4447] },
          },
        ],
      },
    }),
  );
});

test('두 번째 코스를 고르는 동안 첫 번째 코스 선형을 표시하고 취소하면 제거한다', async ({
  page,
}) => {
  await mockNearby(page, () => SECOND_NEARBY);
  await page.route('**/api/mountains/1', (route) =>
    route.fulfill({
      json: {
        mountainId: '1',
        mountainName: '관악산',
        serviceAvailable: true,
        geometry: { type: 'Point', coordinates: [126.95, 37.45] },
      },
    }),
  );
  await page.route('**/api/mountains/1/service-area', (route) =>
    route.fulfill({ json: { type: 'FeatureCollection', features: [] } }),
  );
  const first = new URLSearchParams({
    mountainId: '1',
    startNodeId: '10',
    endNodeId: '20',
    candidate: 'rank-2',
  });
  await page.goto(
    '/routes/setup?' +
      new URLSearchParams({
        mountainId: '1',
        step: 'locations',
        first: first.toString(),
      }),
  );

  // 타일을 막은 지도 캔버스에서 비교 기준의 보라색 선이 실제 렌더링됐는지 검사한다.
  const hasBaselineStroke = () =>
    page.locator('.orda-map-layout__map-surface').evaluate((map) =>
      [...map.querySelectorAll('canvas')].some((canvas) => {
        const context = canvas.getContext('2d');
        if (!context || !canvas.width || !canvas.height) return false;
        const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
        let count = 0;
        for (let i = 0; i < pixels.length; i += 4) {
          if (
            pixels[i] === 121 &&
            pixels[i + 1] === 85 &&
            pixels[i + 2] === 181 &&
            pixels[i + 3] > 200
          )
            count++;
          if (count > 20) return true;
        }
        return false;
      }),
    );
  await expect.poll(hasBaselineStroke).toBe(true);
  await expect(page.locator('.orda-map-layout__map-surface')).toHaveAttribute(
    'data-map-center',
    /126\.958100,37\.45245/,
  );
  await page.reload();
  await expect.poll(hasBaselineStroke).toBe(true);
  await page.getByRole('link', { name: '비교 취소' }).click();
  await expect(page.getByRole('heading', { name: '경로 탐색 결과' })).toBeVisible();
  await expect.poll(hasBaselineStroke).toBe(false);
});

test('후보마다 간선 목록으로 한 번 조회해 카드 수치와 주변 시설 탭에 함께 쓴다', async ({
  page,
}) => {
  const requests = await mockNearby(page, (edgeIds) =>
    edgeIds.join(',') === '3,7' ? FIRST_NEARBY : SECOND_NEARBY,
  );
  await page.goto(SEARCH_URL);

  await expect(card(page, 1).getByLabel('계단과 시설 수')).toHaveText('계단 2곳시설 3곳');
  await expect(card(page, 2).getByLabel('계단과 시설 수')).toHaveText('계단 0곳시설 0곳');
  expect(requests).toHaveLength(2);
  expect(requests).toEqual(
    expect.arrayContaining([
      { mountainId: '1', edgeIds: ['3', '7'], radiusM: 200 },
      { mountainId: '1', edgeIds: ['4'], radiusM: 200 },
    ]),
  );

  const region = await openFacilities(page);
  // 목록은 시설과 상세지점(쉼터·계단 등)을 모두 보여 주므로 카드의 시설 수(3곳)와 다르다.
  await expect(region.getByRole('heading', { level: 2 })).toHaveText(
    '거리 우선 경로 주변 정보 4곳',
  );
  await expect(region.getByText('경로 반경 200m', { exact: true })).toBeVisible();
  await expect(region.getByText('경로에서 가까운 순', { exact: true })).toBeVisible();
  // 화장실은 시설 자료 기준이며 상세지점 TOILET 태그로 항목을 만들지 않는다.
  // 원본 분류가 '기타'인 계단 지점은 종류 이름(계단)으로 표시한다.
  await expect(region.getByRole('heading', { level: 3 })).toHaveText([
    '계단',
    '관악산입구',
    '벤치',
    '공영주차장',
  ]);

  await page.getByRole('tab', { name: '코스 비교', exact: true }).click();
  await page.getByRole('button', { name: '경로 후보 2: 거리 우선 경로 선택' }).click();
  await openFacilities(page);
  await expect(region.getByText('표시할 시설이 없어요')).toBeVisible();
  // 탭·후보를 오가도 같은 후보를 다시 조회하지 않는다.
  expect(requests).toHaveLength(2);
});

test('자료가 없으면 0이 아니라 정보 없음과 자료 없음 안내를 표시한다', async ({ page }) => {
  const empty = { dataAvailable: false, counts: {}, items: [] };
  await mockNearby(page, () => ({
    mountainId: '1',
    radiusM: 200,
    spots: empty,
    facilities: empty,
  }));
  await page.goto(SEARCH_URL);

  await expect(card(page, 1).getByLabel('계단과 시설 수')).toHaveText(
    '계단 정보 없음시설 정보 없음',
  );
  const region = await openFacilities(page);
  await expect(region.getByText('시설 자료가 아직 없어요')).toBeVisible();
});

test('조회 오류는 카드에 수치를 채우지 않고 탭에서 수동 재시도로 복구한다', async ({ page }) => {
  let fail = true;
  const requests = await mockNearby(page, () => (fail ? 400 : FIRST_NEARBY));
  await page.goto(SEARCH_URL);

  await expect(card(page, 1).getByLabel('계단과 시설 수')).toHaveText(
    '계단 정보 없음시설 정보 없음',
  );
  const region = await openFacilities(page);
  await expect(region.getByRole('alert')).toContainText('주변 시설을 불러오지 못했어요');
  // 4xx는 자동 재시도하지 않는다.
  expect(requests).toHaveLength(2);

  fail = false;
  await region.getByRole('button', { name: '다시 시도' }).click();
  await expect(region.getByRole('heading', { level: 2 })).toHaveText(
    '거리 우선 경로 주변 정보 4곳',
  );
});

test('응답 조건이 요청과 다르면 정상 수치로 표시하지 않는다', async ({ page }) => {
  await mockNearby(page, () => ({ ...FIRST_NEARBY, radiusM: 500 }));
  await page.goto(SEARCH_URL);

  await expect(card(page, 1).getByLabel('계단과 시설 수')).toHaveText(
    '계단 정보 없음시설 정보 없음',
  );
  const region = await openFacilities(page);
  await expect(region.getByRole('alert')).toBeVisible();
});

test('시설 이름을 누르면 지도가 그 위치로 이동하고 목록 항목을 강조한다', async ({ page }) => {
  await mockNearby(page, (edgeIds) => (edgeIds.join(',') === '3,7' ? FIRST_NEARBY : SECOND_NEARBY));
  await page.goto(SEARCH_URL);
  const region = await openFacilities(page);

  // 위치가 없는 시설은 지도에서 찾을 수 없으므로 위치 보기 버튼을 두지 않는다.
  await expect(region.getByRole('button', { name: '공영주차장' })).toHaveCount(0);

  const locate = region.getByRole('button', { name: '관악산입구' });
  await expect(locate).toHaveAttribute('aria-pressed', 'false');
  await locate.click();
  await expect(locate).toHaveAttribute('aria-pressed', 'true');
  await expect(region.locator('.nearby-facility-card.is-selected')).toContainText('관악산입구');
  await expect(page.locator('.orda-map-layout__map-surface')).toHaveAttribute(
    'data-map-center',
    '126.988706,37.433694',
  );
});

test('선택한 두 탐색 결과를 비교하고 새로고침 후에도 후보를 유지한다', async ({ page }) => {
  await mockNearby(page, (edges) => (edges.length === 2 ? FIRST_NEARBY : SECOND_NEARBY));
  await page.route('**/api/mountains/1', (route) =>
    route.fulfill({
      json: {
        mountainId: '1',
        mountainName: '관악산',
        serviceAvailable: true,
        geometry: { type: 'Point', coordinates: [126.95, 37.45] },
      },
    }),
  );
  await page.route('**/api/mountains/1/service-area', (r) =>
    r.fulfill({ json: { type: 'FeatureCollection', features: [] } }),
  );
  await page.goto(
    SEARCH_URL +
      '&origin=gwanaksan-entrance&destination=gwanaksan-yeonjudae&originNode=10&destinationNode=20&priorities=distance&facilities=shelter',
  );
  await page.getByRole('button', { name: /경로 후보 2:.*선택/ }).click();
  await page.getByRole('link', { name: '코스 비교하기' }).click();
  await expect(page.getByRole('link', { name: '비교 취소' })).toHaveAttribute(
    'href',
    /candidate=rank-2/,
  );
  await expect(page.getByRole('heading', { name: '출발지와 도착지' })).toBeVisible();
  const baseline = page.getByRole('complementary', { name: '첫 번째 코스', exact: true });
  await expect(baseline.getByText('거리 우선 경로', { exact: true })).toBeVisible();
  await expect(baseline.getByRole('definition').first()).toHaveText('860m');
  await expect(baseline.getByRole('button', { name: '첫 번째 코스 결과 보기' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  const next = page.getByRole('button', { name: /다음/ });
  await page.screenshot({ path: test.info().outputPath('comparison-setup.png') });
  await page.getByRole('button', { name: '출발지 지도에서 선택' }).click();
  await expect(page.getByText('지도를 눌러 출발지를 선택해주세요.')).toBeVisible();
  await page.getByRole('button', { name: '지도 선택 닫기' }).click();
  await expect(next).toBeDisabled();
  for (const [role, place] of [
    ['출발지', '관악산 서울대입구'],
    ['도착지', '관악산 연주대'],
  ]) {
    await page.getByRole('button', { name: role + '를 검색해주세요' }).click();
    await page.getByRole('searchbox', { name: role + ' 검색' }).fill(place);
    await page.getByRole('button', { name: new RegExp(place) }).click();
    await page.getByRole('button', { name: role + '로 설정' }).click();
  }
  await next.click();
  await page.getByRole('button', { name: /다음/ }).click();
  await page.getByRole('button', { name: '맞춤 경로 탐색하기' }).click();
  await page.getByRole('button', { name: /경로 후보 1:.*선택/ }).click();
  await page.getByRole('link', { name: '이 코스와 비교' }).click();
  await expect(page.getByRole('row', { name: /거리 860/ })).toContainText('1,234.5 m');
  await expect(page.getByRole('row', { name: /적용된 탐색 기준/ }).getByRole('cell')).toHaveText([
    '거리 우선',
    '거리 우선',
  ]);
  await page.getByRole('tab', { name: '입력 조건' }).click();
  await expect(page.getByRole('rowheader', { name: '탐색에 요청한 기준' })).toBeVisible();
  await expect(page.getByRole('rowheader', { name: '등산 수준 (참고용)' })).toBeVisible();
  await expect(page.getByRole('rowheader', { name: '선택한 비교 정보 (참고용)' })).toBeVisible();
  await page.reload();
  await page.getByRole('tab', { name: '주변 지점' }).click();
  await expect(page.getByRole('row', { name: /계단 지점/ }).getByRole('cell')).toHaveText([
    '0곳',
    '2곳',
  ]);
  await page.getByRole('link', { name: '두 번째 결과로' }).click();
  await page.getByRole('button', { name: /경로 후보 2:.*선택/ }).click();
  await page.getByRole('link', { name: '이 코스와 비교' }).click();
  await expect(page.getByText('같은 경로를 선택했어요.')).toBeVisible();
});
