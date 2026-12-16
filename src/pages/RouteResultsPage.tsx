import { useMemo, useRef, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { useComparisonBaselineLayer } from '@/features/route/hooks/useComparisonBaselineLayer';
import { RouteResultsNavigation } from './RouteResultsNavigation';
import { MapPageLayout } from '@/components/layout';
import {
  NearbyFacilitiesPanel,
  RouteTerrainAnalysisPanel,
  TerrainAnalysisPanel,
  parseNearbyFeatureId,
  useNearbyFilter,
  useNearbyPlacesLayer,
  useRouteNearby,
} from '@/features/analysis';
import type { NearbyPlace } from '@/features/analysis';
import { useAuth } from '@/features/auth';
import {
  MountainHeader,
  SaveRouteCandidateAction,
  useMountainDetailQuery,
} from '@/features/course';
import { MapControls, OpenLayersMap } from '@/features/map';
import { RouteMapControls } from './RouteMapControls';
import type { MapController } from '@/features/map';
import type { RouteCandidateNearbyCounts, RouteSearchRequest } from '@/features/route';
import {
  ROUTE_MVP_MOUNTAIN_ID,
  ROUTE_MVP_MOUNTAIN_NAME,
  RouteResultsPanel,
  RouteSearchResultsPanel,
  useRouteCandidateLayer,
  useRouteResultsState,
  useRouteSearchRequest,
  useRouteSearchResultsState,
} from '@/features/route';
import '@/features/route/route-results.css';
import '@/features/analysis/analysis.css';

import './route-results.css';

const NEARBY_PLACE_ZOOM = 17;

export function RouteResultsPage() {
  const searchRequest = useRouteSearchRequest();

  return searchRequest ? <RouteSearchResults request={searchRequest} /> : <MockRouteResults />;
}

/** 실제 탐색 결과의 지도·주변 시설·고도 분석을 조합한다. */
function RouteSearchResults({ request }: { request: RouteSearchRequest }) {
  const [params] = useSearchParams();
  const baseline = useComparisonBaselineLayer(params.get('first'));
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const panelSurfaceRef = useRef<HTMLElement>(null);
  const [controller, setController] = useState<MapController | null>(null);
  const location = useLocation();
  const state = useRouteSearchResultsState(request);
  // 탐색한 산의 이름을 지도 컨트롤에 표시한다. 관악산(MVP 산 ID)은 이름을 알고 있어 조회하지 않는다.
  const mountainDetailQuery = useMountainDetailQuery(
    request.mountainId === ROUTE_MVP_MOUNTAIN_ID ? null : request.mountainId,
  );
  const mountainName =
    mountainDetailQuery.data?.mountainName ??
    (request.mountainId === ROUTE_MVP_MOUNTAIN_ID ? ROUTE_MVP_MOUNTAIN_NAME : undefined);
  const { layer: candidateLayer, selectedExtent } = useRouteCandidateLayer(
    state.candidates,
    state.selectedCandidate?.rank ?? null,
  );

  const { currentUser, isInitializing, isUnavailable, retryAuthentication } = useAuth();

  const nearbyCandidates = useMemo(
    () =>
      state.candidates.flatMap((candidate) => {
        const view = state.candidateViews.find((item) => item.rank === candidate.rank);

        return view ? [{ id: view.id, edgeIds: candidate.edgeIds }] : [];
      }),
    [state.candidates, state.candidateViews],
  );

  const nearby = useRouteNearby(state.request.mountainId, nearbyCandidates, currentUser?.userId);

  const nearbyCountsById = new Map<string, RouteCandidateNearbyCounts>(
    nearbyCandidates.map(({ id }) => {
      const query = nearby.get(id);
      const summary = query?.isSuccess ? query.data : undefined;
      return [
        id,
        {
          stairs: summary?.stairs ?? null,
          facilities: summary?.facilities ?? null,
        },
      ];
    }),
  );

  const selected = state.selectedCandidate;

  // 화면 후보의 rank로 원본 후보를 찾아 실제 geometry를 사용한다.
  const selectedRoute = selected
    ? state.candidates.find((candidate) => candidate.rank === selected.rank)
    : undefined;

  const selectedNearby = selected ? nearby.get(selected.id) : undefined;

  const [placeSelection, setPlaceSelection] = useState<{
    candidateId: string;
    placeKey: string;
  } | null>(null);

  const selectedPlaceKey =
    placeSelection && placeSelection.candidateId === selected?.id ? placeSelection.placeKey : null;

  const selectPlaceKey = (placeKey: string) => {
    if (selected) {
      setPlaceSelection({
        candidateId: selected.id,
        placeKey,
      });
    }
  };

  const selectPlace = (place: NearbyPlace) => {
    selectPlaceKey(place.key);

    if (place.coordinates) {
      controller?.centerOn(place.coordinates, NEARBY_PLACE_ZOOM);
    }
  };

  // 지도 마커를 누르면 목록 항목을 강조한다. 숫자 묶음을 누르면 대표 항목으로 확대해 묶음을 푼다.
  const selectPlaceFeature = (featureId: string) => {
    const { placeKey, isCluster } = parseNearbyFeatureId(featureId);
    const place = isCluster
      ? selectedNearby?.data?.places.find((item) => item.key === placeKey)
      : undefined;
    if (place) selectPlace(place);
    else selectPlaceKey(placeKey);
  };

  // 목록 분류 필터와 지도 마커가 같은 필터를 쓴다.
  const [nearbyFilter, setNearbyFilter] = useNearbyFilter();
  const nearbyLayer = useNearbyPlacesLayer(
    state.tab === 'facilities' && selectedNearby?.isSuccess
      ? selectedNearby.data.places
      : undefined,
    selectedPlaceKey,
    nearbyFilter,
  );
  // 지도는 레이어 배열이 바뀌면 다시 만들어지므로, 고정된 레이어 객체로 배열을 유지한다.
  const layers = useMemo(
    () => [candidateLayer, baseline.layer, nearbyLayer],
    [candidateLayer, baseline.layer, nearbyLayer],
  );

  const terrainContent =
    state.tab !== 'terrain' || state.status !== 'ready' ? undefined : isInitializing ? (
      <div className="route-results-state" role="status">
        <strong>로그인 정보를 확인하고 있어요</strong>
      </div>
    ) : isUnavailable ? (
      <div className="route-results-state" role="alert">
        <strong>로그인 정보를 확인하지 못했어요</strong>
        <p>서버 연결을 확인한 뒤 다시 시도해주세요.</p>
        <button onClick={retryAuthentication} type="button">
          다시 확인
        </button>
      </div>
    ) : selected && selectedRoute ? (
      <RouteTerrainAnalysisPanel
        candidateName={selected.name}
        mountainId={state.request.mountainId}
        geometry={selectedRoute.geometry}
        userId={currentUser?.userId}
        lengthM={selectedRoute.lengthM}
        estimatedSteps={selectedRoute.estimatedSteps}
        stepLengthM={selectedRoute.stepLengthM}
        durationMinutes={selectedRoute.estTimeMin}
        estimatedCaloriesKcal={selectedRoute.estimatedCaloriesKcal}
        calorieWeightKg={selectedRoute.calorieWeightKg}
        calorieMet={selectedRoute.calorieMet}
        key={JSON.stringify([
          currentUser?.userId,
          state.request.mountainId,
          selected.id,
          selectedRoute.geometry,
        ])}
      />
    ) : (
      <div className="route-results-state" role="status">
        <strong>분석할 경로 후보가 없어요</strong>
        <p>경로를 다시 탐색해주세요.</p>
      </div>
    );

  return (
    <div
      className={`route-results-page${
        state.tab !== 'compare' ? ' route-results-page--insights' : ''
      }`}
    >
      <MapPageLayout
        mobileChatPlacement="header"
        bottomNavigation={
          <RouteResultsNavigation routeHref={`${location.pathname}${location.search}`} />
        }
        bottomNavigationLabel="코스 결과 내비게이션"
        header={<MountainHeader />}
        mapContainerRef={mapContainerRef}
        mapContent={
          <OpenLayersMap
            additionalLayers={layers}
            fitObstructionRef={panelSurfaceRef}
            initialExtent={selectedExtent}
            onControllerChange={setController}
            onFeatureClick={selectPlaceFeature}
            targetRef={mapContainerRef}
          />
        }
        mapControls={<RouteMapControls controller={controller} mountainName={mountainName} />}
        mapLabel="경로 탐색 결과의 후보 선형을 표시하는 지도"
        panel={
          <RouteSearchResultsPanel
            terrainContent={terrainContent}
            facilitiesContent={
              state.tab === 'facilities' && selected && selectedNearby ? (
                <NearbyFacilitiesPanel
                  candidateName={selected.name}
                  key={selected.id}
                  filter={nearbyFilter}
                  nearby={selectedNearby}
                  onFilterChange={setNearbyFilter}
                  onSelectPlace={selectPlace}
                  selectedPlaceKey={selectedPlaceKey}
                />
              ) : undefined
            }
            nearbyCountsById={nearbyCountsById}
            saveAction={
              selected && selectedRoute ? (
                <SaveRouteCandidateAction
                  key={`${state.request.mountainId}:${selected.rank}`}
                  mountainId={state.request.mountainId}
                  geometry={selectedRoute.geometry}
                  suggestedName={[mountainName, selected.name].filter(Boolean).join(' ')}
                />
              ) : undefined
            }
            state={state}
          />
        }
        panelLabel="경로 탐색 결과"
        panelCloseText="접기"
        panelSize="expanded"
        panelSurfaceRef={panelSurfaceRef}
      />
    </div>
  );
}

function MockRouteResults() {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const [controller, setController] = useState<MapController | null>(null);
  const state = useRouteResultsState();

  const candidateName = state.previewState === 'ready' ? state.selectedCandidate.name : null;

  return (
    <div
      className={`route-results-page${
        state.tab !== 'compare' ? ' route-results-page--insights' : ''
      }`}
    >
      <MapPageLayout
        bottomNavigation={<RouteResultsNavigation routeHref="/routes/setup" />}
        bottomNavigationLabel="코스 결과 내비게이션"
        header={<MountainHeader />}
        mobileChatPlacement="header"
        mapContainerRef={mapContainerRef}
        mapContent={
          <OpenLayersMap onControllerChange={setController} targetRef={mapContainerRef} />
        }
        mapControls={<MapControls controller={controller} mountainName="관악산" />}
        mapLabel="관악산 배경 지도, 예시 코스의 경로 선형은 제공되지 않음"
        panel={
          <RouteResultsPanel
            state={state}
            terrainContent={
              state.tab === 'terrain' ? (
                <TerrainAnalysisPanel
                  candidateName={candidateName}
                  key={state.selectedCandidate.id}
                />
              ) : null
            }
            facilitiesContent={
              state.tab === 'facilities' ? (
                <NearbyFacilitiesPanel
                  candidateName={candidateName}
                  key={state.selectedCandidate.id}
                />
              ) : null
            }
          />
        }
        panelLabel="예시 코스 비교 결과"
        panelCloseText="접기"
        panelSize="expanded"
      />
    </div>
  );
}
