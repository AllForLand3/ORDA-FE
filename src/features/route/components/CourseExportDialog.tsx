import { isAxiosError, isCancel } from 'axios';
import { useEffect, useRef, useState } from 'react';

import { Button, Dialog } from '@/components/ui';

import '../course-export.css';

interface CourseExportDialogProps {
  onExport: (signal: AbortSignal) => Promise<{ blob: Blob; filename: string }>;
  onOpenChange: (open: boolean) => void;
}

interface ExportError {
  message: string;
  canRetry: boolean;
}

async function getExportError(error: unknown): Promise<ExportError> {
  if (isAxiosError<Blob>(error)) {
    const response = error.response;
    if (!response) {
      return { message: '연결 상태를 확인한 뒤 다시 시도해주세요.', canRetry: true };
    }

    let code: unknown;
    if (response.data instanceof Blob) {
      try {
        const body: { code?: unknown } | null = JSON.parse(await response.data.text());
        code = body?.code;
      } catch {
        // 프록시가 JSON 오류 본문을 제공하지 않을 수 있다.
      }
    }

    switch (code) {
      case 'COURSE_NOT_FOUND':
      case 'RESOURCE_NOT_FOUND':
        return { message: '코스를 찾을 수 없어요. 내 코스 목록을 확인해주세요.', canRetry: true };
      case 'UNAUTHORIZED':
        return { message: '로그인 후 다시 시도해주세요.', canRetry: false };
      case 'FORBIDDEN':
        return { message: '이 코스를 다운로드할 권한이 없어요.', canRetry: false };
    }
    if (response.status === 403) {
      return { message: '이 코스를 다운로드할 권한이 없어요.', canRetry: false };
    }
    if (response.status === 401) {
      return { message: '로그인 후 다시 시도해주세요.', canRetry: false };
    }
  }
  return { message: '코스 파일을 다운로드하지 못했어요. 다시 시도해주세요.', canRetry: true };
}

export function CourseExportDialog({ onExport, onOpenChange }: CourseExportDialogProps) {
  const request = useRef<AbortController | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ExportError | null>(null);

  useEffect(() => () => request.current?.abort(), []);

  async function startDownload() {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setPending(true);
    setError(null);
    try {
      const file = await onExport(controller.signal);
      if (controller.signal.aborted) return;

      const url = URL.createObjectURL(file.blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = file.filename;
      try {
        document.body.append(link);
        link.click();
      } finally {
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
      onOpenChange(false);
    } catch (error) {
      if (!controller.signal.aborted && !isCancel(error)) {
        const failure = await getExportError(error);
        if (!controller.signal.aborted) setError(failure);
      }
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setPending(false);
    }
  }

  function changeOpen(open: boolean) {
    if (!open) request.current?.abort();
    onOpenChange(open);
  }

  return (
    <div className="course-export-overlay">
      <Dialog
        footer={
          <>
            <Button
              disabled={pending || error?.canRetry === false}
              onClick={() => void startDownload()}
              size="sm"
            >
              {pending ? '다운로드 중…' : error?.canRetry ? '다시 시도' : '다운로드'}
            </Button>
            <Button onClick={() => changeOpen(false)} size="sm" variant="secondary">
              취소
            </Button>
          </>
        }
        onOpenChange={changeOpen}
        open
        title="다운로드 하시겠습니까?"
      >
        {error && (
          <p className="course-export-error" role="alert">
            {error.message}
          </p>
        )}
      </Dialog>
    </div>
  );
}
