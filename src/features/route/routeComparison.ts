import {
  ROUTE_DIFFICULTIES,
  ROUTE_PRIORITIES,
  ROUTE_FACILITIES,
  ROUTE_PLACE_MOCKS,
} from './mocks/route-setup';
import type { RouteSearchPriorityCondition, RouteSearchRequest } from './types/route-search';

const fields = [
  'mountainId',
  'startNodeId',
  'endNodeId',
  'origin',
  'destination',
  'originNode',
  'destinationNode',
  'level',
  'priorities',
  'facilities',
  'candidate',
];

const PRIORITY_CONDITIONS = new Map<string, RouteSearchPriorityCondition>([
  ['distance', 'DIST_FIRST'],
  ['gentle-slope', 'GENTLE_SLOPE'],
]);

export function getPriorityConditionLabel(condition: string) {
  return (
    ROUTE_PRIORITIES.find((item) => PRIORITY_CONDITIONS.get(item.id) === condition)?.label ??
    condition
  );
}

export function readPriorityConditions(value: string | null): RouteSearchPriorityCondition[] {
  const conditions = new Set<RouteSearchPriorityCondition>();

  for (const token of (value ?? '').split(',')) {
    const condition = PRIORITY_CONDITIONS.get(token);
    if (condition) conditions.add(condition);
  }

  return [...conditions];
}

export function routeSelection(params: URLSearchParams, rank: number) {
  const clean = new URLSearchParams();

  for (const key of fields) {
    const value = params.get(key);
    if (value) clean.set(key, value);
  }

  clean.set('candidate', 'rank-' + rank);
  return clean.toString();
}

export function readSelection(raw: string | null) {
  const params = new URLSearchParams(raw ?? '');
  const mountainId = params.get('mountainId');
  const startNodeId = params.get('startNodeId');
  const endNodeId = params.get('endNodeId');
  const rank = Number(/^rank-([1-9][0-9]*)$/.exec(params.get('candidate') ?? '')?.[1]);

  if (
    !mountainId ||
    !startNodeId ||
    !endNodeId ||
    ![mountainId, startNodeId, endNodeId].every((id) => /^[1-9][0-9]{0,18}$/.test(id)) ||
    !Number.isSafeInteger(rank) ||
    rank < 1
  ) {
    return null;
  }

  const place = (key: string, node: string) => {
    const id = params.get(key);
    return (
      ROUTE_PLACE_MOCKS.find((x) => x.id === id)?.name ??
      (id?.startsWith('map:') ? id.slice(4).replace(',', ', ') : '노드 ' + node)
    );
  };

  const labels = (key: string, items: readonly { id: string; label: string }[]) =>
    items
      .filter((x) => params.get(key)?.split(',').includes(x.id))
      .map((x) => x.label)
      .join(', ') || '선택 없음';

  const priorityConditions = readPriorityConditions(params.get('priorities'));
  const request: RouteSearchRequest = priorityConditions.length
    ? { mountainId, startNodeId, endNodeId, priorityConditions }
    : { mountainId, startNodeId, endNodeId };
  const query = routeSelection(params, rank);

  return {
    query,
    rank,
    request,
    start: place('origin', startNodeId),
    end: place('destination', endNodeId),
    level:
      ROUTE_DIFFICULTIES.find((x) => x.id === (params.get('level') ?? 'beginner'))?.label ??
      '정보 없음',
    priorities: labels('priorities', ROUTE_PRIORITIES),
    facilities: labels('facilities', ROUTE_FACILITIES),
    href: '/routes/results?' + query,
  };
}
