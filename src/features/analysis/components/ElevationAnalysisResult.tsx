import { lazy, Suspense } from 'react';

import type { TerrainAnalysisSample, TerrainAnalysisSummary } from '../types/terrainAnalysis';

const metricFormatter = new Intl.NumberFormat('ko-KR', {
  maximumFractionDigits: 1,
});

/** 실제 0과 미제공을 구분하고 화면 표시 단계에서만 반올림한다. */
function formatMetric(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return '미제공';
  }

  return `${metricFormatter.format(value)} m`;
}

const ElevationProfileChart = lazy(() =>
  import('./ElevationProfileChart').then((module) => ({
    default: module.ElevationProfileChart,
  })),
);

interface ElevationAnalysisResultProps {
  summary: TerrainAnalysisSummary | null;
  samples: readonly TerrainAnalysisSample[];
  demName: string;
  resolutionM: number;
  sampleIntervalM: number;
  // 총거리를 제공하는 화면에서만 전달한다. null은 미제공으로 표시한다.
  lengthM?: number | null;
}

/** 저장 코스와 경로 후보가 공통으로 사용하는 고도 분석 결과 표시다. */
export function ElevationAnalysisResult({
  summary,
  samples,
  demName,
  resolutionM,
  sampleIntervalM,
  lengthM,
}: ElevationAnalysisResultProps) {
  const metrics = [
    ...(lengthM !== undefined ? [{ label: '총거리', value: lengthM }] : []),
    { label: '누적 상승', value: summary?.ascentM },
    { label: '누적 하강', value: summary?.descentM },
    { label: '최고 고도', value: summary?.maxElevationM },
    { label: '최저 고도', value: summary?.minElevationM },
  ];

  return (
    <section aria-label="고도 분석 결과" className="terrain-analysis__result">
      <p role="status">고도 분석이 완료됐어요</p>

      <dl aria-label="고도 분석 통계" className="terrain-analysis__metrics">
        {metrics.map((metric) => (
          <div key={metric.label}>
            <dt>{metric.label}</dt>
            <dd>{formatMetric(metric.value)}</dd>
          </div>
        ))}
      </dl>

      <Suspense
        fallback={
          <p role="status" className="insights-note">
            고도 그래프를 준비하고 있어요.
          </p>
        }
      >
        <ElevationProfileChart samples={samples} />
      </Suspense>

      <p className="insights-note">
        {typeof summary?.sampleCount === 'number' && typeof summary?.missingCount === 'number'
          ? `전체 ${summary.sampleCount.toLocaleString('ko-KR')}개 중 고도 미제공 ${summary.missingCount.toLocaleString('ko-KR')}개`
          : '샘플 수와 결측 개수 정보가 미제공 상태입니다.'}
      </p>

      <dl className="terrain-analysis__criteria" aria-label="분석 기준">
        <div>
          <dt>DEM</dt>
          <dd>{demName}</dd>
        </div>
        <div>
          <dt>자료 명목 해상도</dt>
          <dd>{resolutionM} m</dd>
        </div>
        <div>
          <dt>샘플 간격</dt>
          <dd>{sampleIntervalM} m</dd>
        </div>
      </dl>

      <p className="insights-disclaimer">
        샘플 간격은 코스에서 고도를 추출하는 간격입니다. 자료의 명목 해상도보다 좁게 설정해도 원천
        고도 자료의 해상도가 높아지는 것은 아닙니다.
      </p>
    </section>
  );
}
