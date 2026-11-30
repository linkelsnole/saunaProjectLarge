// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { FilterHealthSummary } from './FilterHealth';
import { fetchWithAuth } from '@/api/authApi';

vi.mock('@/api/authApi', () => ({ fetchWithAuth: vi.fn() }));
const api = vi.mocked(fetchWithAuth);
const endpoint = '/api/v1/devices/filter-calibrations';
let root: Root;
let cache: QueryClient;
function button(label: string, scope: ParentNode = document) {
  const result = Array.from(scope.querySelectorAll('button')).find(el => el.textContent === label);
  if (!result) throw new Error('Missing button: ' + label);
  return result;
}
async function render(off = true, canOperate = true, supplySetpoint?: number, exhaustSetpoint?: number) {
  await act(async () => root.render(<QueryClientProvider client={cache}>
    <FilterHealthSummary supplySetpoint={supplySetpoint} exhaustSetpoint={exhaustSetpoint} supply={1} exhaust={2} off={off} canOperate={canOperate}/>
  </QueryClientProvider>));
}
const click = async (el: HTMLElement) => { await act(async () => el.click()); };
const card = (index: number) => document.querySelectorAll('article')[index];
const writes = () => api.mock.calls.filter(([, opts]) => opts?.method === 'POST');
const record = {filter:'supply',cleanPa:164,dirtyPa:314,calibratedAt:1700000000000};
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true);
  document.body.innerHTML = '<main></main>';
  root = createRoot(document.querySelector('main')!);
  cache = new QueryClient({defaultOptions:{queries:{retry:false}}});
  api.mockReset().mockImplementation(async () => Response.json([]));
});
afterEach(async () => {
  await act(async () => root.unmount());
  cache.clear();
  vi.unstubAllGlobals();
});
it('keeps both buttons disabled while running and hides write controls for observers', async () => {
  await render(false);
  for (const item of document.querySelectorAll('article')) expect(button('Калибровать',item).disabled).toBe(true);
  await render(true,false);
  expect(document.body.textContent).not.toContain('Калибровать');
  expect(writes()).toHaveLength(0);
});
it('makes no write on opening or cancelling and disables confirmation if the unit starts', async () => {
  await render();
  await click(button('Калибровать',card(1)));
  expect(document.querySelector('[role=dialog]')?.textContent).toContain('вытяжной');
  await click(button('Отмена'));
  await click(button('Калибровать',card(0)));
  await render(false);
  expect(button('Подтвердить').disabled).toBe(true);
  await click(button('Подтвердить'));
  expect(writes()).toHaveLength(0);
});
it.each([[0,'supply'],[1,'exhaust']] as const)('submits only the selected filter and prevents duplicate confirmation (%s)', async (index,id) => {
  let resolve!: (response: Response) => void;
  api.mockImplementation(async (_url, opts) => opts?.method === 'POST'
    ? new Promise<Response>(r => {resolve=r;}) : Response.json([]));
  await render();
  await click(button('Калибровать',card(index)));
  const submit = button('Подтвердить');
  await act(async () => {submit.click();submit.click();});
  expect(writes().map(([url]) => url)).toEqual([endpoint+'/'+id]);
  await vi.waitFor(() => expect(submit.disabled).toBe(true));
  await act(async () => {resolve(Response.json([{...record,filter:id}]));});
  await vi.waitFor(() => expect(card(index).textContent).toContain('314 Па'));
  expect(card(1-index).textContent).toContain('Ещё не проводилась');
});
it.each([409,503,500])('preserves the displayed baseline on a rejected confirmation (%s)', async status => {
  api.mockImplementation(async (_url,opts) => opts?.method==='POST' ? new Response(null,{status}) : Response.json([record]));
  await render();
  await vi.waitFor(() => expect(card(0).textContent).toContain('164 Па'));
  await click(button('Калибровать',card(0)));
  await click(button('Подтвердить'));
  await vi.waitFor(() => expect(document.querySelector('[role=alert]')).not.toBeNull());
  expect(card(0).textContent).toContain('314 Па');
  expect(writes()).toHaveLength(1);
});

it('shows live setpoints without calibration and updates them independently', async () => {
  await render(false, false, 0, 87.5);
  expect(card(0).querySelector('dd')?.textContent).toBe('0 Па');
  expect(card(1).querySelector('dd')?.textContent).toBe('87,5 Па');
  await render(false, false, 31.25);
  expect(card(0).querySelector('dd')?.textContent).toBe('31,25 Па');
  expect(card(1).querySelector('dd')?.textContent).toBe('Нет данных');
  expect(writes()).toHaveLength(0);
});
