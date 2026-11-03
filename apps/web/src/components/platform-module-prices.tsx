'use client';

import { useRouter } from '@/components/lume/canvas-navigation';
import { useState } from 'react';
import { WarningCircleIcon } from '@/components/ui/icons';
import type { ModulePrice } from '@/lib/billing/modules';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { DataTable } from './canvas/canvas-controls';
import { AdminBlock, AdminBlockHead, adminButton, adminInput } from './admin/admin-blocks';

const reais = (cents: number) => (cents / 100).toFixed(2).replace('.', ',');

/** What a month of each extra module costs. A new price applies to checkouts opened after it. */
export function PlatformModulePrices({ prices }: { prices: ModulePrice[] }) {
  const router = useRouter();
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(prices.map(item => [item.module, reais(item.priceCents)])));
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: 'status' | 'alert'; text: string } | null>(null);

  async function save(item: ModulePrice) {
    const cents = Math.round(Number((values[item.module] ?? '').replace(/\./g, '').replace(',', '.')) * 100);
    if (!Number.isInteger(cents) || cents < 100) { setNotice({ tone: 'alert', text: `Informe um preço de pelo menos R$ 1,00 para ${item.label}.` }); return; }
    setBusy(item.module); setNotice(null);
    try {
      const response = await fetch('/api/platform/modules', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ module: item.module, priceCents: cents }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || 'Não foi possível salvar o preço.');
      setNotice({ tone: 'status', text: `Preço de ${item.label} salvo. Vale para as próximas compras.` });
      router.refresh();
    } catch (failure) {
      setNotice({ tone: 'alert', text: failure instanceof Error ? failure.message : 'Não foi possível salvar o preço.' });
    } finally { setBusy(null); }
  }

  return (
    <AdminBlock labelledBy="module-prices">
      <AdminBlockHead id="module-prices" title="Preços dos módulos extras" sub="Valor de um mês de cada módulo, sem renovação automática. Um novo preço vale para as cobranças abertas depois dele." />
      <DataTable label="Preços dos módulos extras" rows={prices} rowKey={item => item.module} columns={[
        { header: 'Módulo', width: 'minmax(0, 1fr)', strong: true, cell: item => item.label },
        { header: 'Por mês (R$)', width: '140px', interactive: true, cell: item => (
          <Input aria-label={`Preço mensal de ${item.label}, em reais`} className={`${adminInput} tabular-nums`} inputMode="decimal" value={values[item.module] ?? ''}
            onChange={event => setValues(current => ({ ...current, [item.module]: event.target.value.replace(/[^\d.,]/g, '') }))} />
        ) },
        { header: 'Ações', width: '100px', align: 'end', interactive: true, cell: item => (
          <Button variant="outline" className={adminButton} disabled={busy !== null || values[item.module] === reais(item.priceCents)} onClick={() => void save(item)}>
            {busy === item.module ? 'Salvando…' : 'Salvar'}
          </Button>
        ) },
      ]} />
      {notice?.tone === 'status' && <p role="status" className="text-[12.5px] text-muted-foreground">{notice.text}</p>}
      {notice?.tone === 'alert' && <p role="alert" className="flex items-start gap-2 text-[13.5px] text-destructive"><WarningCircleIcon aria-hidden className="mt-0.5 size-4 shrink-0" />{notice.text}</p>}
    </AdminBlock>
  );
}
