import { expect, test } from '../fixtures/authenticatedTest';
import { courseListDetail, courseListItems } from '../fixtures/courseList';

test('두 코스를 선택하고 새로고침 후에도 거리와 경로를 비교한다', async ({ page }) => {
  for (const [i, item] of courseListItems.entries()) {
    await page.route('**/api/courses/' + item.courseId, (route) =>
      route.fulfill({
        json: {
          ...courseListDetail,
          courseId: item.courseId,
          courseName: item.courseName,
          lengthM: 1000 + i,
        },
      }),
    );
  }
  await page.route(/\/api\/courses\/\d+\/(spots|facilities|elevation-profile)\?/, (route) =>
    route.fulfill({ status: 404, json: { code: 'RESOURCE_NOT_FOUND' } }),
  );
  await page.goto('/my-courses');
  await page.getByRole('button', { name: '코스 비교', exact: true }).click();
  const compare = page.getByRole('button', { name: /선택한 코스 비교/ });
  await page.getByRole('checkbox').first().check();
  await expect(compare).toBeDisabled();
  await page.getByRole('checkbox').nth(1).check();
  await compare.click();
  for (const retry of [false, true]) {
    if (retry) await page.reload();
    await expect(page.getByRole('row', { name: /거리/ }).getByRole('cell')).toHaveText([
      '1,000 m',
      '1,001 m',
    ]);
    await expect(page.locator('.compare-map .ol-viewport')).toBeVisible();
  }
});
