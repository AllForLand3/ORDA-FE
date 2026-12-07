const stepFormatter = new Intl.NumberFormat('ko-KR');

const stepLengthFormatter = new Intl.NumberFormat('ko-KR', {
  maximumFractionDigits: 2,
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
