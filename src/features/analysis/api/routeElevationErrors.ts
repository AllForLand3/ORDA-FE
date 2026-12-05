import { isAxiosError } from 'axios';

import { getApiErrorCode, isNetworkError } from '@/lib/apiError';

interface RouteElevationProblem {
  title: string;
  description: string;
  retryable: boolean;
  kind: 'empty' | 'auth' | 'error';
}

/** 화면 분기는 서버의 오류 코드로 처리한다. */
export function getRouteElevationProblem(error: unknown): RouteElevationProblem {
  const code = getApiErrorCode(error);
  const status = isAxiosError(error) ? error.response?.status : undefined;

  if (code === 'ANALYSIS_NO_VALID_ELEVATION') {
    return {
      title: '고도 데이터가 없어요',
      description: '이 경로에서는 유효한 고도 정보를 확인할 수 없습니다.',
      retryable: false,
      kind: 'empty',
    };
  }

  if (code === 'ANALYSIS_INSUFFICIENT_VALID_SEGMENTS') {
    return {
      title: '고도 자료가 부족해요',
      description: '통계를 계산할 수 있는 연속된 고도 자료가 부족합니다.',
      retryable: false,
      kind: 'empty',
    };
  }

  if (code === 'UNAUTHORIZED' || status === 401) {
    return {
      title: '로그인이 필요해요',
      description: '다시 로그인한 뒤 이용해주세요.',
      retryable: false,
      kind: 'auth',
    };
  }

  if (code === 'FORBIDDEN' || status === 403) {
    return {
      title: '고도 분석을 사용할 수 없어요',
      description: '이 요청을 처리할 권한이 없습니다.',
      retryable: false,
      kind: 'error',
    };
  }

  if (code === 'PAYLOAD_TOO_LARGE') {
    return {
      title: '경로 데이터가 너무 커서 분석할 수 없어요',
      description: '다른 경로 후보를 선택해주세요.',
      retryable: false,
      kind: 'error',
    };
  }

  if (code === 'INVALID_COURSE_GEOMETRY' || code === 'COURSE_OUTSIDE_SERVICE_AREA') {
    return {
      title: '이 경로를 분석할 수 없어요',
      description: '경로 형상이나 서비스 영역을 확인할 수 없습니다. 다시 탐색해주세요.',
      retryable: false,
      kind: 'error',
    };
  }

  if (
    code === 'INVALID_REQUEST' ||
    code === 'ANALYSIS_INVALID_SAMPLE_INTERVAL' ||
    code === 'ANALYSIS_SAMPLE_LIMIT_EXCEEDED'
  ) {
    return {
      title: '분석 조건을 확인해주세요',
      description: '현재 경로 또는 샘플 간격으로 고도 분석을 요청할 수 없습니다.',
      retryable: false,
      kind: 'error',
    };
  }

  if (code === 'MOUNTAIN_NOT_FOUND') {
    return {
      title: '산 정보를 확인할 수 없어요',
      description: '산을 다시 선택한 뒤 경로를 탐색해주세요.',
      retryable: false,
      kind: 'error',
    };
  }

  if (code?.startsWith('DEM_') || code === 'SERVICE_AREA_UNAVAILABLE') {
    return {
      title: '분석 자료를 사용할 수 없어요',
      description: '고도 자료 또는 서비스 영역 설정을 확인해야 합니다.',
      retryable: false,
      kind: 'error',
    };
  }

  if (isNetworkError(error)) {
    return {
      title: '고도 정보를 불러오지 못했어요',
      description: '서버 연결 상태를 확인하고 다시 시도해주세요.',
      retryable: true,
      kind: 'error',
    };
  }

  if (typeof status === 'number' && status >= 400 && status < 500) {
    return {
      title: '고도 정보를 불러오지 못했어요',
      description: '요청을 처리할 수 없습니다. 경로와 분석 조건을 확인해주세요.',
      retryable: status === 408 || status === 429,
      kind: 'error',
    };
  }

  return {
    title: '고도 정보를 불러오지 못했어요',
    description: '잠시 후 다시 시도해주세요.',
    retryable: true,
    kind: 'error',
  };
}
