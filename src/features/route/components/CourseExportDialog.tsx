import { isAxiosError } from 'axios';
import { useEffect, useRef, useState } from 'react';

import { Button, Dialog } from '@/components/ui';

import '../course-export.css';

interface CourseExportDialogProps {
  onExport: (signal: AbortSignal) => Promise<{ blob: Blob; filename: string }>;
  onOpenChange: (open: boolean) => void;
}

function getExportError(error: unknown) {
  const status = isAxiosError(error) ? error.response?.status : undefined;
  if (status === 404) return '코스를 찾을 수 없어요. 내 코스 목록을 확인해주세요.';
  if (status === 401) return '로그인 후 다시 시도해주세요.';
  return '코스 파일을 다운로드하지 못했어요. 다시 시도해주세요.';
}

export function CourseExportDialog({ onExport, onOpenChange }: CourseExportDialogProps) {
  const request = useRef<AbortController | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => () => request.current?.abort(), []);

  async function startDownload() {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setPending(true);
    setError('');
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
      if (!controller.signal.aborted) setError(getExportError(error));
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
            <Button disabled={pending} onClick={() => void startDownload()} size="sm">
              {pending ? '다운로드 중…' : error ? '다시 시도' : '다운로드'}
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
            {error}
          </p>
        )}
      </Dialog>
    </div>
  );
}
