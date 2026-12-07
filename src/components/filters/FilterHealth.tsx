import { cleanPressure } from './cleanPressure';
import { useRef, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { fetchWithAuth } from '@/api/authApi';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/shared/ui/dialog';
import { filterPercent, filterColor } from './filterScale';
import './filterHealth.css';

type Props = { coefficient?: number | null; name: string };
export function FilterGauge({ coefficient, name }: Props) {
  const percent = filterPercent(coefficient);
  const color = filterColor(percent);
  return <div className="filter-gauge" title={`${name} · Чистота фильтра: ${percent === null ? 'нет данных' : `${percent}%`}`}>
    <div className="filter-gauge-track" role="progressbar" aria-label={`${name}: чистота фильтра`}
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent ?? undefined} aria-valuetext={percent === null ? 'Нет данных' : `${percent}%`}>
      <div className="filter-gauge-fill" style={{ height: `${percent ?? 0}%`, background: color }} />
    </div>
    <span style={{ color }}>{percent === null ? '—' : `${percent}%`}</span>
  </div>;
}
type FilterId = 'supply' | 'exhaust';
interface Calibration {
  filter: FilterId;
  calibratedAt: number;
  cleanPa: number;
  dirtyPa: number;
}

const endpoint = '/api/v1/devices/filter-calibrations';
const pressure = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });
const dateTime = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'short', timeStyle: 'short' });

async function readCalibration(filter?: FilterId): Promise<Calibration[]> {
  const response = await fetchWithAuth(filter ? endpoint + '/' + filter : endpoint, { method: filter ? 'POST' : 'GET' });
  if (!response.ok) {
    if (response.status === 409) throw new Error('Калибровка доступна только при выключенной установке.');
    if (response.status === 503) throw new Error('Нет показания давления. Калибровка не выполнена.');
    throw new Error(filter ? 'Не удалось сохранить калибровку.' : 'Не удалось загрузить данные калибровки.');
  }
  return response.json();
}

export function FilterHealthSummary({ supply, exhaust, supplyFlow, exhaustFlow, supplyFlowAt50, exhaustFlowAt50, supplySetpoint, exhaustSetpoint, off, canOperate }: {
  supplyFlow?: number | null; exhaustFlow?: number | null; supplyFlowAt50?: number | null; exhaustFlowAt50?: number | null;
  supplySetpoint?: number | null; exhaustSetpoint?: number | null;
  supply?: number | null; exhaust?: number | null; off: boolean; canOperate: boolean;
}) {
  const client = useQueryClient();
  const key = ['filter-calibrations'];
  const query = useQuery({ queryKey: key, queryFn: () => readCalibration() });
  const [selected, setSelected] = useState<FilterId | null>(null);
  const submitting = useRef(false);
  const mutation = useMutation({
    onSettled: () => { submitting.current = false; },
    mutationFn: (filter: FilterId) => readCalibration(filter),
    retry: false,
    onSuccess: async records => {
      await client.cancelQueries({queryKey: key});
      client.setQueryData(key, records);
      setSelected(null);
    },
  });
  const filters = [
    { id: 'supply', name: 'PF1', label: 'Приточный фильтр', coefficient: supply, expected: cleanPressure(supplySetpoint, supplyFlow, supplyFlowAt50), setpoint: supplySetpoint },
    { id: 'exhaust', name: 'PF2', label: 'Вытяжной фильтр', coefficient: exhaust, expected: cleanPressure(exhaustSetpoint, exhaustFlow, exhaustFlowAt50), setpoint: exhaustSetpoint },
  ] as const;
  const available = off && canOperate && !mutation.isPending;
  return <section className="filter-summary" aria-label="Чистота фильтров">
    <header><h3>Чистота фильтров</h3><span>100% — чистый</span></header>
    {query.isError && <p role="alert">{query.error.message} <button onClick={() => void query.refetch()}>Повторить</button></p>}
    <div className="filter-summary-grid">
      {filters.map(({ id, name, label, coefficient, setpoint, expected }) => {
        const record = query.data?.find(row => row.filter === id);
        const percent = filterPercent(coefficient);
        return <article key={id} className="filter-calibration-card">
          <div className="filter-calibration-heading">
            <div><h4>{label}</h4><span>{name} · Коэффициент {percent === null ? '—' : pressure.format(coefficient!)}</span></div>
            <strong>{percent === null ? '—' : percent + '%'}</strong>
          </div>
          <div className="filter-summary-track" role="progressbar" aria-label={label + ': чистота'}
            aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent ?? undefined}
            aria-valuetext={percent === null ? 'Нет данных' : percent + '%'}>
            <div style={{ width: (percent ?? 0) + '%', backgroundColor: filterColor(percent) }}/>
          </div>
          <dl><div><dt>Уставка ПЛК · {id === 'supply' ? 'PFilterIn' : 'PFilterOut'}</dt><dd>{setpoint != null && Number.isFinite(setpoint) && setpoint >= 0 ? pressure.format(setpoint) + ' Па' : 'Нет данных'}</dd></div>
            <div><dt>Чистый фильтр при текущем расходе</dt><dd>{expected == null ? '—' : pressure.format(expected) + ' Па'}</dd></div>
            <div><dt>Последняя калибровка</dt><dd>{record ? dateTime.format(record.calibratedAt) : query.isSuccess ? 'Ещё не проводилась' : '—'}</dd></div>
            <div><dt>На чистом фильтре</dt><dd>{record ? pressure.format(record.cleanPa) + ' Па' : '—'}</dd></div>
            <div><dt>На грязном фильтре</dt><dd>{record ? pressure.format(record.dirtyPa) + ' Па' : '—'}</dd></div></dl>
          {canOperate && <button type="button" className="filter-calibrate" disabled={!available} onClick={() => { mutation.reset(); setSelected(id); }}>Калибровать</button>}
        </article>;
      })}
    </div>
    {canOperate && !off && <p>Калибровка доступна при выключенной установке.</p>}
    <Dialog open={selected !== null} onOpenChange={open => { if (!open && !mutation.isPending) setSelected(null); }}>
      <DialogContent className="max-w-md rounded-3xl bg-white p-6">
        <DialogHeader><DialogTitle>Калибровать {selected === 'supply' ? 'приточный' : 'вытяжной'} фильтр?</DialogTitle>
          <DialogDescription>Будут обновлены дата, время и давления этого фильтра.</DialogDescription></DialogHeader>
        {mutation.isError && <p role="alert">{mutation.error.message}</p>}
        {!off && <p role="status">Для калибровки выключите установку.</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className="filter-calibrate secondary" disabled={mutation.isPending} onClick={() => setSelected(null)}>Отмена</button>
          <button type="button" className="filter-calibrate" disabled={!available} onClick={() => { if (!selected || !available || submitting.current) return; submitting.current = true; mutation.mutate(selected); }}>
            {mutation.isPending ? 'Сохранение…' : 'Подтвердить'}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  </section>;
}
