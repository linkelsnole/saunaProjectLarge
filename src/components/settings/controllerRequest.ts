import { fetchWithAuth } from '@/api/authApi';

export async function controllerRequest(path: string, method = 'GET', body?: unknown) {
  const response = await fetchWithAuth('/api/v1/admin/controller/' + path, { method,
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store' });
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    throw new Error(error?.message || 'Запрос не выполнен. Проверьте доступность API 111.01.');
  }
  return response.json();
}
