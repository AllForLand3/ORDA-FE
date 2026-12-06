import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';

import bookmarkIcon from '@/assets/route/bookmark-navigation.svg';
import mountainIcon from '@/assets/route/mountain-navigation.svg';
import routeIcon from '@/assets/route/route-navigation.svg';
import { MapPageLayout } from '@/components/layout';
import {
  NearbyFacilitiesPanel,
  RouteTerrainAnalysisPanel,
  TerrainAnalysisPanel,
  useNearbyPlacesLayer,
  useRouteNearby,
} from '@/features/analysis';
import type { NearbyPlace } from '@/features/analysis';
import { useAuth } from '@/features/auth';
import { MountainHeader } from '@/features/course';
import { MapControls, OpenLayersMap } from '@/features/map';
import { RouteMapControls } from './RouteMapControls';
import type { MapController } from '@/features/map';
import type { RouteCandidateNearbyCounts, RouteSearchRequest } from '@/features/route';
import {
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

function RouteResultsNavigation() {
  return (
    <div className="route-results-navigation">
      <Link to="/mountains">
        <img alt="" aria-hidden="true" src={mountainIcon} />
        <span>산 탐색</span>
      </Link>

      <Link aria-current="page" className="is-active" to="/routes/results">
        <img alt="" aria-hidden="true" src={routeIcon} />
        <span>맞춤 경로</span>
      </Link>

      <Link to="/my-courses">
        <img alt="" aria-hidden="true" src={bookmarkIcon} />
        <span>내 코스</span>
      </Link>
    </div>
  );
}

export function RouteResultsPage() {
  const searchRequest = useRouteSearchRequest();

  return searchRequest ? <RouteSearchResults request={searchRequest} /> : <MockRouteResults />;
}

/** 실제 탐색 결과의 지도·주변 시설·고도 분석을 조합한다. */
function RouteSearchResults({ request }: { request: RouteSearchRequest }) {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const panelSurfaceRef = useRef<HTMLElement>(null);
  const [controller, setController] = useState<MapController | null>(null);
  const state = useRouteSearchResultsState(request);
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

  const nearbyLayer = useNearbyPlacesLayer(
    state.tab === 'facilities' && selectedNearby?.isSuccess
      ? selectedNearby.data.places
      : undefined,
    selectedPlaceKey,
  );

  const layers = useMemo(() => [candidateLayer, nearbyLayer], [candidateLayer, nearbyLayer]);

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
        bottomNavigation={<RouteResultsNavigation />}
        bottomNavigationLabel="코스 결과 내비게이션"
        header={<MountainHeader />}
        mapContainerRef={mapContainerRef}
        mapContent={
          <OpenLayersMap
            additionalLayers={layers}
            fitObstructionRef={panelSurfaceRef}
            initialExtent={selectedExtent}
            onControllerChange={setController}
            onFeatureClick={selectPlaceKey}
            targetRef={mapContainerRef}
          />
        }
        mapControls={<RouteMapControls controller={controller} mountainName="관악산" />}
        mapLabel="경로 탐색 결과의 후보 선형을 표시하는 지도"
        panel={
          <RouteSearchResultsPanel
            terrainContent={terrainContent}
            facilitiesContent={
              state.tab === 'facilities' && selected && selectedNearby ? (
                <NearbyFacilitiesPanel
                  candidateName={selected.name}
                  key={selected.id}
                  nearby={selectedNearby}
                  onSelectPlace={selectPlace}
                  selectedPlaceKey={selectedPlaceKey}
                />
              ) : undefined
            }
            nearbyCountsById={nearbyCountsById}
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
        bottomNavigation={<RouteResultsNavigation />}
        bottomNavigationLabel="코스 결과 내비게이션"
        header={<MountainHeader />}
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
