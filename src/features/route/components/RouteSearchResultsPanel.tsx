import { ComparisonBaseline } from './ComparisonBaseline';
import { Link, useSearchParams } from 'react-router-dom';
import { routeSelection, readSelection } from '../routeComparison';
import type { ReactNode } from 'react';

import { Button, Tabs } from '@/components/ui';

import { getRouteSearchErrorMessage } from '../api/route-search-errors';
import type { useRouteSearchResultsState } from '../hooks/useRouteSearchResultsState';
import type { RouteCandidateNearbyCounts } from '../types/route-candidate-view';
import { RouteCandidateCard } from './RouteCandidateCard';

interface RouteSearchResultsPanelProps {
  state: ReturnType<typeof useRouteSearchResultsState>;
  terrainContent?: ReactNode;
  facilitiesContent?: ReactNode;
  nearbyCountsById?: ReadonlyMap<string, RouteCandidateNearbyCounts>;
  saveAction?: ReactNode;
}

function NotConnectedNotice({ title }: { title: string }) {
  return (
    <div className="route-results-state" role="status">
      <strong>{title} 미연결</strong>
      <p>경로 탐색 결과에 대한 {title} 정보는 아직 제공되지 않습니다.</p>
    </div>
  );
}

function RouteSearchStatus({ state }: Pick<RouteSearchResultsPanelProps, 'state'>) {
  if (state.status === 'loading') {
    return (
      <div className="route-results-state" role="status">
        <strong>경로 후보를 탐색하고 있어요</strong>
        <p>출발·도착 지점 사이의 등산로를 찾는 중입니다.</p>
      </div>
    );
  }

  if (state.status === 'empty') {
    return (
      <div className="route-results-state" role="status">
        <strong>탐색된 경로 후보가 없어요</strong>
        <p>조건을 바꿔 다시 탐색해주세요.</p>
      </div>
    );
  }

  const message = getRouteSearchErrorMessage(state.error);

  return (
    <div className="route-results-state" role="alert">
      <strong>{message.title}</strong>
      <p>{message.description}</p>

      {message.retryable ? (
        <Button onClick={state.retry} size="sm" variant="secondary">
          다시 시도
        </Button>
      ) : null}
    </div>
  );
}

/** 분석·시설 내용은 페이지에서 조합해 전달한다. */
export function RouteSearchResultsPanel({
  state,
  terrainContent,
  facilitiesContent,
  nearbyCountsById,
  saveAction,
}: RouteSearchResultsPanelProps) {
  const [params] = useSearchParams();
  const baseline = readSelection(params.get('first'));
  const selected = state.selectedCandidate;
  const choice = selected ? routeSelection(params, selected.rank) : null;
  const next = new URLSearchParams({ mountainId: state.request.mountainId, step: 'locations' });
  for (const key of ['level', 'priorities', 'facilities', 'mapMode']) {
    const value = params.get(key);
    if (value) next.set(key, value);
  }
  if (choice) next.set('first', choice);
  const compareHref =
    baseline && choice
      ? '/routes/compare?' + new URLSearchParams({ first: baseline.query, second: choice })
      : '/routes/setup?' + next;
  const comparison = (
    <div aria-busy={state.status === 'loading'} className="route-results-comparison">
      {state.status === 'ready' ? (
        <div className="route-results-cards">
          {state.candidateViews.map((candidate, index) => (
            <RouteCandidateCard
              candidate={candidate}
              index={index}
              key={candidate.id}
              nearbyCounts={nearbyCountsById?.get(candidate.id)}
              onSelect={() => state.selectCandidate(candidate.id)}
              selected={candidate.id === state.selectedCandidate?.id}
            />
          ))}
          {selected && (
            <div
              className={`route-results-actions${saveAction ? ' route-results-actions--with-save' : ''}`}
            >
              {saveAction}
              <Link className="orda-button orda-button--primary" to={compareHref}>
                {baseline ? '이 코스와 비교' : '코스 비교하기'}
              </Link>
            </div>
          )}
        </div>
      ) : (
        <RouteSearchStatus state={state} />
      )}
    </div>
  );

  return (
    <div className="route-results-panel">
      <header className="route-results-panel__intro">
        <div className="route-results-panel__heading">
          <h1>경로 탐색 결과</h1>
          <Link className="orda-button orda-button--secondary orda-button--sm" to={state.setupHref}>
            조건 변경
          </Link>
        </div>
        <p>
          {state.status === 'ready'
            ? `${state.candidateViews.length}개 경로 후보 · 거리, 예상 시간, 누적 상승은 서버 탐색 결과입니다.`
            : '출발·도착 노드 ID로 요청한 경로 탐색 결과입니다.'}
        </p>
        {state.mergedConditionLabels.length ? (
          <p role="note">
            {`${state.mergedConditionLabels.join(', ')} 경로가 다른 후보와 같아 하나로 보여드려요.`}
          </p>
        ) : null}
      </header>
      {baseline && <ComparisonBaseline choice={baseline} />}
      <Tabs
        ariaLabel="경로 탐색 결과 정보"
        items={[
          {
            value: 'compare',
            label: '코스 비교',
            content: comparison,
          },
          {
            value: 'terrain',
            label: '지형 분석',
            content:
              state.tab !== 'terrain' ? null : state.status !== 'ready' ? (
                <RouteSearchStatus state={state} />
              ) : (
                (terrainContent ?? <NotConnectedNotice title="지형 분석" />)
              ),
          },
          {
            value: 'facilities',
            label: '주변 시설',
            content:
              state.tab !== 'facilities' ? null : state.status !== 'ready' ? (
                <RouteSearchStatus state={state} />
              ) : (
                (facilitiesContent ?? <NotConnectedNotice title="주변 시설" />)
              ),
          },
        ]}
        onValueChange={state.setTab}
        value={state.tab}
      />
    </div>
  );
}
