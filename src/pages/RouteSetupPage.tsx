import { useEffect, useMemo, useRef, useState } from 'react';
import { ComparisonBaseline } from '@/features/route/components/ComparisonBaseline';
import { readSelection } from '@/features/route/routeComparison';
import { useComparisonBaselineLayer } from '@/features/route/hooks/useComparisonBaselineLayer';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { createEmpty, extendCoordinate, isEmpty } from 'ol/extent.js';
import { transformExtent } from 'ol/proj.js';
import { API_PROJECTION, MAP_PROJECTION } from '@/lib/projection';

import { MapPageLayout } from '@/components/layout/MapPageLayout';
import backIcon from '@/assets/course/course-back.svg';
import {
  MOUNTAIN_MOCKS,
  MountainHeader,
  isValidMountainCoordinate,
  isValidMountainId,
  useKeyPlacesQuery,
  useMountainDetailQuery,
  useMountainServiceAreaLayer,
  useServiceAreaQuery,
} from '@/features/course';
import type { KeyPlaceItem } from '@/features/course';
import { OpenLayersMap } from '@/features/map';
import { RouteMapControls } from './RouteMapControls';
import type { MapController } from '@/features/map';
import {
  ROUTE_MVP_MOUNTAIN_NAME,
  RouteMountainFallbackNotice,
  RouteSetupFooter,
  RouteSetupPanel,
  ROUTE_PLACE_MOCKS,
  useRouteKeyPlaceLayer,
  useRouteMarkerLayer,
  useRouteSetupState,
} from '@/features/route';
import type { RoutePlace } from '@/features/route';
import '@/features/route/route-setup.css';

import './route-setup.css';

const KEY_PLACE_TYPE_LABELS: Record<string, string> = {
  ENTRANCE: '들머리',
  SUMMIT: '정상',
  VIEW: '주요 목적지',
  JUNCTION: '갈림길',
  WATER: '계곡·수변 지점',
};

function toRoutePlace(item: KeyPlaceItem): RoutePlace | null {
  if (
    !item.placeId.trim() ||
    !item.nodeId.trim() ||
    !item.placeName.trim() ||
    item.geometry?.type !== 'Point' ||
    !isValidMountainCoordinate(item.geometry.coordinates)
  ) {
    return null;
  }

  const typeLabel = KEY_PLACE_TYPE_LABELS[item.placeType] ?? '주요 지점';
  const connectionLabel =
    item.verifyStatus === 'VERIFIED_CURRENT_DB' ? '등산로 위치 확인' : '인근 등산로 노드 연결';

  return {
    id: `key-place:${item.placeId}`,
    name: item.placeName,
    address: `${typeLabel} · ${connectionLabel}`,
    coordinates: item.geometry.coordinates,
    nodeId: item.nodeId,
    source: 'key-place',
  };
}

export function RouteSetupPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const comparisonBase = readSelection(searchParams.get('first'));
  const baseline = useComparisonBaselineLayer(searchParams.get('first'));
  const mountainId = searchParams.get('mountainId');
  const fallbackMountain = MOUNTAIN_MOCKS.find((mountain) => mountain.id === mountainId);
  const usesApiMountain = mountainId !== null && !fallbackMountain;
  const hasInvalidMountainId = usesApiMountain && !isValidMountainId(mountainId);

  const mountainDetailQuery = useMountainDetailQuery(
    usesApiMountain && isValidMountainId(mountainId) ? mountainId : null,
  );

  const keyPlacesQuery = useKeyPlacesQuery(
    usesApiMountain && isValidMountainId(mountainId) ? mountainId : null,
  );

  const serviceAreaQuery = useServiceAreaQuery(
    usesApiMountain && isValidMountainId(mountainId) ? mountainId : null,
  );

  const selectedMountainName = mountainDetailQuery.data?.mountainName ?? fallbackMountain?.name;

  const selectedMountainCoordinates =
    mountainDetailQuery.data?.geometry?.coordinates ?? fallbackMountain?.coordinates;

  const needsServiceArea =
    mountainDetailQuery.isSuccess &&
    mountainDetailQuery.data.serviceAvailable === true &&
    selectedMountainCoordinates == null;

  const serviceArea = useServiceAreaQuery(needsServiceArea ? mountainId : null);

  const areaExtent = useMemo(() => {
    if (!needsServiceArea || !serviceArea.isSuccess || !Array.isArray(serviceArea.data?.features))
      return;

    const bounds = createEmpty();

    for (const feature of serviceArea.data.features) {
      if (feature.geometry?.type !== 'MultiPolygon') continue;

      for (const polygon of feature.geometry.coordinates) {
        for (const coordinate of polygon[0] ?? []) {
          if (!isValidMountainCoordinate(coordinate)) return;

          extendCoordinate(bounds, coordinate);
        }
      }
    }

    if (!isEmpty(bounds)) return transformExtent(bounds, API_PROJECTION, MAP_PROJECTION);
  }, [needsServiceArea, serviceArea.data, serviceArea.isSuccess]);

  const isMountainLocationPending =
    usesApiMountain &&
    !hasInvalidMountainId &&
    (mountainDetailQuery.isPending ||
      mountainDetailQuery.isFetching ||
      (needsServiceArea && serviceArea.isPending));

  const hasMountainLocationError =
    usesApiMountain &&
    (hasInvalidMountainId ||
      mountainDetailQuery.isError ||
      (Boolean(mountainDetailQuery.data) &&
        !isValidMountainCoordinate(selectedMountainCoordinates)));

  const canConfigure =
    !usesApiMountain ||
    Boolean(
      mountainDetailQuery.isSuccess &&
      !mountainDetailQuery.isFetching &&
      !mountainDetailQuery.isError &&
      mountainDetailQuery.data.serviceAvailable === true &&
      (isValidMountainCoordinate(selectedMountainCoordinates) || areaExtent),
    );

  const mapContainerRef = useRef<HTMLDivElement>(null);
  const skipNextFocusedPlaceCenterRef = useRef(false);
  const panelSurfaceRef = useRef<HTMLElement>(null);

  const [mapController, setMapController] = useState<MapController | null>(null);

  const routePlaces = useMemo<readonly RoutePlace[]>(() => {
    if (!usesApiMountain) return ROUTE_PLACE_MOCKS;

    return (keyPlacesQuery.data?.items ?? []).flatMap((item) => {
      const place = toRoutePlace(item);
      return place ? [place] : [];
    });
  }, [keyPlacesQuery.data, usesApiMountain]);

  const placeOptionsStatus = !usesApiMountain
    ? 'ready'
    : keyPlacesQuery.isPending || keyPlacesQuery.isFetching
      ? 'loading'
      : keyPlacesQuery.isError
        ? 'error'
        : 'ready';

  const state = useRouteSetupState(routePlaces);

  // 산 ID 없이 들어오면 관악산으로 탐색하므로 지도 컨트롤에도 관악산을 표시한다.
  const mapMountainName =
    selectedMountainName ??
    (state.mountainFallback === 'missing' ? ROUTE_MVP_MOUNTAIN_NAME : undefined);
  const { originNodeId, destinationNodeId, originSnap, destinationSnap, pendingSnap } = state;

  // 확정 지점은 URL의 노드 ID와 같은 스냅 결과일 때만 스냅 위치를 그린다.
  const snapped = useMemo(
    () => ({
      origin:
        originSnap.data && originSnap.data.nodeId === originNodeId
          ? originSnap.data.coordinates
          : null,

      destination:
        destinationSnap.data && destinationSnap.data.nodeId === destinationNodeId
          ? destinationSnap.data.coordinates
          : null,

      pending: pendingSnap.data?.coordinates ?? null,
    }),
    [destinationNodeId, destinationSnap.data, originNodeId, originSnap.data, pendingSnap.data],
  );

  const markerLayer = useRouteMarkerLayer(
    state.origin,
    state.destination,
    state.pendingPlace,
    snapped,
    state.searchRole,
  );

  const keyPlaceLayer = useRouteKeyPlaceLayer(routePlaces, state.origin?.id, state.destination?.id);

  const serviceAreaLayer = useMountainServiceAreaLayer(serviceAreaQuery.data);

  const layers = useMemo(
    () => [serviceAreaLayer, keyPlaceLayer, baseline.layer, markerLayer],
    [keyPlaceLayer, markerLayer, serviceAreaLayer, baseline.layer],
  );

  const serviceAreaStatus =
    !usesApiMountain || hasInvalidMountainId
      ? null
      : serviceAreaQuery.isPending
        ? {
            kind: 'loading',
            message: '서비스 영역을 불러오는 중이에요.',
          }
        : serviceAreaQuery.isError
          ? {
              kind: 'error',
              message: '서비스 영역을 불러오지 못했어요.',
            }
          : Array.isArray(serviceAreaQuery.data?.features) &&
              serviceAreaQuery.data.features.length === 0
            ? {
                kind: 'empty',
                message: '표시할 서비스 영역이 없어요.',
              }
            : null;

  const focusedPlace = state.pendingPlace ?? state.origin ?? state.destination;
  const isChoosingLocation = Boolean(
    state.searchRole || state.pendingPlace || state.isMapSelectionMode,
  );

  function goBack() {
    if (isChoosingLocation) {
      state.closeSearch();
    } else if (state.step === 'conditions') {
      state.setStep('difficulty');
    } else if (state.step === 'difficulty') {
      state.setStep('locations');
    } else {
      navigate(comparisonBase?.href ?? '/mountains');
    }
  }

  useEffect(() => {
    if (skipNextFocusedPlaceCenterRef.current) {
      skipNextFocusedPlaceCenterRef.current = false;
      return;
    }

    if (focusedPlace) {
      mapController?.centerOn(focusedPlace.coordinates, 14);
    }
  }, [focusedPlace, mapController]);

  useEffect(() => {
    if (!focusedPlace && !baseline.extent && selectedMountainCoordinates) {
      mapController?.centerOn(selectedMountainCoordinates, 14);
    }
  }, [focusedPlace, mapController, selectedMountainCoordinates, baseline.extent]);

  useEffect(() => {
    if (
      usesApiMountain &&
      mountainDetailQuery.isSuccess &&
      !mountainDetailQuery.isFetching &&
      mountainDetailQuery.data?.serviceAvailable === false
    ) {
      navigate('/mountains', { replace: true });
    }
  }, [
    usesApiMountain,
    mountainDetailQuery.isSuccess,
    mountainDetailQuery.isFetching,
    mountainDetailQuery.data,
    navigate,
  ]);

  return (
    <div className="route-setup-page">
      <MapPageLayout
        mobileChatPlacement="below-header"
        header={
          <>
            <div className="route-setup-mobile-header">
              <button
                aria-label="뒤로 가기"
                className="route-setup-mobile-back"
                onClick={goBack}
                type="button"
              >
                <img alt="" aria-hidden="true" src={backIcon} />
              </button>

              <strong>코스 탐색 설정</strong>
            </div>

            <div className="route-setup-desktop-header">
              <MountainHeader />
            </div>
          </>
        }
        mapContainerRef={mapContainerRef}
        panelSurfaceRef={panelSurfaceRef}
        mapContent={
          canConfigure ? (
            <>
              <OpenLayersMap
                additionalLayers={layers}
                initialCenter={baseline.extent || areaExtent ? null : selectedMountainCoordinates}
                initialExtent={baseline.extent ?? areaExtent}
                fitObstructionRef={panelSurfaceRef}
                onMapClick={(coordinate) => {
                  if (!canConfigure || state.step !== 'locations') return;

                  if (state.searchRole && state.isMapSelectionMode) {
                    state.setPendingCoordinate(state.searchRole, coordinate);
                  }
                }}
                onFeatureClick={(featureId) => {
                  if (!canConfigure || state.step !== 'locations') return;

                  const place = routePlaces.find((item) => item.id === featureId);
                  if (!place) return;

                  const role =
                    state.searchRole ??
                    (!state.origin ? 'origin' : !state.destination ? 'destination' : null);
                  if (!role) return;

                  const otherPlace = role === 'origin' ? state.destination : state.origin;
                  if (otherPlace?.id === place.id) return;

                  skipNextFocusedPlaceCenterRef.current = Boolean(
                    state.pendingPlace && place.source === 'key-place' && place.nodeId,
                  );
                  state.selectKeyPlace(place, role);
                  mapController?.centerOn(place.coordinates, 14);
                }}
                onControllerChange={setMapController}
                targetRef={mapContainerRef}
              />

              {serviceAreaStatus ? (
                <p
                  aria-live="polite"
                  className={`route-setup-map-note route-setup-map-note--${serviceAreaStatus.kind}`}
                  role={serviceAreaStatus.kind === 'error' ? 'alert' : 'status'}
                >
                  {serviceAreaStatus.message}
                </p>
              ) : null}
            </>
          ) : (
            <div
              className="orda-map-layout__placeholder"
              role={isMountainLocationPending ? 'status' : 'alert'}
            >
              <strong>
                {hasInvalidMountainId
                  ? '산 ID가 올바르지 않아요.'
                  : isMountainLocationPending
                    ? '산 위치를 확인하는 중이에요.'
                    : '산 위치를 표시할 수 없어요.'}
              </strong>

              <span>
                {!isMountainLocationPending && hasMountainLocationError
                  ? '산 선택 화면으로 돌아가 다시 선택해 주세요.'
                  : '잠시만 기다려 주세요.'}
              </span>
            </div>
          )
        }
        mapControls={<RouteMapControls controller={mapController} mountainName={mapMountainName} />}
        mapLabel="선택한 출발지·도착지와 연결된 등산로 지점을 표시하는 지도"
        mobilePanelSwipeToClose
        panel={
          <>
            <RouteMountainFallbackNotice state={state} />
            <fieldset
              aria-label="코스 설정 입력"
              className="route-setup-gate"
              disabled={!canConfigure}
            >
              {comparisonBase && <ComparisonBaseline choice={comparisonBase} />}
              <RouteSetupPanel
                onRetryPlaceOptions={() => {
                  void keyPlacesQuery.refetch();
                }}
                placeOptionsStatus={placeOptionsStatus}
                selectedMountainName={selectedMountainName}
                state={state}
              />
            </fieldset>
          </>
        }
        panelFooter={
          <div aria-label="코스 설정 단계 이동" role="group">
            <RouteSetupFooter
              disabled={!canConfigure}
              locationBackLabel={
                isChoosingLocation
                  ? '지점 선택 닫기'
                  : comparisonBase
                    ? '첫 번째 결과로'
                    : '산 선택으로'
              }
              onBack={goBack}
              state={state}
            />
          </div>
        }
        panelCloseText="접기"
        panelLabel="코스 탐색 설정"
        panelSize="content"
      />
    </div>
  );
}
