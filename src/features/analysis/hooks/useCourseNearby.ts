import { useQuery } from '@tanstack/react-query';
import axios from 'axios';
import { useAccessToken } from '@/shared/hooks/useAccessToken';

import { getCourseFacilities, getCourseSpots } from '../api/nearby';
import type { GeoJsonPosition } from '@/shared/types/geojson';

import type {
  CourseNearbyParams,
  LocationBasis,
  NearbyFacilitiesGroup,
  NearbySpotsGroup,
  PointGeometry,
  VerifyStatus,
} from '../types/nearby';
import { KIND_PRIORITY, NEARBY_KIND_LABELS, SPOT_TAG_KINDS } from '../config/nearbyPlaces';
import type { NearbyPlaceKind } from '../config/nearbyPlaces';

export type { NearbyPlaceKind } from '../config/nearbyPlaces';

/** 주변 조회 기본 반경(m). BE 기본값과 같다. */
export const DEFAULT_NEARBY_RADIUS_M = 200;

/**
 * 주변 정보 탭에 표시하는 항목. 화장실·주차장(시설)과 산림청 상세지점(쉼터·계단·급경사 등)을 함께 보여 준다.
 * 상세지점 하나에 태그가 여러 개면 항목은 하나이고, kinds에 모든 종류를 담는다.
 * 서로 가까운 같은 종류 상세지점(예: 계단 시작·중간·끝)은 항목 하나로 묶고 spotIds에 모두 담는다.
 */
export interface NearbyPlace {
  key: string;
  /** 아이콘·이름에 쓰는 대표 종류. */
  kind: NearbyPlaceKind;
  /** 분류 필터에 쓰는 모든 종류. 대표 종류가 첫 번째다. */
  kinds: readonly NearbyPlaceKind[];
  /** 화장실·주차장의 BE 시설 ID. 상세지점은 null이다. */
  facilityId: string | null;
  /** 대표 상세지점 ID. 시설은 null이다. */
  spotId: string | null;
  /** 이 항목으로 묶은 상세지점 ID 전체. 대표 지점이 첫 번째이고, 시설은 빈 배열이다. */
  spotIds: readonly string[];
  name: string;
  address: string | null;
  /** 산림청 상세지점 원본 메모. 묶은 지점의 메모를 모두 잇는다. 시설은 null이다. */
  memo: string | null;
  /** 경로선에서 떨어진 거리(m). 묶은 지점 중 가장 가까운 값이다. */
  distanceM: number;
  /** 출발점에서 경로를 따라 간 거리(m). 묶은 지점 중 가장 앞선 값이다. 이전 서버 응답이거나 값이 잘못되면 null이다. */
  distanceFromStartM: number | null;
  /** 시설 위치 기준. 상세지점은 null이다. */
  locationBasis: LocationBasis | null;
  verifyStatus: VerifyStatus | null;
  /** EPSG:4326 [경도, 위도]. 위치가 없거나 잘못되면 null이며 지도에 표시하지 않는다. */
  coordinates: GeoJsonPosition | null;
}

/** 개수는 해당 자료가 없으면(dataAvailable=false) 0이 아니라 null이다. */
export interface CourseNearbySummary {
  radiusM: number;
  view: number | null;
  stairs: number | null;
  toilet: number | null;
  parking: number | null;
  shelter: number | null;
  /** 피그마 기준 주변 시설 수 = 화장실 + 주차장 + 쉼터. 하나라도 자료가 없으면 null */
  facilities: number | null;
  facilityDataAvailable: boolean;
  spotDataAvailable: boolean;
  places: NearbyPlace[];
}

export const nearbyQueryKeys = {
  course: (
    courseId: string,
    params: CourseNearbyParams,
    userId: string | undefined,
    token: string | null,
  ) =>
    ['analysis', 'course-nearby', userId, token, courseId, params.revNo, params.radiusM] as const,
};

/** BE 코스 ID(양의 정수 문자열)인지 확인한다. 예시 코스 ID는 조회하지 않는다. */
export function isServerCourseId(courseId: string | null | undefined): courseId is string {
  return (
    typeof courseId === 'string' &&
    /^\d+$/.test(courseId) &&
    BigInt(courseId) > 0n &&
    BigInt(courseId) <= 9223372036854775807n
  );
}

/** 지도 투영(EPSG:3857)이 표현할 수 있는 위도 범위. useCourseLayer와 같은 기준이다. */
const MAX_MAP_LATITUDE = 85.0511287798066;

/** 응답 Point 좌표가 지도에 그릴 수 있는 [경도, 위도]일 때만 반환한다. 결측을 임의 위치로 채우지 않는다. */
function lonLat(geometry: PointGeometry | null | undefined): GeoJsonPosition | null {
  if (geometry?.type !== 'Point' || !Array.isArray(geometry.coordinates)) return null;
  const [longitude, latitude] = geometry.coordinates;
  return Number.isFinite(longitude) &&
    Number.isFinite(latitude) &&
    Math.abs(longitude) <= 180 &&
    Math.abs(latitude) <= MAX_MAP_LATITUDE
    ? [longitude, latitude]
    : null;
}

/** 0 이상의 유한한 거리만 쓴다. 값이 없거나 잘못되면 임의 값으로 채우지 않고 null로 둔다. */
function meters(value: number | null | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}

/** 상세지점 태그를 화면 종류로 바꾸고 대표 종류가 앞에 오도록 정렬한다. 쓰지 않는 태그는 버린다. */
function spotKinds(tags: readonly string[]): NearbyPlaceKind[] {
  const kinds = new Set(tags.map((tag) => SPOT_TAG_KINDS.get(tag)));
  return KIND_PRIORITY.filter((kind) => kinds.has(kind));
}

/** 같은 종류 상세지점을 하나로 묶는 최대 간격(m). 계단처럼 한 시설을 여러 점으로 찍은 자료를 정리한다. */
const MERGE_DISTANCE_M = 30;
const EARTH_RADIUS_M = 6371008.8;

/** 두 [경도, 위도] 사이의 지표 거리(m). 수십 m 비교용이라 평면 근사로 충분하다. */
function groundDistanceM(a: GeoJsonPosition, b: GeoJsonPosition): number {
  const radian = Math.PI / 180;
  const x = (b[0] - a[0]) * radian * Math.cos(((a[1] + b[1]) / 2) * radian);
  const y = (b[1] - a[1]) * radian;
  return Math.hypot(x, y) * EARTH_RADIUS_M;
}

function byRouteDistance(a: NearbyPlace, b: NearbyPlace): number {
  return a.distanceM - b.distanceM || a.key.localeCompare(b.key);
}

/** 묶은 지점들을 항목 하나로 합친다. 대표 지점은 경로에서 가장 가까운 지점이다. */
function mergedSpot(members: NearbyPlace[]): NearbyPlace {
  const [representative] = [...members].sort(byRouteDistance);
  const ordered = [representative, ...members.filter((member) => member !== representative)];
  const memos = [...new Set(ordered.flatMap((member) => (member.memo ? [member.memo] : [])))];
  const fromStart = ordered.flatMap((member) =>
    member.distanceFromStartM === null ? [] : [member.distanceFromStartM],
  );
  return {
    ...representative,
    // key는 응답 순서와 상관없이 같은 지점 묶음이면 같도록 ID를 정렬해 만든다.
    key: `spots-${ordered
      .map((member) => String(member.spotId))
      .sort()
      .join('-')}`,
    kinds: KIND_PRIORITY.filter((kind) => ordered.some((member) => member.kinds.includes(kind))),
    spotIds: ordered.flatMap((member) => member.spotIds),
    name: `${NEARBY_KIND_LABELS[representative.kind]} ${ordered.length}곳`,
    memo: memos.length > 0 ? memos.join(' / ') : null,
    distanceFromStartM: fromStart.length > 0 ? Math.min(...fromStart) : null,
    verifyStatus: mergedVerifyStatus(ordered),
  };
}

/** 묶음의 검수 상태는 가장 낮은 상태를 쓴다(거부 > 검수 전 > 확인 불가 > 검수 완료). */
function mergedVerifyStatus(members: NearbyPlace[]): NearbyPlace['verifyStatus'] {
  const statuses = members.map((member) => member.verifyStatus);
  if (statuses.includes('REJECTED')) return 'REJECTED';
  if (statuses.includes('UNVERIFIED')) return 'UNVERIFIED';
  return statuses.every((status) => status === 'VERIFIED') ? 'VERIFIED' : null;
}

/**
 * 대표 종류가 같고 서로 MERGE_DISTANCE_M 이내로 이어지는 상세지점을 하나로 묶는다.
 * 위치가 없는 지점은 거리를 잴 수 없어 묶지 않는다.
 */
function mergeNearbySpots(spots: NearbyPlace[]): NearbyPlace[] {
  const parent = spots.map((_, index) => index);
  const root = (index: number): number => {
    while (parent[index] !== index) {
      parent[index] = parent[parent[index]];
      index = parent[index];
    }
    return index;
  };
  spots.forEach((a, i) => {
    for (let j = i + 1; j < spots.length; j++) {
      const b = spots[j];
      if (
        a.kind === b.kind &&
        a.coordinates &&
        b.coordinates &&
        groundDistanceM(a.coordinates, b.coordinates) <= MERGE_DISTANCE_M
      ) {
        parent[root(j)] = root(i);
      }
    }
  });

  const groups = new Map<number, NearbyPlace[]>();
  spots.forEach((spot, index) => {
    const members = groups.get(root(index)) ?? [];
    members.push(spot);
    groups.set(root(index), members);
  });
  return [...groups.values()].map((members) =>
    members.length === 1 ? members[0] : mergedSpot(members),
  );
}

/** 상세지점·시설 조회 결과를 화면용 요약으로 정리한다. 코스(I-01·I-02)와 경로 후보 조회가 함께 쓴다. */
export function toNearbySummary(
  radiusM: number,
  spots: NearbySpotsGroup,
  facilities: NearbyFacilitiesGroup,
): CourseNearbySummary {
  // 자료가 있는데 키가 없으면 0곳, 자료 자체가 없으면 결측(null)으로 둔다.
  const toilet = facilities.dataAvailable ? (facilities.counts.TOILET ?? 0) : null;
  const parking = facilities.dataAvailable ? (facilities.counts.PARKING ?? 0) : null;
  const shelter = spots.dataAvailable ? (spots.counts.REST ?? 0) : null;

  const facilityPlaces: NearbyPlace[] = (facilities.dataAvailable ? facilities.items : []).map(
    (item) => ({
      key: `facility-${item.facilityId}`,
      kind: item.type,
      kinds: [item.type],
      facilityId: item.facilityId,
      spotId: null,
      spotIds: [],
      name: item.name ?? (item.type === 'TOILET' ? '이름 없는 화장실' : '이름 없는 주차장'),
      address: item.address,
      memo: null,
      distanceM: item.distanceM,
      distanceFromStartM: meters(item.distanceFromStartM),
      locationBasis: item.locationBasis ?? null,
      verifyStatus: item.verifyStatus ?? null,
      coordinates: lonLat(item.geometry),
    }),
  );
  // 산림청 지점은 이름이 없어 원본 분류명(예: 벤치)을 이름으로 쓰고 메모는 상세에 둔다.
  // 원본 분류 '기타'는 이름으로 의미가 없으므로 대표 종류명(예: 계단)으로 표시한다.
  const spotPlaces: NearbyPlace[] = (spots.dataAvailable ? spots.items : []).flatMap((item) => {
    const kinds = spotKinds(item.tags.map((tag) => tag.tag));
    if (kinds.length === 0) return [];
    return [
      {
        key: `spot-${item.spotId}`,
        kind: kinds[0],
        kinds,
        facilityId: null,
        spotId: item.spotId,
        spotIds: [item.spotId],
        name:
          item.sourceClass && item.sourceClass !== '기타'
            ? item.sourceClass
            : NEARBY_KIND_LABELS[kinds[0]],
        address: null,
        memo: item.detail,
        distanceM: item.distanceM,
        distanceFromStartM: meters(item.distanceFromStartM),
        locationBasis: null,
        verifyStatus: item.verifyStatus ?? null,
        coordinates: lonLat(item.geometry),
      },
    ];
  });
  const places = [...facilityPlaces, ...mergeNearbySpots(spotPlaces)].sort(byRouteDistance);

  return {
    radiusM,
    view: spots.dataAvailable ? (spots.counts.VIEW ?? 0) : null,
    stairs: spots.dataAvailable ? (spots.counts.STAIR ?? 0) : null,
    toilet,
    parking,
    shelter,
    facilities:
      toilet === null || parking === null || shelter === null ? null : toilet + parking + shelter,
    facilityDataAvailable: facilities.dataAvailable,
    spotDataAvailable: spots.dataAvailable,
    places,
  };
}

/** 코스 주변 상세지점(I-01)·시설(I-02)을 함께 조회해 화면용 요약으로 정리한다. */
export function useCourseNearby(
  courseId: string | null | undefined,
  params: CourseNearbyParams = {},
  userId?: string,
) {
  const token = useAccessToken();
  const requestParams = { revNo: params.revNo, radiusM: params.radiusM ?? DEFAULT_NEARBY_RADIUS_M };
  const enabled = Boolean(
    userId &&
    token &&
    isServerCourseId(courseId) &&
    Number.isInteger(requestParams.revNo) &&
    (requestParams.revNo ?? 0) > 0 &&
    Number.isInteger(requestParams.radiusM) &&
    requestParams.radiusM >= 1 &&
    requestParams.radiusM <= 500,
  );

  return useQuery({
    queryKey: nearbyQueryKeys.course(enabled ? (courseId ?? '') : '', requestParams, userId, token),
    queryFn: async ({ signal }) => {
      if (!isServerCourseId(courseId)) {
        throw new Error('조회할 수 없는 코스 ID입니다.');
      }
      const [spots, facilities] = await Promise.all([
        getCourseSpots(courseId, requestParams, signal),
        getCourseFacilities(courseId, requestParams, signal),
      ]);
      if (
        [spots, facilities].some(
          (response) =>
            response.courseId !== courseId ||
            response.revNo !== requestParams.revNo ||
            response.radiusM !== requestParams.radiusM,
        )
      ) {
        throw new Error('주변 정보의 응답 조건이 요청과 일치하지 않습니다.');
      }
      return toNearbySummary(facilities.radiusM, spots, facilities);
    },
    enabled,
    staleTime: 60 * 1000,
    gcTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
    retry: retryNearby,
  });
}

/** 400·404·409 같은 요청 오류는 다시 보내도 결과가 같으므로 재시도하지 않는다. */
export function retryNearby(failureCount: number, error: Error): boolean {
  return (
    !(axios.isAxiosError(error) && error.response && error.response.status < 500) &&
    failureCount < 1
  );
}
