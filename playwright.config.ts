import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  // 분석 테스트는 고정 환경을 사용하는 전용 설정에서 실행한다.
  testIgnore: [
    '**/terrain-analysis.spec.ts',
    '**/terrain-analysis-recovery.spec.ts',
    '**/course-detail-api.spec.ts',
    '**/route-elevation.spec.ts',
  ],
  fullyParallel: true,
  workers: 2,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  reporter: 'html',
  use: {
    baseURL: 'http://127.0.0.1:5184',
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: {
    command: 'pnpm exec vite --host 127.0.0.1 --port 5184 --strictPort',
    url: 'http://127.0.0.1:5184',
    reuseExistingServer: false,
    // 일반 UI 테스트에는 개인 분석 설정과 기존 개발 서버를 사용하지 않는다.
    // 분석 기능은 playwright.analysis.config.ts의 고정 조건으로 별도 검증한다.
    env: {
      VITE_API_BASE_URL: '/api',
      VITE_TERRAIN_DEM_ID: '',
      VITE_TERRAIN_SAMPLE_INTERVAL_M: '',
    },
  },
});
