import { Link } from 'react-router-dom';

import { Button } from '@/components/ui';
import type { GeoJsonLineString } from '@/shared/types/geojson';

import { getRouteElevationProblem } from '../api/routeElevationErrors';
import { useRouteElevation } from '../hooks/useRouteElevation';
import { ElevationAnalysisResult } from './ElevationAnalysisResult';
import { WalkingSummary } from './WalkingSummary';

import '../route-elevation.css';

interface RouteTerrainAnalysisPanelProps {
  candidateName: string;
  mountainId: string;
  geometry: GeoJsonLineString;
  userId: string | undefined;
  lengthM?: number | null;
  durationMinutes?: number | null;
  estimatedSteps?: number | null;
  stepLengthM?: number | null;
  estimatedCaloriesKcal?: number | null;
  calorieWeightKg?: number | null;
  calorieMet?: number | null;
}

/** 선택 후보의 조회 상태와 고도 분석 결과를 표시한다. */
export function RouteTerrainAnalysisPanel({
  candidateName,
  mountainId,
  geometry,
  userId,
  lengthM,
  durationMinutes,
  estimatedSteps,
  stepLengthM,
  estimatedCaloriesKcal,
  calorieWeightKg,
  calorieMet,
}: RouteTerrainAnalysisPanelProps) {
  const { query, configured, authenticated } = useRouteElevation({
    mountainId,
    geometry,
    userId,
  });

  const problem = query.isError ? getRouteElevationProblem(query.error) : null;

  const result = query.isSuccess ? query.data : null;

  const noElevation =
    result !== null &&
    (result.samples.length === 0 || result.samples.every((sample) => sample.elevationM === null));

  const busy = authenticated && configured && query.isFetching;

  return (
    <section
      aria-label="후보 경로 고도 분석"
      aria-busy={busy}
      className="terrain-analysis insights-panel route-elevation-panel"
    >
      <header className="insights-panel__heading">
        <div>
          <h2>{candidateName}</h2>
          <p>고도 분석</p>
        </div>
      </header>

      <WalkingSummary
        lengthM={result?.lengthM ?? lengthM}
        durationMinutes={durationMinutes}
        estimatedSteps={estimatedSteps}
        stepLengthM={stepLengthM}
        estimatedCaloriesKcal={estimatedCaloriesKcal}
        calorieWeightKg={calorieWeightKg}
        calorieMet={calorieMet}
      />

      {!authenticated ? (
        <div className="insights-empty">
          <div role="alert">
            <strong>로그인이 필요해요</strong>
            <p>다시 로그인한 뒤 이용해주세요.</p>
          </div>
          <Link to="/login">로그인하기</Link>
        </div>
      ) : !configured ? (
        <div className="insights-empty" role="alert">
          <strong>분석 설정을 확인해주세요</strong>
          <p>DEM ID와 샘플 간격을 설정한 뒤 다시 이용해주세요.</p>
        </div>
      ) : problem ? (
        <div className="insights-empty">
          <div role={problem.kind === 'empty' ? 'status' : 'alert'}>
            <strong>{problem.title}</strong>
            <p>{problem.description}</p>
          </div>

          {problem.kind === 'auth' ? (
            <Link to="/login">로그인하기</Link>
          ) : problem.retryable ? (
            <Button
              disabled={query.isFetching}
              onClick={() => {
                void query.refetch();
              }}
              variant="secondary"
            >
              {query.isFetching ? '조회 중…' : '다시 시도'}
            </Button>
          ) : null}
        </div>
      ) : result ? (
        noElevation ? (
          <div className="insights-empty" role="status">
            <strong>고도 데이터가 없어요</strong>
            <p>이 경로에서 표시할 고도 샘플을 확인할 수 없습니다.</p>
          </div>
        ) : (
          <ElevationAnalysisResult
            summary={result.analysis}
            samples={result.samples}
            demName={result.demName}
            resolutionM={result.resolutionM}
            sampleIntervalM={result.sampleIntervalM}
          />
        )
      ) : (
        <div className="insights-empty" role="status">
          <strong>
            {query.fetchStatus === 'paused'
              ? '네트워크 연결을 기다리고 있어요'
              : '고도 정보를 불러오고 있어요'}
          </strong>
          <p>
            {query.fetchStatus === 'paused'
              ? '연결이 복구되면 다시 조회합니다.'
              : '선택한 경로의 고도와 통계를 분석하고 있습니다.'}
          </p>
        </div>
      )}
    </section>
  );
}
