/** API 좌표: EPSG:4326, 경도·위도 순서. 지도 좌표를 직접 넣지 않는다. */
export interface CourseGeometry {
  type: 'LineString';
  coordinates: [longitude: number, latitude: number][];
}

export interface CreateCourseRequest {
  mountainId: string;
  courseName: string;
  memo?: string | null;
  createType: 'IMPORT' | 'DRAW';
  geometry: CourseGeometry;
}

/** 누락한 필드는 유지하며, memo의 null/빈 문자열은 메모를 삭제한다. */
export interface UpdateCourseRequest {
  courseName?: string;
  memo?: string | null;
}

export interface CourseDetail {
  courseId: string;
  mountainId: string;
  courseName: string;
  memo: string | null;
  // 조회 DTO는 문자열이다. 생성 요청의 허용 값으로 응답 범위를 추측하지 않는다.
  createType: string;
  revNo: number;
  geometry: CourseGeometry;
  lengthM: number;
  // BE 배포 전 필드 누락도 결측으로 처리한다.
  estimatedSteps?: number | null;
  // 예상 걸음 수 계산에 사용한 한 걸음 길이(m).
  stepLengthM?: number | null;
  // 칼로리 계산에 사용한 예상 이동 시간(분). 사용할 분석이 없으면 null이다.
  estTimeMin?: number | null;
  // 예상 시간 기준 총 에너지 소모량(kcal). 시간이 없으면 null이다.
  estimatedCaloriesKcal?: number | null;
  // 칼로리 계산에 실제 사용한 기준 체중(kg)과 활동 강도(MET).
  calorieWeightKg?: number | null;
  calorieMet?: number | null;
}

export interface CourseSnapshot {
  course: CourseDetail;
  /** 응답 헤더의 강한 ETag 원문. 없으면 수정·삭제 전 상세를 다시 조회한다. */
  etag: string | null;
}

export type CourseLineString = CourseGeometry;
export type CourseDetailResponse = CourseDetail;
