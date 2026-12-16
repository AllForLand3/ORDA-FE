import { useRef, useState, type FormEvent } from 'react';
import axios from 'axios';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, useLocation } from 'react-router-dom';

import { Button, Dialog, TextField } from '@/components/ui';
import { useAccessToken } from '@/shared/hooks/useAccessToken';
import type { ApiErrorResponse } from '@/shared/types/api';

import { createCourse } from '../api/course';
import { courseQueryKeys } from '../hooks/useCourseQuery';
import { useCourseSessionGuard } from '../hooks/useCourseSessionGuard';
import type { CourseGeometry } from '../types/course';

interface SaveRouteCandidateActionProps {
  mountainId: string;
  geometry: CourseGeometry;
  suggestedName: string;
}

function saveErrorMessage(error: unknown) {
  if (!axios.isAxiosError<ApiErrorResponse>(error)) {
    return '코스를 저장하지 못했습니다. 잠시 후 다시 시도해주세요.';
  }

  const code = error.response?.data?.code;
  switch (code) {
    case 'COURSE_OUTSIDE_SERVICE_AREA':
      return '경로가 산의 서비스 영역을 벗어나 저장할 수 없습니다.';
    case 'INVALID_COURSE_GEOMETRY':
      return '경로 형상을 처리할 수 없어 저장하지 못했습니다.';
    case 'MOUNTAIN_NOT_FOUND':
      return '산 정보를 확인할 수 없어 저장하지 못했습니다. 다시 탐색해주세요.';
    case 'COURSE_AREA_UNAVAILABLE':
      return '산의 서비스 영역을 확인할 수 없습니다. 잠시 후 다시 시도해주세요.';
    case 'UNAUTHORIZED':
      return '로그인 정보가 만료되었습니다. 다시 로그인해주세요.';
    default:
      return error.response
        ? '코스를 저장하지 못했습니다. 입력을 확인하고 다시 시도해주세요.'
        : '서버에 연결할 수 없습니다. 연결 상태를 확인한 뒤 다시 시도해주세요.';
  }
}

export function SaveRouteCandidateAction({
  mountainId,
  geometry,
  suggestedName,
}: SaveRouteCandidateActionProps) {
  const accessToken = useAccessToken();
  const isCurrentSession = useCourseSessionGuard(accessToken);
  const queryClient = useQueryClient();
  const location = useLocation();
  const busy = useRef(false);
  const mutation = useMutation({ mutationFn: createCourse, retry: false });
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(suggestedName);
  const [submitted, setSubmitted] = useState(false);
  const [failure, setFailure] = useState('');
  const [saved, setSaved] = useState(false);

  const trimmedName = name.trim();
  const nameError =
    !trimmedName && submitted
      ? '코스 이름을 입력해주세요.'
      : [...trimmedName].length > 100
        ? '코스 이름은 100자 이내로 입력해주세요.'
        : undefined;

  function openDialog() {
    setName(suggestedName);
    setSubmitted(false);
    setFailure('');
    setOpen(true);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitted(true);
    if (busy.current || mutation.isPending || !trimmedName || [...trimmedName].length > 100) return;
    if (!isCurrentSession()) {
      setFailure('로그인 정보를 확인할 수 없습니다. 다시 로그인해주세요.');
      return;
    }

    busy.current = true;
    setFailure('');
    try {
      const saved = await mutation.mutateAsync({
        mountainId,
        courseName: trimmedName,
        createType: 'DRAW',
        geometry,
      });
      if (!isCurrentSession()) return;

      queryClient.setQueryData(courseQueryKeys.detail(saved.course.courseId, accessToken), saved);
      void queryClient.invalidateQueries({ queryKey: ['courses', 'list', accessToken] });
      setSaved(true);
      setOpen(false);
    } catch (error) {
      if (!isCurrentSession()) return;
      setFailure(saveErrorMessage(error));
    } finally {
      busy.current = false;
    }
  }

  if (!accessToken) {
    const redirect = `${location.pathname}${location.search}`;
    return (
      <Link
        className="orda-button orda-button--secondary route-results-actions__save"
        to={`/login?redirect=${encodeURIComponent(redirect)}`}
      >
        로그인 후 저장
      </Link>
    );
  }

  if (saved) {
    return (
      <Button className="route-results-actions__save" disabled variant="secondary">
        저장 완료
      </Button>
    );
  }

  return (
    <>
      <Button className="route-results-actions__save" onClick={openDialog} variant="secondary">
        내 코스로 저장
      </Button>
      <Dialog
        className="route-save-course-dialog"
        open={open}
        onOpenChange={(nextOpen) => {
          if (!mutation.isPending) setOpen(nextOpen);
        }}
        title="내 코스로 저장"
        description="선택한 경로를 코스 목록에 저장합니다."
        footer={
          <>
            <Button
              disabled={mutation.isPending}
              onClick={() => setOpen(false)}
              variant="secondary"
            >
              취소
            </Button>
            <Button disabled={mutation.isPending} form="save-route-course-form" type="submit">
              {mutation.isPending ? '저장 중…' : '저장'}
            </Button>
          </>
        }
      >
        <form
          className="route-save-course-action__form"
          id="save-route-course-form"
          noValidate
          onSubmit={(event) => void save(event)}
        >
          <TextField
            autoFocus
            label="코스 이름"
            value={name}
            maxLength={100}
            required
            disabled={mutation.isPending}
            error={nameError}
            helperText={`${[...name].length} / 100자`}
            onChange={(event) => setName(event.target.value)}
          />
          {failure ? <p role="alert">{failure}</p> : null}
        </form>
      </Dialog>
    </>
  );
}
