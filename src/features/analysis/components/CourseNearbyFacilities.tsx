import { useEffect, useRef, useState } from 'react';
import type { UseQueryResult } from '@tanstack/react-query';
import axios from 'axios';

import { Badge, Button, Card } from '@/components/ui';
import type { BadgeVariant } from '@/components/ui';
import type { ApiErrorResponse } from '@/shared/types/api';

import {
  ALL_NEARBY_FILTER,
  NEARBY_GROUPS,
  NEARBY_KIND_LABELS,
  formatDistance,
  formatDistanceFromStart,
  kindLabels,
  matchesNearbyFilter,
} from '../config/nearbyPlaces';
import type { NearbyFilter, NearbyGroupId } from '../config/nearbyPlaces';
import type { CourseNearbySummary, NearbyPlace, NearbyPlaceKind } from '../hooks/useCourseNearby';

import { NearbyPlaceDetails } from './NearbyPlaceDetails';

interface CourseNearbyFacilitiesProps {
  candidateName: string | null;
  /** 코스(useCourseNearby) 또는 경로 후보(useRouteNearby) 주변 조회 결과. */
  query: UseQueryResult<CourseNearbySummary>;
  /** 지도와 함께 선택된 항목 key. 지도 마커를 누르면 바뀌고, 해당 카드를 강조·스크롤한다. */
  selectedKey?: string | null;
  /** 위치가 있는 항목 이름을 누르면 호출한다. 페이지에서 지도를 그 위치로 옮긴다. */
  onSelectPlace?: (place: NearbyPlace) => void;
  /** 분류 필터. 지도 마커와 같은 필터를 쓰도록 페이지가 넘긴다. 없으면 목록 안에서만 쓴다. */
  filter?: NearbyFilter;
  onFilterChange?: (filter: NearbyFilter) => void;
}

const FALLBACK_ERROR = {
  title: '주변 시설을 불러오지 못했어요',
  description: '잠시 후 다시 시도해 주세요.',
};

/** 네트워크 실패와 BE 오류 code를 구분해 화면 안내로 바꾼다. 화면 분기는 code 기준이다. */
function errorMessage(error: unknown): { title: string; description: string } {
  if (!axios.isAxiosError<ApiErrorResponse>(error)) return FALLBACK_ERROR;
  if (!error.response) {
    return {
      title: '서버에 연결할 수 없어요',
      description: '네트워크 상태를 확인한 뒤 다시 시도해 주세요.',
    };
  }

  const code = error.response.data?.code;
  if (error.response.status === 401 || code === 'UNAUTHORIZED') {
    return { title: '로그인이 필요해요', description: '다시 로그인한 뒤 확인해 주세요.' };
  }

  switch (code) {
    case 'COURSE_NOT_FOUND':
      return {
        title: '코스를 찾을 수 없어요',
        description: '삭제되었거나 접근할 수 없는 코스예요.',
      };
    case 'CONFLICT':
      return {
        title: '코스가 변경되었어요',
        description: '최신 코스 정보를 다시 불러온 뒤 확인해 주세요.',
      };
    case 'COURSE_STATE_UNAVAILABLE':
      return {
        title: '코스 정보를 확인할 수 없어요',
        description: '코스 경로 정보에 문제가 있어 주변 시설을 조회하지 못했어요.',
      };
    default:
      return {
        ...FALLBACK_ERROR,
        description: error.response.data?.message ?? FALLBACK_ERROR.description,
      };
  }
}

/** 결과가 없을 때, 확인한 자료와 확인하지 못한 자료를 구분해 안내한다. */
function emptyMessage(summary: CourseNearbySummary): { title: string; description: string } {
  const radius = `코스 경로 반경 ${summary.radiusM}m 안에`;
  if (summary.facilityDataAvailable && summary.spotDataAvailable) {
    return {
      title: '표시할 시설이 없어요',
      description: `${radius} 화장실·주차장과 쉼터·계단 같은 상세지점이 없어요.`,
    };
  }
  if (summary.facilityDataAvailable) {
    return {
      title: '표시할 시설이 없어요',
      description: `${radius} 화장실·주차장이 없어요. 쉼터·계단 같은 상세지점 자료는 확인할 수 없어요.`,
    };
  }
  if (summary.spotDataAvailable) {
    return {
      title: '표시할 시설이 없어요',
      description: `${radius} 쉼터·계단 같은 상세지점이 없어요. 화장실·주차장 자료는 확인할 수 없어요.`,
    };
  }
  return {
    title: '시설 자료가 아직 없어요',
    description: '이 산의 시설 자료가 준비되지 않아 주변 시설을 확인할 수 없어요.',
  };
}

/** 경로 순 정렬. 출발 후 거리가 없는 항목은 뒤로 보내고, 같으면 경로에서 가까운 순으로 둔다. */
function byRouteOrder(a: NearbyPlace, b: NearbyPlace): number {
  if (a.distanceFromStartM !== b.distanceFromStartM) {
    if (a.distanceFromStartM === null) return 1;
    if (b.distanceFromStartM === null) return -1;
    return a.distanceFromStartM - b.distanceFromStartM;
  }
  return a.distanceM - b.distanceM || a.key.localeCompare(b.key);
}

/** 분류 배지 색. 대표 종류의 분류(편의시설·주의 구간·조망·지점)를 따른다. */
const GROUP_BADGES: Record<NearbyGroupId, BadgeVariant> = {
  AMENITY: 'info',
  CAUTION: 'warning',
  LANDMARK: 'primary',
};

function badgeVariant(kind: NearbyPlaceKind): BadgeVariant {
  const group = NEARBY_GROUPS.find((item) => item.kinds.includes(kind));
  return group ? GROUP_BADGES[group.id] : 'neutral';
}

function inKinds(place: NearbyPlace, kinds: readonly NearbyPlaceKind[]): boolean {
  return place.kinds.some((kind) => kinds.includes(kind));
}

/** 실제 코스·경로 후보 주변의 화장실·주차장과 산림청 상세지점(쉼터·계단·조망 등)을 BE 조회 결과로 표시한다. */
export function CourseNearbyFacilities({
  candidateName,
  query,
  selectedKey = null,
  onSelectPlace,
  filter: controlledFilter,
  onFilterChange,
}: CourseNearbyFacilitiesProps) {
  const title = candidateName ? `${candidateName} 주변 정보` : '주변 정보';
  const itemRefs = useRef(new Map<string, HTMLLIElement>());
  const [ownFilter, setOwnFilter] = useState(ALL_NEARBY_FILTER);
  const filter = controlledFilter ?? ownFilter;
  const setFilter = onFilterChange ?? setOwnFilter;
  const { group, kind } = filter;
  const groupKinds = NEARBY_GROUPS.find((item) => item.id === group)?.kinds ?? null;

  // 지도에서 고른 항목이 목록 밖에 있으면 보이도록 스크롤한다.
  useEffect(() => {
    if (selectedKey) itemRefs.current.get(selectedKey)?.scrollIntoView({ block: 'nearest' });
  }, [selectedKey]);

  if (query.isPending) {
    return (
      <section aria-label="주변 시설 정보" className="nearby-facilities insights-panel">
        <div className="insights-empty" role="status">
          {query.fetchStatus === 'idle'
            ? '주변 시설 조회 조건을 확인할 수 없어요.'
            : '주변 시설을 불러오고 있어요.'}
        </div>
      </section>
    );
  }

  if (query.isError) {
    const message = errorMessage(query.error);
    return (
      <section aria-label="주변 시설 정보" className="nearby-facilities insights-panel">
        <div className="insights-empty" role="alert">
          <strong>{message.title}</strong>
          <p>{message.description}</p>
          <Button onClick={() => void query.refetch()} size="sm" variant="secondary">
            다시 시도
          </Button>
        </div>
      </section>
    );
  }

  const summary = query.data;
  const places = summary.places;
  const empty = emptyMessage(summary);
  // 경로 순(출발 후 거리)으로 보여 준다. 이전 서버 응답처럼 출발 후 거리가 하나도 없으면
  // 정렬 기준이 없으므로 summary.places 순서(경로에서 가까운 순)를 그대로 쓴다.
  const hasRouteOrder = places.some((place) => place.distanceFromStartM !== null);
  const visiblePlaces = places.filter((place) => matchesNearbyFilter(place, filter));
  const sortedPlaces = hasRouteOrder ? [...visiblePlaces].sort(byRouteOrder) : visiblePlaces;
  const kindCounts = new Map<NearbyPlaceKind, number>();
  places.forEach((place) =>
    place.kinds.forEach((item) => kindCounts.set(item, (kindCounts.get(item) ?? 0) + 1)),
  );
  const groupCount = (kinds: readonly NearbyPlaceKind[] | null) =>
    kinds === null ? places.length : places.filter((place) => inKinds(place, kinds)).length;
  const filterLabel =
    kind !== null
      ? NEARBY_KIND_LABELS[kind]
      : (NEARBY_GROUPS.find((item) => item.id === group)?.label ?? '전체');

  return (
    <section aria-label="주변 시설 정보" className="nearby-facilities insights-panel">
      {/* 피그마 '코스 탐색 결과 - 주변 시설': 제목 왼쪽, 검색 기준 오른쪽 */}
      <header className="insights-panel__heading">
        <div>
          <h2>{`${title} ${places.length}곳`}</h2>
        </div>
        <p className="insights-note">{`경로 반경 ${summary.radiusM}m`}</p>
      </header>

      {places.length > 0 && (!summary.facilityDataAvailable || !summary.spotDataAvailable) ? (
        <p className="insights-note" role="status">
          일부 자료를 확인하지 못해 목록이 주변 시설 전체가 아닐 수 있어요.
        </p>
      ) : null}

      {places.length === 0 ? (
        <div className="insights-empty" role="status">
          <strong>{empty.title}</strong>
          <p>{empty.description}</p>
        </div>
      ) : (
        <>
          {/* 한 지점이 여러 종류(예: 쉼터·조망)면 해당하는 분류마다 센다. */}
          <div aria-label="분류" className="nearby-facilities__filters" role="group">
            {[{ id: null, label: '전체', kinds: null }, ...NEARBY_GROUPS].map((item) => (
              <button
                aria-pressed={group === item.id}
                className={group === item.id ? 'is-active' : undefined}
                key={item.label}
                onClick={() => setFilter({ group: item.id, kind: null })}
                type="button"
              >
                {item.label} {groupCount(item.kinds)}
              </button>
            ))}
          </div>

          {groupKinds !== null ? (
            <div aria-label="세부 분류" className="nearby-facilities__kinds" role="group">
              {groupKinds
                .filter((item) => item === kind || (kindCounts.get(item) ?? 0) > 0)
                .map((item) => (
                  <button
                    aria-pressed={kind === item}
                    className={kind === item ? 'is-active' : undefined}
                    key={item}
                    onClick={() => setFilter({ group, kind: kind === item ? null : item })}
                    type="button"
                  >
                    {NEARBY_KIND_LABELS[item]} {kindCounts.get(item) ?? 0}
                  </button>
                ))}
            </div>
          ) : null}

          <div className="nearby-facilities__result-heading">
            <strong>{filterLabel}</strong>
            <span>{hasRouteOrder ? '출발점부터 경로 순' : '경로에서 가까운 순'}</span>
          </div>

          {sortedPlaces.length === 0 ? (
            <div className="insights-empty" role="status">
              <strong>{`${filterLabel} 항목이 없어요`}</strong>
              <p>다른 분류를 선택해 주세요.</p>
            </div>
          ) : (
            <ul aria-label="코스 주변 시설" className="nearby-facilities__list">
              {sortedPlaces.map((place) => (
                <li
                  key={place.key}
                  ref={(element) => {
                    if (element) itemRefs.current.set(place.key, element);
                    else itemRefs.current.delete(place.key);
                  }}
                >
                  <Card
                    className={`nearby-facility-card${place.key === selectedKey ? ' is-selected' : ''}`}
                    padding="md"
                  >
                    <div className="nearby-facility-card__heading">
                      {/* 위치가 있는 항목만 이름을 눌러 지도에서 찾을 수 있다. */}
                      <h3>
                        {place.coordinates && onSelectPlace ? (
                          <button
                            aria-pressed={place.key === selectedKey}
                            className="nearby-facility-card__locate"
                            onClick={() => onSelectPlace(place)}
                            title="지도에서 위치 보기"
                            type="button"
                          >
                            {place.name}
                          </button>
                        ) : (
                          place.name
                        )}
                      </h3>
                      <Badge
                        className="nearby-facility-card__badge"
                        variant={badgeVariant(place.kind)}
                      >
                        {kindLabels(place.kinds)}
                      </Badge>
                    </div>
                    {/* 출발 후 거리는 경로를 따라 간 거리, 경로에서는 경로선에서 떨어진 거리다. */}
                    <p>
                      {place.distanceFromStartM !== null
                        ? `출발 후 ${formatDistanceFromStart(place.distanceFromStartM)} · `
                        : ''}
                      경로에서 {formatDistance(place.distanceM)}
                    </p>
                    {place.locationBasis === 'GEOCODE' ? (
                      <p className="nearby-facility-card__notice">
                        주소로 찾은 위치라 실제 위치와 다를 수 있어요.
                      </p>
                    ) : null}
                    <NearbyPlaceDetails place={place} />
                  </Card>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
