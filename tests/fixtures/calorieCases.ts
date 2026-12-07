interface CalorieScenario {
  name: string;
  fields: {
    estimatedCaloriesKcal?: number | null;
    calorieWeightKg?: number | null;
    calorieMet?: number | null;
  };
  expectedCalories: string;
  expectedBasis: string | null;
}

export const CALORIE_NOTICE =
  '안정 시 소모량을 포함하며, 실제 소모량은 개인과 산행 조건에 따라 달라질 수 있어요.';

// 표시 함수로 기대값을 만들지 않고 서버 응답과 화면 문구를 독립적으로 정의한다.
export const calorieCases: readonly CalorieScenario[] = [
  {
    name: '정상값',
    fields: { estimatedCaloriesKcal: 441, calorieWeightKg: 70, calorieMet: 6 },
    expectedCalories: '441 kcal',
    expectedBasis: '체중 70kg · 등산 6.0 MET 기준의 예상값입니다.',
  },
  {
    name: '천 단위 구분',
    fields: { estimatedCaloriesKcal: 1176, calorieWeightKg: 70, calorieMet: 6 },
    expectedCalories: '1,176 kcal',
    expectedBasis: '체중 70kg · 등산 6.0 MET 기준의 예상값입니다.',
  },
  {
    name: '실제 0',
    fields: { estimatedCaloriesKcal: 0, calorieWeightKg: 70, calorieMet: 6 },
    expectedCalories: '0 kcal',
    expectedBasis: '체중 70kg · 등산 6.0 MET 기준의 예상값입니다.',
  },
  {
    name: 'null',
    fields: { estimatedCaloriesKcal: null, calorieWeightKg: null, calorieMet: null },
    expectedCalories: '정보 없음',
    expectedBasis: null,
  },
  {
    name: '필드 누락',
    fields: {},
    expectedCalories: '정보 없음',
    expectedBasis: null,
  },
  {
    name: '기준 체중과 활동 강도 변경',
    // FE가 고정 기준이나 예상 시간으로 다시 계산하면 이 기대값과 달라진다.
    fields: { estimatedCaloriesKcal: 987, calorieWeightKg: 82.5, calorieMet: 7.5 },
    expectedCalories: '987 kcal',
    expectedBasis: '체중 82.5kg · 등산 7.5 MET 기준의 예상값입니다.',
  },
  {
    name: '칼로리는 있지만 계산 기준 누락',
    fields: { estimatedCaloriesKcal: 441 },
    expectedCalories: '441 kcal',
    expectedBasis: '계산 기준 정보가 없는 예상값입니다.',
  },
  {
    name: '계산 기준만 있고 칼로리 결측',
    fields: { estimatedCaloriesKcal: null, calorieWeightKg: 70, calorieMet: 6 },
    expectedCalories: '정보 없음',
    expectedBasis: null,
  },
];
