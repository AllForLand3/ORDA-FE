const stepFormatter = new Intl.NumberFormat('ko-KR');

export function formatEstimatedDuration(durationMinutes: number | null | undefined): string {
  if (
    typeof durationMinutes !== 'number' ||
    !Number.isFinite(durationMinutes) ||
    durationMinutes < 0
  ) {
    return '정보 없음';
  }

  const totalMinutes = Math.round(durationMinutes);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return hours ? `${hours}시간 ${minutes}분` : `${minutes}분`;
}

const stepLengthFormatter = new Intl.NumberFormat('ko-KR', {
  maximumFractionDigits: 2,
});

const calorieFormatter = new Intl.NumberFormat('ko-KR');

const weightFormatter = new Intl.NumberFormat('ko-KR', {
  maximumFractionDigits: 20,
});

const metFormatter = new Intl.NumberFormat('ko-KR', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 20,
});

/** 정상적인 예상 걸음 수만 표시한다. 실제 0과 결측을 구분한다. */
export function isValidEstimatedSteps(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

export function formatEstimatedSteps(value: number | null | undefined): string {
  if (!isValidEstimatedSteps(value)) {
    return '정보 없음';
  }

  if (value === 0) {
    return '0걸음';
  }

  return `약 ${stepFormatter.format(value)}걸음`;
}

/** 서버가 제공한 한 걸음 길이를 m에서 cm로 바꿔 안내한다. */
export function formatStepLengthBasis(stepLengthM: number | null | undefined): string | null {
  if (typeof stepLengthM !== 'number' || !Number.isFinite(stepLengthM) || stepLengthM <= 0) {
    return null;
  }

  const stepLengthCm = stepLengthM * 100;

  if (!Number.isFinite(stepLengthCm)) {
    return null;
  }

  return `한 걸음 ${stepLengthFormatter.format(stepLengthCm)}cm 기준`;
}

/** BE가 제공한 정수 kcal를 표시한다. 실제 0과 결측을 구분한다. */
export function isValidEstimatedCalories(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

export function formatEstimatedCalories(value: number | null | undefined): string {
  if (!isValidEstimatedCalories(value)) {
    return '정보 없음';
  }

  return `${calorieFormatter.format(value)} kcal`;
}

/** 유효한 칼로리 값이 있을 때 서버의 실제 계산 기준을 안내한다. */
export function formatCalorieBasis(
  estimatedCaloriesKcal: number | null | undefined,
  calorieWeightKg: number | null | undefined,
  calorieMet: number | null | undefined,
): string | null {
  if (!isValidEstimatedCalories(estimatedCaloriesKcal)) {
    return null;
  }

  const notice =
    '안정 시 소모량을 포함하며, 실제 소모량은 개인과 산행 조건에 따라 달라질 수 있어요.';

  if (
    typeof calorieWeightKg !== 'number' ||
    !Number.isFinite(calorieWeightKg) ||
    calorieWeightKg <= 0 ||
    typeof calorieMet !== 'number' ||
    !Number.isFinite(calorieMet) ||
    calorieMet <= 0
  ) {
    return `계산 기준 정보가 없는 예상값입니다. ${notice}`;
  }

  return (
    `체중 ${weightFormatter.format(calorieWeightKg)}kg · ` +
    `등산 ${metFormatter.format(calorieMet)} MET 기준의 예상값입니다. ${notice}`
  );
}
