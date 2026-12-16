import { useMemo, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { createEmpty, extend } from 'ol/extent';
import { useAuth } from '@/features/auth';
import { useCourseQuery, useCourseLayer } from '@/features/course';
import { OpenLayersMap } from '@/features/map';
import {
  isServerCourseId,
  useCourseNearby,
  useTerrainAnalysis,
  terrainAnalysisConfig,
  ElevationProfileChart,
} from '@/features/analysis';
import '@/features/analysis/analysis.css';
import './course-compare.css';

function useComparedCourse(id: string, userId?: string) {
  const detail = useCourseQuery(id);
  const course = detail.isError ? undefined : detail.data?.course;
  const nearby = useCourseNearby(course?.courseId, { revNo: course?.revNo }, userId);
  const terrain = useTerrainAnalysis(
    userId,
    course && terrainAnalysisConfig
      ? { courseId: id, revNo: course.revNo, ...terrainAnalysisConfig }
      : null,
  );
  const result = terrain.phase === 'done' ? terrain.result : null;
  const elevationStatus = !terrainAnalysisConfig
    ? '분석 설정 없음'
    : terrain.phase === 'idle'
      ? '미분석'
      : terrain.phase === 'running'
        ? '분석 중'
        : terrain.phase === 'checking'
          ? '확인 중'
          : terrain.message || '분석 결과 없음';
  const count = (value: number | null | undefined) =>
    nearby.isError
      ? '조회 실패'
      : nearby.isPending
        ? '조회 중'
        : value == null
          ? '자료 없음'
          : value + '곳';
  const meters = (value: number | null | undefined) =>
    value == null ? elevationStatus : value.toLocaleString() + ' m';
  return {
    course,
    result,
    detail,
    values: [
      course ? course.lengthM.toLocaleString() + ' m' : '',
      meters(result?.analysis?.ascentM),
      meters(result?.analysis?.descentM),
      count(nearby.data?.stairs),
      count(nearby.data?.view),
      count(nearby.data?.toilet),
      count(nearby.data?.parking),
    ],
  };
}
const labels = ['거리', '누적 상승', '누적 하강', '계단 지점', '조망 지점', '화장실', '주차장'];
function Comparison({ ids }: { ids: string[] }) {
  const { currentUser } = useAuth();
  const left = useComparedCourse(ids[0], currentUser?.userId);
  const right = useComparedCourse(ids[1], currentUser?.userId);
  const a = useCourseLayer(left.course?.geometry);
  const b = useCourseLayer(right.course?.geometry, '#9d481c', true);
  const map = useMemo(
    () => ({
      layers: [...(a?.layers ?? []), ...(b?.layers ?? [])],
      extent: [a, b].reduce(
        (box, route) => (route ? extend(box, route.extent) : box),
        createEmpty(),
      ),
    }),
    [a, b],
  );
  const ref = useRef<HTMLDivElement>(null);
  const courses = [left, right];
  return (
    <>
      {(a || b) && (
        <div ref={ref} className="compare-map" aria-label="두 코스 경로 지도">
          <OpenLayersMap targetRef={ref} additionalLayers={map.layers} initialExtent={map.extent} />
        </div>
      )}
      <table>
        <caption>주변 지점과 시설은 코스 반경 200 m 기준</caption>
        <thead>
          <tr>
            <th scope="col">비교 항목</th>
            {courses.map((item, i) => (
              <th key={ids[i]} scope="col">
                <span className={'compare-line line-' + i} />
                {item.course?.courseName ?? '코스 ' + (i + 1)}
                {item.detail.isError && (
                  <button onClick={() => void item.detail.refetch()}>조회 실패 · 다시 시도</button>
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {labels.map((label, j) => (
            <tr key={label}>
              <th scope="row">{label}</th>
              {courses.map((item, i) => (
                <td key={ids[i]}>
                  {item.course ? item.values[j] : item.detail.isError ? '조회 실패' : '조회 중'}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {courses.map(
        (item, i) =>
          item.result && (
            <section key={ids[i]}>
              <h2>{item.course?.courseName} 고도 프로파일</h2>
              <ElevationProfileChart samples={item.result.samples} />
            </section>
          ),
      )}
    </>
  );
}
export function CourseComparePage() {
  const [params] = useSearchParams();
  const ids = params.getAll('id');
  const valid =
    ids.length === 2 &&
    ids.every((id) => /^[1-9][0-9]{0,18}$/.test(id) && isServerCourseId(id)) &&
    ids[0] !== ids[1];
  return (
    <main className="course-compare">
      <Link to="/my-courses">← 내 코스</Link>
      <h1>코스 비교</h1>
      {valid ? <Comparison ids={ids} /> : <p>내 코스에서 서로 다른 두 코스를 선택해 주세요.</p>}
    </main>
  );
}
