import { RecuperatorLoad } from './RecuperatorLoad';
import { pumpPercent } from './recuperatorPercent';
import { useState, useEffect } from 'react';
import { useDashboardData } from '@/api/useDashboard';
import { useUpdateRecuperatorSettings } from '@/api/hooks';
import { Input } from '@/shared/ui/input';
import { useAuth } from '@/contexts/AuthContext';
import { useTranslation } from 'react-i18next';

const RecuperatorRow = ({ label, value, unit }: { label: string; value: number | null | undefined; unit?: string }) => {
  const { t } = useTranslation();
  const unitLabel = unit ?? t('units.rpm');

  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <span className="text-sm text-neutral-600 font-medium">{label}</span>
      <span className="text-lg font-semibold tabular-nums text-neutral-800">
        {value != null ? value.toFixed(1) : '-'} <span className="text-xs text-neutral-400 font-normal ml-1">{unitLabel}</span>
      </span>
    </div>
  );
};

const RecuperatorTextRow = ({ label, value }: { label: string; value: string }) => (
  <div className="flex items-center justify-between gap-4 py-3">
    <span className="text-sm text-neutral-600 font-medium">{label}</span>
    <span className="text-lg font-semibold tabular-nums text-neutral-800">{value}</span>
  </div>
);

interface RecuperatorInputProps {
  label: string;
  value: number | null | undefined;
  onChange: (val: number) => void;
  unit?: string;
  decimals?: number;
  readOnly?: boolean;
}

const RecuperatorInput = ({ label, value, onChange, unit, decimals = 1, readOnly = false }: RecuperatorInputProps) => {
  const { t } = useTranslation();
  const [localValue, setLocalValue] = useState('');
  const [isEditing, setIsEditing] = useState(false);

  useEffect(() => {
    if (!isEditing && value !== null && value !== undefined) {
      setLocalValue(value.toFixed(decimals));
    }
  }, [value, isEditing, decimals]);

  const handleBlur = () => {
    setIsEditing(false);
    const normalizedValue = localValue.replace(',', '.');
    const numVal = parseFloat(normalizedValue);

    if (!isNaN(numVal) && Math.abs(numVal - (value || 0)) > 0.000001) {
      onChange(numVal);
    } else {
      if (value !== null && value !== undefined) {
        setLocalValue(value.toFixed(decimals));
      }
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') e.currentTarget.blur();
  };

  return (
    <div className="flex flex-col gap-1.5 w-full justify-end">
      <span className="text-sm font-medium leading-snug text-neutral-600" title={label}>
        {label}
      </span>
      <div className="relative">
        <Input
          aria-label={label}
          type="number"
          step={10 ** -decimals}
          value={localValue}
          onChange={(e) => {
            if (readOnly) return;
            setIsEditing(true);
            setLocalValue(e.target.value);
          }}
          onBlur={handleBlur}
          onKeyDown={handleKeyDown}
          readOnly={readOnly}
          onFocus={(e) => {
            if (readOnly) e.currentTarget.blur();
          }}
          tabIndex={readOnly ? -1 : 0}
          className="no-spinner h-10 rounded-xl border-neutral-200 bg-white pr-8 text-base font-semibold tabular-nums text-neutral-900"
        />
        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 text-xs font-medium">
          {unit ?? t('units.rpm')}
        </span>
      </div>
    </div>
  );
};

export const RecuperatorWidget = () => {
  const { t } = useTranslation();
  const { data, error } = useDashboardData();
  const { mutate } = useUpdateRecuperatorSettings();
  const { role } = useAuth();
  const isAdmin = role === 'ROLE_ADMIN';

  const recuperatorSettings = data?.recuperatorSettings;

  const getRecupStateColor = (code: number | null | undefined) => {
    if (code == null) return 'bg-neutral-100 text-neutral-500';
    switch (code) {
      case 0: return 'bg-neutral-100 text-neutral-600';
      case 1: return 'bg-emerald-100 text-emerald-700';
      case 2: return 'bg-amber-100 text-amber-700';
      case 3: return 'bg-blue-100 text-blue-700';
      case 4: return 'bg-orange-100 text-orange-700';
      default: return 'bg-neutral-100 text-neutral-500';
    }
  };

  return (
    <div className="space-y-4 pb-4">
      <RecuperatorLoad type="glycol" percent={error ? null : pumpPercent(data?.pumpActive)} />
      {/* === СЕКЦИЯ 1: МОНИТОРИНГ РЕКУПЕРАТОРА === */}
      <div className="divide-y divide-neutral-100 rounded-2xl border border-neutral-200 bg-white px-4 sm:px-5">
        <div className="flex items-center justify-between gap-4 py-3">
          <span className="text-sm text-neutral-600 font-medium">{t('recuperatorWidget.state')}</span>
          <span
            className={`px-3 py-1 rounded-full text-xs font-semibold uppercase tracking-wide ${getRecupStateColor(data?.recupStateCode)}`}
          >
            {data?.recupStateCode != null && data.recupStateCode >= 0 && data.recupStateCode <= 4
            ? t(`recuperatorStates.${data.recupStateCode}`)
            : (data?.recupStateName ?? '—')}
          </span>
        </div>
        <RecuperatorRow
          label={t('recuperatorWidget.valvePercent')}
          value={data?.recupTargetPercent ?? undefined}
          unit="%"
        />
        <RecuperatorTextRow
          label={t('recuperatorWidget.pump')}
          value={error || data?.pumpActive == null ? 'Нет данных' : data.pumpActive ? t('recuperatorWidget.pumpOn') : t('recuperatorWidget.pumpOff')}
        />
        <RecuperatorRow
          label={t('recuperatorWidget.bt6')}
          value={data?.recupTempBt6 ?? undefined}
          unit="°C"
        />
      </div>


      <div className="rounded-2xl border border-neutral-200 bg-white p-4 sm:p-5">
        <h4 className="mb-4 text-base font-semibold text-neutral-900">
          {t('recuperatorWidget.setpoints')}
        </h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <RecuperatorInput
            label={t('recuperatorWidget.trackingIntervalRecup')}
            value={recuperatorSettings?.trackingIntervalRecup ?? undefined}
            onChange={(val) => mutate({ trackingIntervalRecup: Math.round(val) })}
            unit={t('units.seconds')}
            decimals={0}
            readOnly={!isAdmin}
          />
          <RecuperatorInput
            label={t('recuperatorWidget.minRpm')}
            value={recuperatorSettings?.targetRpmMin}
            onChange={(val) => mutate({ targetRpmMin: val })}
            unit="%"
            decimals={2}
            readOnly={!isAdmin}
          />
          <RecuperatorInput
            label={t('recuperatorWidget.maxRpm')}
            value={recuperatorSettings?.targetRpmMax}
            onChange={(val) => mutate({ targetRpmMax: val })}
            unit="%"
            decimals={2}
            readOnly={!isAdmin}
          />
          <RecuperatorInput
            label={t('recuperatorWidget.calibrationStep')}
            value={recuperatorSettings?.targetRpmStep}
            onChange={(val) => mutate({ targetRpmStep: val })}
            unit="%"
            decimals={2}
            readOnly={!isAdmin}
          />
        </div>
      </div>
    </div>
  );
};
