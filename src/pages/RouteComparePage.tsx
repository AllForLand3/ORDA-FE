import { useRef, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { createEmpty, extend } from 'ol/extent.js';
import { getPriorityConditionLabel, readSelection } from '@/features/route/routeComparison';
import { useRouteSearch } from '@/features/route';
import { useRouteNearby } from '@/features/analysis';
import { useAuth } from '@/features/auth';
import { useCourseLayer } from '@/features/course';
import { OpenLayersMap } from '@/features/map';
import { MountainHeader } from '@/features/course';
import { MapPageLayout } from '@/components/layout';
import { Tabs, Button } from '@/components/ui';
import type { MapController } from '@/features/map';
import { RouteMapControls } from './RouteMapControls';
import { RouteResultsNavigation } from './RouteResultsNavigation';
import '@/features/route/route-results.css';
import './route-results.css';
import './route-compare.css';

type Choice = NonNullable<ReturnType<typeof readSelection>>;
function useChoice(choice: Choice, userId?: string) {
  const search = useRouteSearch(choice.request);
  const item = search.isSuccess
    ? search.data.candidates.find((x) => x.rank === choice.rank)
    : undefined;
  const nearby = useRouteNearby(
    choice.request.mountainId,
    item ? [{ id: 'chosen', edgeIds: item.edgeIds }] : [],
    userId,
  ).get('chosen');
  const count = (value: number | null | undefined) =>
    nearby?.isPending
      ? '조회 중'
      : nearby?.isError
        ? '조회 실패'
        : value == null
          ? '자료 없음'
          : value + '곳';
  return {
    item,
    search,
    values: [
      choice.start,
      choice.end,
      choice.level,
      choice.priorities,
      choice.facilities,
      item ? getPriorityConditionLabel(item.priorityCondition) : undefined,
      item?.lengthM.toLocaleString() + ' m',
      item?.estTimeMin == null ? '자료 없음' : item.estTimeMin + '분',
      count(nearby?.data?.stairs),
      count(nearby?.data?.toilet),
      count(nearby?.data?.parking),
      count(nearby?.data?.shelter),
      count(nearby?.data?.view),
    ],
  };
}
function Pair({ first, second }: { first: Choice; second: Choice }) {
  const { currentUser } = useAuth();
  const a = useChoice(first, currentUser?.userId),
    b = useChoice(second, currentUser?.userId);
  const left = useCourseLayer(a.item?.geometry),
    right = useCourseLayer(b.item?.geometry, '#9d481c', true);
  const target = useRef<HTMLDivElement>(null);
  const map = useMemo(
    () => ({
      layers: [...(left?.layers ?? []), ...(right?.layers ?? [])],
      extent: [left, right].reduce((box, r) => (r ? extend(box, r.extent) : box), createEmpty()),
    }),
    [left, right],
  );
  const same =
    first.request.startNodeId === second.request.startNodeId &&
    first.request.endNodeId === second.request.endNodeId &&
    a.item &&
    b.item &&
    a.item.edgeIds.join(',') === b.item.edgeIds.join(',');
  const panelRef = useRef<HTMLElement>(null);
  const [controller, setController] = useState<MapController | null>(null);
  const secondHref = second.href + '&' + new URLSearchParams({ first: first.query });
  const labels = [
    '출발지',
    '도착지',
    '등산 수준 (참고용)',
    '탐색에 요청한 기준',
    '선택한 비교 정보 (참고용)',
    '적용된 탐색 기준',
    '거리',
    '예상 시간',
    '계단 지점',
    '화장실',
    '주차장',
    '쉼터',
    '조망 지점',
  ];
  function metrics(indices: number[], caption: string) {
    return (
      <table className="route-pair-table">
        <caption>{caption}</caption>
        <thead>
          <tr>
            <th scope="col">비교 항목</th>
            {['첫 번째 코스', '두 번째 코스'].map((name, i) => (
              <th scope="col" key={name}>
                <span className={'route-pair-line line-' + i} />
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {indices.map((j) => (
            <tr key={j}>
              <th scope="row">{labels[j]}</th>
              {[a, b].map((col, i) => (
                <td key={i}>
                  {j < 5 || col.item
                    ? col.values[j]
                    : col.search.isPending
                      ? '탐색 중'
                      : col.search.isError
                        ? '조회 실패'
                        : '후보 없음'}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    );
  }
  return (
    <div className="route-results-page route-pair-page">
      <MapPageLayout
        header={<MountainHeader />}
        bottomNavigation={<RouteResultsNavigation />}
        panelSize="expanded"
        panelCloseText="접기"
        mobilePanelResizable
        mobilePanelSwipeToClose
        panelSurfaceRef={panelRef}
        mapContainerRef={target}
        mapLabel="두 코스 비교 지도"
        mapContent={
          <OpenLayersMap
            targetRef={target}
            additionalLayers={map.layers}
            initialExtent={left || right ? map.extent : undefined}
            fitObstructionRef={panelRef}
            onControllerChange={setController}
          />
        }
        mapControls={<RouteMapControls controller={controller} />}
        panelLabel="탐색한 코스 비교"
        panel={
          <div className="route-results-panel">
            <header className="route-results-panel__intro">
              <h1>탐색한 코스 비교</h1>
              {same && <p role="status">같은 경로를 선택했어요.</p>}
            </header>
            <Tabs
              ariaLabel="코스 비교 항목"
              items={[
                {
                  value: 'routes',
                  label: '경로 요약',
                  content: metrics([6, 7, 0, 1, 5], '경로 탐색 결과'),
                },
                {
                  value: 'nearby',
                  label: '주변 지점',
                  content: metrics([8, 9, 10, 11, 12], '각 경로 반경 200 m 내 등록 지점'),
                },
                {
                  value: 'conditions',
                  label: '입력 조건',
                  content: metrics([3, 2, 4], '탐색 기준과 참고용으로 선택한 정보'),
                },
              ]}
            />
            {[a, b].map(
              (col, i) =>
                col.search.isError && (
                  <Button
                    size="sm"
                    variant="secondary"
                    key={i}
                    onClick={() => void col.search.refetch()}
                  >
                    {i + 1}번째 코스 다시 조회
                  </Button>
                ),
            )}
          </div>
        }
        panelFooter={
          <div className="route-pair-actions">
            <Link className="orda-button orda-button--secondary orda-button--sm" to={first.href}>
              첫 번째 결과로
            </Link>
            <Link className="orda-button orda-button--primary orda-button--sm" to={secondHref}>
              두 번째 결과로
            </Link>
          </div>
        }
      />
    </div>
  );
}
export function RouteComparePage() {
  const [params] = useSearchParams();
  const first = readSelection(params.get('first')),
    second = readSelection(params.get('second'));
  return (
    <>
      {first && second && first.request.mountainId === second.request.mountainId ? (
        <Pair first={first} second={second} />
      ) : (
        <>
          <h1>코스 비교</h1>
          <p>같은 산에서 비교할 두 코스를 선택해 주세요.</p>
          <Link to="/mountains">산 선택으로</Link>
        </>
      )}
    </>
  );
}
