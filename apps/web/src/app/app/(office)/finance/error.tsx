'use client';

import { useCanvasLoadError } from '@/components/lume/canvas-host';
import { RouteError } from '@/components/agenda-detail';
import { useReportError } from '@/lib/observability/use-report-error';

export default function FinanceError({
  error,
  retry,
  reset,
}: {
  error: Error & { digest?: string };
  retry?: () => void;
  reset?: () => void;
}) {
  useCanvasLoadError();
  useReportError(error);
  return <RouteError title="Financeiro" message="Não foi possível abrir o financeiro." retry={retry ?? reset} />;
}
