import { useState } from 'react';

import { LOCATION_BASIS_LABELS, VERIFY_STATUS_LABELS } from '../config/nearbyPlaces';
import { useFacilitySource } from '../hooks/useFacilitySource';
import { useSpotEtc } from '../hooks/useSpotEtc';
import type { NearbyPlace } from '../hooks/useCourseNearby';

/** 상세지점은 모두 산림청 등산로 상세지점 자료다. */
const SPOT_PROVIDER = '산림청';
const MERGE_NOTE = '서로 30m 이내로 이어진 같은 종류 지점';

interface NearbyPlaceDetailsProps {
  place: NearbyPlace;
}

/** 조회 상태를 상세 값으로 바꾼다. 값이 없으면 '미제공'으로 둔다. */
function loadedValue(
  query: { isPending: boolean; isError: boolean; data: string | null | undefined },
  enabled: boolean,
): string | null {
  if (!enabled) return null;
  if (query.isPending) return '불러오는 중';
  if (query.isError) return '확인하지 못했어요';
  return query.data ?? '미제공';
}

/**
 * 주변 정보 카드의 상세 펼침.
 * 펼쳤을 때 시설은 시설 상세(I-04)로 출처를, 상세지점은 상세지점 상세(I-03)로 기타 메모를 조회한다.
 * 카드 본문에 이미 있는 분류·거리는 반복하지 않는다.
 */
export function NearbyPlaceDetails({ place }: NearbyPlaceDetailsProps) {
  const [open, setOpen] = useState(false);
  const isSpot = place.spotIds.length > 0;
  const source = useFacilitySource(place.facilityId, open);
  const etc = useSpotEtc(place.spotIds, open);

  const rows = [
    // 상세지점은 주소가 없고 원본 메모가 있어 항목이 다르다.
    ...(isSpot
      ? [
          {
            label: '묶은 지점',
            value: place.spotIds.length > 1 ? `${place.spotIds.length}곳 (${MERGE_NOTE})` : null,
          },
          { label: '원본 메모', value: place.memo ?? '미제공' },
          { label: '기타 메모', value: loadedValue(etc, open) },
        ]
      : [{ label: '주소', value: place.address ?? '미제공' }]),
    {
      label: '위치 기준',
      value: place.locationBasis
        ? (LOCATION_BASIS_LABELS[place.locationBasis] ?? place.locationBasis)
        : null,
    },
    {
      label: '검수 상태',
      value: place.verifyStatus
        ? (VERIFY_STATUS_LABELS[place.verifyStatus] ?? place.verifyStatus)
        : null,
    },
    { label: '출처', value: isSpot ? SPOT_PROVIDER : loadedValue(source, open) },
  ].filter((row): row is { label: string; value: string } => row.value !== null);

  return (
    <details onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>상세 보기</summary>
      <dl>
        {rows.map((item) => (
          <div key={item.label}>
            <dt>{item.label}</dt>
            <dd>{item.value}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}
