import { useEffect, useMemo } from 'react';

import GeoJSON from 'ol/format/GeoJSON.js';
import VectorLayer from 'ol/layer/Vector.js';
import VectorSource from 'ol/source/Vector.js';
import Fill from 'ol/style/Fill.js';
import Stroke from 'ol/style/Stroke.js';
import Style from 'ol/style/Style.js';
import Text from 'ol/style/Text.js';

import { API_PROJECTION, MAP_PROJECTION } from '@/lib/projection';

import { readSelection } from '../routeComparison';
import { isValidLineString } from './useRouteCandidateLayer';
import { useRouteSearch } from './useRouteSearch';

// 두 번째 후보와 선택 중인 지점을 구분할 수 있도록 비교 기준은 별도 레이어에 둔다.
const BASELINE_STYLES = [
  new Style({ stroke: new Stroke({ color: '#ffffff', width: 9 }) }),
  new Style({
    stroke: new Stroke({ color: '#7955b5', width: 5, lineDash: [12, 8] }),
    text: new Text({
      text: '첫 번째 코스',
      font: '700 13px Pretendard, sans-serif',
      fill: new Fill({ color: '#7955b5' }),
      backgroundFill: new Fill({ color: '#ffffff' }),
      padding: [4, 7, 4, 7],
      offsetY: -18,
    }),
  }),
];

/** URL에 저장한 첫 번째 후보만 표시한다. 조회 실패·잘못된 선형은 대체하지 않는다. */
export function useComparisonBaselineLayer(raw: string | null) {
  const choice = useMemo(() => readSelection(raw), [raw]);
  const query = useRouteSearch(choice?.request ?? null);
  const candidate = query.isSuccess
    ? query.data.candidates.find((item) => item.rank === choice?.rank)
    : undefined;
  const feature = useMemo(() => {
    if (!candidate || !isValidLineString(candidate)) return null;

    // API EPSG:4326 → 지도 EPSG:3857. 표시와 범위 계산에 같은 변환 결과를 사용한다.
    return (
      new GeoJSON().readFeatures(
        {
          type: 'Feature',
          id: 'comparison-baseline',
          properties: { rank: candidate.rank },
          geometry: candidate.geometry,
        },
        { dataProjection: API_PROJECTION, featureProjection: MAP_PROJECTION },
      )[0] ?? null
    );
  }, [candidate]);
  const extent = useMemo(() => feature?.getGeometry()?.getExtent(), [feature]);
  const { source, layer } = useMemo(() => {
    const source = new VectorSource();
    const layer = new VectorLayer({ source, style: BASELINE_STYLES, zIndex: 5 });
    layer.set('name', 'comparison-baseline');
    return { source, layer };
  }, []);

  useEffect(() => {
    source.clear(true);
    if (feature) source.addFeature(feature);
    return () => source.clear(true);
  }, [source, feature]);

  return { layer, extent };
}
