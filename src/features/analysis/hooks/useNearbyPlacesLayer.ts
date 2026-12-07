import { useEffect, useMemo } from 'react';

import Feature from 'ol/Feature.js';
import type { FeatureLike } from 'ol/Feature.js';
import Point from 'ol/geom/Point.js';
import LayerGroup from 'ol/layer/Group.js';
import VectorLayer from 'ol/layer/Vector.js';
import { transform } from 'ol/proj.js';
import Cluster from 'ol/source/Cluster.js';
import VectorSource from 'ol/source/Vector.js';
import CircleStyle from 'ol/style/Circle.js';
import Fill from 'ol/style/Fill.js';
import Icon from 'ol/style/Icon.js';
import Stroke from 'ol/style/Stroke.js';
import Style from 'ol/style/Style.js';
import Text from 'ol/style/Text.js';

import dangerIcon from '@/assets/course/course-danger.svg';
import helipadIcon from '@/assets/course/course-helipad.svg';
import parkingIcon from '@/assets/course/course-parking.svg';
import ropeIcon from '@/assets/course/course-rope.svg';
import shelterIcon from '@/assets/course/course-shelter.svg';
import stairsIcon from '@/assets/course/course-stairs.svg';
import steepIcon from '@/assets/course/course-steep.svg';
import summitIcon from '@/assets/course/course-summit.svg';
import toiletIcon from '@/assets/course/course-toilet.svg';
import viewIcon from '@/assets/course/course-view.svg';
import waterIcon from '@/assets/course/course-water.svg';
import { API_PROJECTION, MAP_PROJECTION } from '@/lib/projection';

import { ALL_NEARBY_FILTER, CAUTION_KINDS, matchesNearbyFilter } from '../config/nearbyPlaces';
import type { NearbyFilter } from '../config/nearbyPlaces';
import type { NearbyPlace, NearbyPlaceKind } from './useCourseNearby';

const NO_PLACES: readonly NearbyPlace[] = [];

/** 주의 구간(계단·급경사·로프·위험) 마커 테두리. 선택 색(#e4573d)과 구분되는 주황이다. */
const CAUTION_STROKE = '#d98a1c';
const DEFAULT_STROKE = '#3d7fbf';
const SELECTED_STROKE = '#e4573d';

function iconStyle(src: string): Style {
  return new Style({ image: new Icon({ src, width: 16, height: 16 }) });
}

const ICON_STYLES: Record<NearbyPlaceKind, Style> = {
  TOILET: iconStyle(toiletIcon),
  PARKING: iconStyle(parkingIcon),
  SHELTER: iconStyle(shelterIcon),
  STAIR: iconStyle(stairsIcon),
  PEAK: iconStyle(summitIcon),
  WATER: iconStyle(waterIcon),
  VIEW: iconStyle(viewIcon),
  HELIPAD: iconStyle(helipadIcon),
  STEEP: iconStyle(steepIcon),
  ROPE: iconStyle(ropeIcon),
  DANGER: iconStyle(dangerIcon),
};

/** 이 화면 거리(px) 안에 모여 겹치는 마커는 숫자 묶음으로 합친다. 마커 지름(26px)보다 조금 넓다. */
const CLUSTER_DISTANCE_PX = 30;
/**
 * 이 확대 수준을 넘으면 묶지 않고 낱개로 그린다. 목록·묶음 선택 시 확대 수준(17)보다 낮아야
 * 묶음을 눌렀을 때 항상 풀린다.
 */
const UNCLUSTER_ZOOM = 16.5;
/** 묶음 Feature ID 앞에 붙인다. 뒤에는 묶음의 대표 항목 key가 온다. */
const CLUSTER_ID_PREFIX = 'nearby-cluster:';

/** 지도 클릭으로 받은 Feature ID를 목록 항목 key와 묶음 여부로 나눈다. */
export function parseNearbyFeatureId(featureId: string): { placeKey: string; isCluster: boolean } {
  return featureId.startsWith(CLUSTER_ID_PREFIX)
    ? { placeKey: featureId.slice(CLUSTER_ID_PREFIX.length), isCluster: true }
    : { placeKey: featureId, isCluster: false };
}

const styleCache = new Map<string, Style[]>();

function cachedStyles(key: string, create: () => Style[]): Style[] {
  const cached = styleCache.get(key);
  if (cached) return cached;
  const styles = create();
  styleCache.set(key, styles);
  return styles;
}

/**
 * 흰 원 위에 항목 대표 종류 아이콘을 올린다. 주의 태그가 하나라도 있으면 테두리 색을 달리하고,
 * 선택한 항목은 테두리를 강조하고 다른 항목보다 위에 그린다.
 */
function placeStyles(kind: NearbyPlaceKind, caution: boolean, selected: boolean): Style[] {
  return cachedStyles(`place|${kind}|${caution}|${selected}`, () => {
    const zIndex = selected ? 20 : 10;
    const kindStyle = ICON_STYLES[kind].clone();
    kindStyle.setZIndex(zIndex + 1);
    const stroke = selected ? SELECTED_STROKE : caution ? CAUTION_STROKE : DEFAULT_STROKE;
    return [
      new Style({
        image: new CircleStyle({
          radius: selected ? 16 : 13,
          fill: new Fill({ color: '#ffffff' }),
          stroke: new Stroke({ color: stroke, width: selected ? 3 : 2 }),
        }),
        zIndex,
      }),
      kindStyle,
    ];
  });
}

/** 여러 항목을 합친 묶음은 개수를 쓴다. 선택한 항목이 들어 있으면 선택 색으로 테두리를 그린다. */
function clusterStyles(count: number, caution: boolean, selected: boolean): Style[] {
  return cachedStyles(`cluster|${count}|${caution}|${selected}`, () => [
    new Style({
      image: new CircleStyle({
        radius: selected ? 17 : 15,
        fill: new Fill({ color: '#ffffff' }),
        stroke: new Stroke({
          color: selected ? SELECTED_STROKE : caution ? CAUTION_STROKE : DEFAULT_STROKE,
          width: selected ? 3 : 2,
        }),
      }),
      text: new Text({
        text: String(count),
        font: '700 13px sans-serif',
        fill: new Fill({ color: '#26332e' }),
      }),
      zIndex: selected ? 20 : 15,
    }),
  ]);
}

function membersOf(feature: FeatureLike): FeatureLike[] {
  const members: unknown = feature.get('features');
  return Array.isArray(members) ? (members as FeatureLike[]) : [feature];
}

/** 묶음 대표 항목. 경로에서 가장 가까운 항목이며, 목록 순서와 같게 key로 동률을 가른다. */
function representative(members: FeatureLike[]): FeatureLike {
  return members.reduce((best, member) => {
    const diff = Number(member.get('distanceM')) - Number(best.get('distanceM'));
    return diff < 0 || (diff === 0 && String(member.getId()) < String(best.getId()))
      ? member
      : best;
  });
}

/**
 * 주변 정보 목록(시설·상세지점)의 위치를 지도에 표시하는 레이어. 레이어 객체는 한 번만 만들고 Feature만 바꾼다.
 * 멀리서 볼 때(UNCLUSTER_ZOOM 이하) 가까이 모인 마커는 숫자 묶음 레이어로 합치고,
 * 그보다 확대하면 같은 Feature를 낱개 레이어로 그린다.
 * 낱개 Feature ID는 목록 항목 key이고, 묶음 ID는 대표 항목 key에 묶음 표시를 붙인 값이다(parseNearbyFeatureId).
 * 위치가 없는 항목은 그리지 않는다.
 */
export function useNearbyPlacesLayer(
  places: readonly NearbyPlace[] | undefined,
  selectedKey: string | null = null,
  filter: NearbyFilter = ALL_NEARBY_FILTER,
) {
  const { group, layers, source } = useMemo(() => {
    const source = new VectorSource<Feature<Point>>();
    const clusters = new Cluster({
      source,
      distance: CLUSTER_DISTANCE_PX,
      createCluster: (point, features) => {
        const cluster = new Feature({ geometry: point, features });
        const lead = representative(features);
        cluster.setId(
          features.length === 1 ? lead.getId() : `${CLUSTER_ID_PREFIX}${String(lead.getId())}`,
        );
        return cluster;
      },
    });
    const clusterLayer = new VectorLayer({ source: clusters, maxZoom: UNCLUSTER_ZOOM });
    const placeLayer = new VectorLayer({ source, minZoom: UNCLUSTER_ZOOM });
    const layers = [clusterLayer, placeLayer];
    // 지도 클릭은 실제 Feature를 가진 하위 레이어 기준으로 판단한다.
    layers.forEach((layer) => layer.set('clickable', true));
    const group = new LayerGroup({ layers });
    group.set('name', 'nearby-places');
    return { group, layers, source };
  }, []);
  // 목록과 같은 분류 필터를 적용해 목록에 보이는 항목만 지도에 그린다.
  const visiblePlaces = useMemo(
    () => (places ?? NO_PLACES).filter((place) => matchesNearbyFilter(place, filter)),
    [places, filter],
  );

  useEffect(() => {
    source.clear(true);
    // 좌표 변환은 여기서 한 번만 한다: API EPSG:4326 [경도, 위도] → 지도 EPSG:3857.
    const features = visiblePlaces.flatMap((place) => {
      if (!place.coordinates) return [];
      const feature = new Feature({
        geometry: new Point(transform(place.coordinates, API_PROJECTION, MAP_PROJECTION)),
        name: place.name,
        kind: place.kind,
        caution: place.kinds.some((kind) => CAUTION_KINDS.has(kind)),
        distanceM: place.distanceM,
      });
      feature.setId(place.key);
      return [feature];
    });
    source.addFeatures(features);

    return () => source.clear(true);
  }, [source, visiblePlaces]);

  useEffect(() => {
    const style = (feature: FeatureLike) => {
      const members = membersOf(feature);
      const selected = members.some((member) => member.getId() === selectedKey);
      if (members.length === 1) {
        const [member] = members;
        return placeStyles(
          member.get('kind') as NearbyPlaceKind,
          member.get('caution') === true,
          selected,
        );
      }
      const caution = members.every((member) => member.get('caution') === true);
      return clusterStyles(members.length, caution, selected);
    };
    layers.forEach((layer) => layer.setStyle(style));
  }, [layers, selectedKey]);

  return group;
}
