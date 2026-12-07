import { useEffect, useMemo } from 'react';

import Feature from 'ol/Feature.js';
import Point from 'ol/geom/Point.js';
import VectorLayer from 'ol/layer/Vector.js';
import { fromLonLat } from 'ol/proj.js';
import VectorSource from 'ol/source/Vector.js';
import CircleStyle from 'ol/style/Circle.js';
import Fill from 'ol/style/Fill.js';
import Stroke from 'ol/style/Stroke.js';
import Style from 'ol/style/Style.js';
import Text from 'ol/style/Text.js';

import { MAP_PROJECTION } from '@/lib/projection';

import type { RouteCoordinate, RoutePlace } from '../mocks/route-setup';

const KEY_PLACE_LAYER_Z_INDEX = 9.5;
// EPSG:3857 기준 약 줌 15부터 이름을 표시해 축소 화면의 라벨 겹침을 줄인다.
const LABEL_MAX_RESOLUTION = 6;
const MARKER_COLOR = '#075c47';

function isValidLonLat([longitude, latitude]: RouteCoordinate) {
  return (
    Number.isFinite(longitude) &&
    Number.isFinite(latitude) &&
    longitude >= -180 &&
    longitude <= 180 &&
    latitude >= -90 &&
    latitude <= 90
  );
}

function createKeyPlaceStyle(placeName?: string) {
  return new Style({
    image: new CircleStyle({
      radius: 9,
      fill: new Fill({ color: MARKER_COLOR }),
      stroke: new Stroke({ color: '#ffffff', width: 2.5 }),
    }),
    text: placeName
      ? new Text({
          text: placeName,
          offsetY: -22,
          font: '600 11px Pretendard, sans-serif',
          fill: new Fill({ color: '#123d32' }),
          backgroundFill: new Fill({ color: 'rgba(255, 255, 255, 0.92)' }),
          backgroundStroke: new Stroke({ color: 'rgba(7, 92, 71, 0.2)', width: 1 }),
          padding: [3, 5, 3, 5],
        })
      : undefined,
  });
}

const MARKER_STYLE = createKeyPlaceStyle();
const LABELED_STYLE_BY_NAME = new Map<string, Style>();

function getLabeledStyle(placeName: string) {
  const cached = LABELED_STYLE_BY_NAME.get(placeName);
  if (cached) return cached;

  const style = createKeyPlaceStyle(placeName);
  LABELED_STYLE_BY_NAME.set(placeName, style);
  return style;
}

/** 선택한 산의 출발·도착 후보를 지도에 기본 마커로 표시한다. */
export function useRouteKeyPlaceLayer(
  places: readonly RoutePlace[],
  originPlaceId?: string,
  destinationPlaceId?: string,
) {
  const { layer, source } = useMemo(() => {
    const source = new VectorSource();
    const layer = new VectorLayer({
      source,
      zIndex: KEY_PLACE_LAYER_Z_INDEX,
    });
    layer.set('name', 'route-setup-key-places');
    layer.set('clickable', true);
    return { layer, source };
  }, []);

  useEffect(() => {
    source.clear(true);

    for (const place of places) {
      // 선택 지점은 상위 markerLayer가 출발/도착 이름표와 함께 표시하므로 기본 핀을 겹쳐 그리지 않는다.
      if (place.id === originPlaceId || place.id === destinationPlaceId) continue;
      if (place.source !== 'key-place' || !isValidLonLat(place.coordinates)) continue;

      const feature = new Feature({
        geometry: new Point(fromLonLat([...place.coordinates], MAP_PROJECTION)),
      });
      feature.setId(place.id);
      feature.set('kind', 'route-key-place');
      feature.set('placeName', place.name);
      feature.setStyle((_feature, resolution) =>
        resolution <= LABEL_MAX_RESOLUTION ? getLabeledStyle(place.name) : MARKER_STYLE,
      );
      source.addFeature(feature);
    }

    return () => source.clear(true);
  }, [destinationPlaceId, originPlaceId, places, source]);

  return layer;
}
