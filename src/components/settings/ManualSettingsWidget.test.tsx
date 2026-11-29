import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ManualSettingsWidget } from './ManualSettingsWidget';
const fixture = vi.hoisted(() => ({ airflow: 15000, mode: 4 }));
vi.mock('@/api/useDashboard', () => ({ useDashboardData: () => ({data: {
  volumeSettings: { manualAirflow: fixture.airflow, ecoAirflow: 15000, normalAirflow: 21000, intensiveAirflow: 21000 },
  ventilationModeCode: fixture.mode, screenMode: true, recuperatorStatus: { enabled: true }
}}) }));
vi.mock('@/api/hooks', () => ({ useSetVentilationMode: () => ({mutate: vi.fn()}), useUpdateVolumeSettings: () => ({mutate: vi.fn()}) }));
vi.mock('@/contexts/AuthContext', () => ({useAuth: () => ({role: 'ROLE_ADMIN'})}));
vi.mock('react-i18next', () => ({useTranslation: () => ({t: (key: string) => key})}));
describe('airflow controls', () => {
  it.each([[0,0],[15000,15000/21000*100],[21000,100]])('renders %s with matching slider position', (value, percent) => {
    fixture.airflow=value;
    const html=renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}><ManualSettingsWidget/></QueryClientProvider>);
    expect(html.match(/role="slider"/g)).toHaveLength(1);
    expect(html).not.toContain('type="range"');
    expect(html).toContain('aria-valuemin="0"');
    expect(html).toContain(`aria-valuenow="${value}"`);
    expect(html).toContain(`stroke-dasharray="${percent} 100"`);
    const presets=[...html.matchAll(/<input[^>]*type="number"[^>]*>/g)].slice(0,3);
    expect(presets).toHaveLength(3);
    for(const [input] of presets) {expect(input).toContain('min="0"');expect(input).toContain('max="21000"');}
  });
});

vi.mock('@tanstack/react-query', async (load) => ({...await load<typeof import('@tanstack/react-query')>(), useIsMutating: () => 0}));

it.each([1,2,3,4])('keeps one manual dial visible in mode %s', mode => {
 fixture.mode=mode;
 const html=renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}><ManualSettingsWidget/></QueryClientProvider>);
 expect(html.match(/role="slider"/g)).toHaveLength(1);
 expect(html).not.toContain('type="range"');
 expect(html).not.toContain('volumeWidget.currentMode');
});

it('edits the central value without a duplicate manual field', () => {
 const html=renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}><ManualSettingsWidget/></QueryClientProvider>);
 expect(html.match(/class="volume-center-input"/g)).toHaveLength(1);
 expect(html).not.toContain('volume-manual-input');
});
