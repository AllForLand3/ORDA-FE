import { expect as baseExpect, test as baseTest } from '@playwright/test';
import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures/authenticatedTest';
import { mockSnap } from '../fixtures/routeSnap';

function errorResponse(status: number, code: string) {
  return {
    status,
    code,
    message: '서버 메시지는 화면 분기에 쓰지 않는다',
    details: [],
    traceId: 't',
  };
}

async function mockChat(page: Page, handler: (index: number) => { status: number; json: object }) {
  const requests: unknown[] = [];
  await page.route('**/api/chat/messages', async (route) => {
    requests.push(route.request().postDataJSON());
    await route.fulfill(handler(requests.length - 1));
  });
  return requests;
}

async function openChat(page: Page) {
  await page.goto('/my-courses');
  await page.getByRole('button', { name: '이용 안내' }).click();
  const dialog = page.getByRole('dialog', { name: '이용 안내' });
  await expect(dialog).toBeVisible();
  return dialog;
}

test('질문을 보내면 지금까지의 대화를 함께 보내고 답변을 보여준다', async ({ page }) => {
  const requests = await mockChat(page, (index) => ({
    status: 200,
    json: { reply: index === 0 ? '산 선택 화면에서 시작해요.' : 'GeoJSON 파일만 받아요.' },
  }));
  const dialog = await openChat(page);
  const input = dialog.getByRole('textbox', { name: '질문' });

  await input.fill('경로는 어떻게 탐색해요?');
  await input.press('Enter');
  await expect(dialog.getByText('산 선택 화면에서 시작해요.')).toBeVisible();

  await input.fill('GPX도 돼요?');
  await dialog.getByRole('button', { name: '보내기' }).click();
  await expect(dialog.getByText('GeoJSON 파일만 받아요.')).toBeVisible();

  expect(requests).toEqual([
    { messages: [{ role: 'user', content: '경로는 어떻게 탐색해요?' }] },
    {
      messages: [
        { role: 'user', content: '경로는 어떻게 탐색해요?' },
        { role: 'assistant', content: '산 선택 화면에서 시작해요.' },
        { role: 'user', content: 'GPX도 돼요?' },
      ],
    },
  ]);

  await dialog.getByRole('button', { name: '새 대화' }).click();
  await expect(dialog.getByText('산 선택 화면에서 시작해요.')).toHaveCount(0);
});

test('요청이 많으면 안내하고 질문을 입력창에 되돌린다', async ({ page }) => {
  await mockChat(page, () => ({ status: 429, json: errorResponse(429, 'TOO_MANY_REQUESTS') }));
  const dialog = await openChat(page);
  const input = dialog.getByRole('textbox', { name: '질문' });

  await input.fill('내보내기 돼요?');
  await input.press('Enter');

  await expect(dialog.getByRole('alert')).toHaveText('질문이 많아요. 잠시 후 다시 시도해주세요.');
  await expect(input).toHaveValue('내보내기 돼요?');
  await expect(dialog.getByRole('list', { name: '대화' }).getByRole('listitem')).toHaveCount(1);
});

test('챗봇 설정이 없으면 사용할 수 없다고 안내한다', async ({ page }) => {
  await mockChat(page, () => ({ status: 503, json: errorResponse(503, 'CHAT_NOT_CONFIGURED') }));
  const dialog = await openChat(page);

  await dialog.getByRole('textbox', { name: '질문' }).fill('안녕');
  await dialog.getByRole('button', { name: '보내기' }).click();

  await expect(dialog.getByRole('alert')).toHaveText('지금은 이용 안내 챗봇을 사용할 수 없어요.');
});

for (const [width, height] of [
  [320, 640],
  [360, 800],
  [390, 844],
  [430, 932],
  [640, 480],
]) {
  test(`모바일 ${width}×${height}에서 지도, 다음 버튼과 챗봇을 사용할 수 있다`, async ({
    page,
  }) => {
    await mockSnap(page);
    await page.setViewportSize({ width, height });
    await page.goto(
      '/routes/setup?origin=seoul-national-university-research-center&destination=gwanaksan-yeonjudae&originNode=101&destinationNode=102',
    );
    const launcher = page.getByRole('button', { name: '이용 안내', exact: true });
    const next = page.getByRole('button', { name: /다음/ });
    const surface = page.getByRole('complementary', { name: '코스 탐색 설정' });
    await expect(next).toBeEnabled();
    const [launcherBox, surfaceBox] = await Promise.all([
      launcher.boundingBox(),
      surface.boundingBox(),
    ]);
    if (!launcherBox || !surfaceBox) throw new Error('챗봇 버튼과 하단 패널이 보여야 합니다.');
    expect(launcherBox.y + launcherBox.height).toBeLessThan(surfaceBox.y);

    await page.getByRole('button', { name: '일반지도 보기' }).click();
    await page.locator('.ol-zoom-in').click();
    await launcher.click();
    const dialog = page.getByRole('dialog', { name: '이용 안내' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: '이용 안내 닫기' }).click();
    await expect(launcher).toBeFocused();
    await next.click();
    await expect(page.getByRole('heading', { name: '나의 등산 수준' })).toBeVisible();
  });
}

baseTest('로그인하지 않으면 이용 안내 버튼을 보여주지 않는다', async ({ page }) => {
  await page.goto('/login');
  await baseExpect(page.getByRole('heading', { name: '로그인' })).toBeVisible();
  await baseExpect(page.getByRole('button', { name: '이용 안내' })).toHaveCount(0);
});

for (const path of ['/mountains', '/routes/results']) {
  test(`667×375의 ${path}에서 채팅을 보내고 열린 채 하단 메뉴를 이동할 수 있다`, async ({
    page,
  }) => {
    const question = '경로는 어떻게 탐색해요?';
    const reply = '산 선택 화면에서 시작해요.';
    const requests = await mockChat(page, () => ({ status: 200, json: { reply } }));
    await page.route('**/api/mountains?*', (route) =>
      route.fulfill({ json: { items: [], page: 0, size: 10, totalElements: 0, totalPages: 0 } }),
    );
    await page.setViewportSize({ width: 667, height: 375 });
    await page.goto(path);

    await page.getByRole('button', { name: '이용 안내', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: '이용 안내' });
    const navigation = page.getByRole('navigation', { name: /내비게이션/ });
    await expect(dialog).toBeVisible();
    await expect(navigation).toBeVisible();
    const panelBox = await dialog.boundingBox();
    const menuBox = await navigation.boundingBox();
    if (!panelBox || !menuBox) throw new Error('채팅 패널과 하단 내비게이션이 보여야 합니다.');
    expect(panelBox.y + panelBox.height).toBeLessThanOrEqual(menuBox.y);

    const input = dialog.getByRole('textbox', { name: '질문' });
    const send = dialog.getByRole('button', { name: '보내기' });
    await input.fill(question);
    await dialog.getByRole('heading', { name: '이용 안내' }).hover();
    await page.mouse.wheel(0, 250);
    await expect(send).toBeInViewport({ ratio: 1 });
    await send.click();

    const answer = dialog.getByRole('listitem').filter({ hasText: reply });
    await expect(answer).toBeVisible();
    expect(requests).toEqual([{ messages: [{ role: 'user', content: question }] }]);
    await page.mouse.wheel(0, -250);
    await expect(answer).toBeInViewport({ ratio: 1 });
    await expect(dialog).toBeVisible();
    await navigation.getByRole('link', { name: '내 코스' }).click();
    await expect(page).toHaveURL(/\/my-courses$/);
  });
}

test('결과 화면의 패널 접기·펼치기와 화면 크기 변경 후에도 챗봇을 열 수 있다', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/routes/results');
  const launcher = page.getByRole('button', { name: '이용 안내', exact: true });
  const originalTop = await launcher.evaluate((element) => getComputedStyle(element).top);
  await page.getByRole('button', { name: '패널 접기' }).click();
  await expect(page.getByRole('button', { name: '패널 펼치기' })).toBeVisible();
  await launcher.click();
  await page.getByRole('button', { name: '이용 안내 닫기' }).click();
  await page.getByRole('button', { name: '패널 펼치기' }).click();
  await expect(page.getByRole('heading', { name: '경로 분석 결과' })).toBeVisible();
  await expect(launcher).toHaveCSS('top', originalTop);

  for (const width of [768, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(launcher).toHaveCSS('right', '20px');
    await expect(launcher).toHaveCSS('bottom', '20px');
    await launcher.click();
    await page.getByRole('button', { name: '이용 안내 닫기' }).click();
  }
});
