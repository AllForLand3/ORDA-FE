import { Link } from 'react-router-dom';

import bookmarkIcon from '@/assets/route/bookmark-navigation.svg';
import mountainIcon from '@/assets/route/mountain-navigation.svg';
import routeIcon from '@/assets/route/route-navigation.svg';

// routeHref: [맞춤 경로] 탭 이동 위치. 탐색 결과에서는 현재 결과를, 예시 화면에서는 코스 탐색 설정을 연다.
export function RouteResultsNavigation({ routeHref = '/routes/results' }: { routeHref?: string }) {
  return (
    <div className="route-results-navigation">
      <Link to="/mountains">
        <img alt="" aria-hidden="true" src={mountainIcon} />
        <span>산 탐색</span>
      </Link>

      <Link aria-current="page" className="is-active" to={routeHref}>
        <img alt="" aria-hidden="true" src={routeIcon} />
        <span>맞춤 경로</span>
      </Link>

      <Link to="/my-courses">
        <img alt="" aria-hidden="true" src={bookmarkIcon} />
        <span>내 코스</span>
      </Link>
    </div>
  );
}
