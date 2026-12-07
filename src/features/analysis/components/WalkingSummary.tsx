import {
  formatEstimatedSteps,
  formatStepLengthBasis,
  isValidEstimatedSteps,
} from '@/shared/walkingMetrics';

interface WalkingSummaryProps {
  lengthM?: number | null;
  estimatedSteps?: number | null;
  stepLengthM?: number | null;
}

/** 고도 분석 상태와 독립적으로 기존 경로·코스 응답의 보행 정보를 표시한다. */
export function WalkingSummary({ lengthM, estimatedSteps, stepLengthM }: WalkingSummaryProps) {
  const distance =
    typeof lengthM === 'number' && Number.isFinite(lengthM) && lengthM >= 0
      ? `${lengthM.toLocaleString('ko-KR', { maximumFractionDigits: 1 })} m`
      : '정보 없음';
  const basis = isValidEstimatedSteps(estimatedSteps) ? formatStepLengthBasis(stepLengthM) : null;

  return (
    <section aria-label="보행 요약" className="terrain-analysis__walking-summary">
      <dl aria-label="보행 요약 지표" className="terrain-analysis__metrics">
        <div>
          <dt>총거리</dt>
          <dd>{distance}</dd>
        </div>
        <div>
          <dt>예상 시간</dt>
          <dd>정보 없음</dd>
        </div>
        <div>
          <dt>예상 걸음 수</dt>
          <dd>{formatEstimatedSteps(estimatedSteps)}</dd>
        </div>
        <div>
          <dt>예상 소모 칼로리</dt>
          <dd>정보 없음</dd>
        </div>
      </dl>
      {basis ? (
        <details className="terrain-analysis__walking-basis">
          <summary>계산 기준 보기</summary>
          <p>{basis}의 예상값이며, 개인의 보폭과 보행 환경에 따라 달라질 수 있어요.</p>
        </details>
      ) : null}
    </section>
  );
}
