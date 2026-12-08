import { Link, useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui';
import { useRouteSearch } from '../hooks/useRouteSearch';
import { toCandidateView } from '../hooks/useRouteSearchResultsState';
import type { readSelection } from '../routeComparison';
import { RouteCandidateCard } from './RouteCandidateCard';
import '../route-results.css';
import './comparison-baseline.css';

export function ComparisonBaseline({
  choice,
}: {
  choice: NonNullable<ReturnType<typeof readSelection>>;
}) {
  const navigate = useNavigate();
  const query = useRouteSearch(choice.request);
  const candidate = query.isSuccess
    ? query.data.candidates.find((item) => item.rank === choice.rank)
    : undefined;

  return (
    <aside className="comparison-baseline" aria-label="첫 번째 코스">
      {candidate ? (
        <RouteCandidateCard
          candidate={toCandidateView(candidate)}
          index={choice.rank - 1}
          selected
          selectionLabel="첫 번째 코스 결과 보기"
          onSelect={() => navigate(choice.href)}
          nearbyCounts={{ stairs: null, facilities: null }}
        />
      ) : (
        <div className="comparison-baseline__status" role={query.isError ? 'alert' : 'status'}>
          <strong>비교 기준 · 첫 번째 코스</strong>
          <p>
            {query.isError
              ? '선택한 코스를 불러오지 못했어요.'
              : query.isSuccess
                ? '선택한 경로 후보가 없습니다.'
                : '선택한 코스를 불러오고 있어요.'}
          </p>
          {query.isError && (
            <Button size="sm" variant="secondary" onClick={() => void query.refetch()}>
              다시 시도
            </Button>
          )}
        </div>
      )}
      <Link
        className="orda-button orda-button--primary comparison-baseline__cancel"
        to={choice.href}
      >
        비교 취소
      </Link>
    </aside>
  );
}
