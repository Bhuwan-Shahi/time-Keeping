import type { Bootstrap, CP, Split } from './types';
import API_URL from '../config';

const jsonHeaders = {
  'Content-Type': 'application/json',
};

function apiUrl(path: string) {
  return `${API_URL}${path}`;
}

export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function readErrorMessage(response: Response) {
  try {
    const data = await response.json();
    return data?.message ?? 'Request failed.';
  } catch {
    return 'Request failed.';
  }
}

export async function getBootstrap(): Promise<Bootstrap> {
  const response = await fetch(apiUrl('/api/bootstrap'));
  if (!response.ok) throw new ApiError(response.status, await readErrorMessage(response));
  return response.json();
}

export async function login(token: string): Promise<{ cp: CP }> {
  const response = await fetch(apiUrl(`/api/login?token=${encodeURIComponent(token)}`));
  if (!response.ok) throw new ApiError(response.status, await readErrorMessage(response));
  return response.json();
}

export async function importRoster(csvText: string) {
  const response = await fetch(apiUrl('/api/admin/roster/import'), {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ csvText }),
  });
  if (!response.ok) throw new ApiError(response.status, await readErrorMessage(response));
  return response.json();
}

export async function saveSplit(payload: {
  bib_number: string;
  cp_id: string;
  marshal_id: string;
  notes?: string;
  device_timestamp?: string;
  is_offline_sync?: boolean;
  original_bib?: string;
}): Promise<{ split: Split; duplicate: boolean; runner: unknown }> {
  const response = await fetch(apiUrl('/api/splits'), {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify(payload),
  });
  if (!response.ok) throw new ApiError(response.status, await readErrorMessage(response));
  return response.json();
}

export async function updateSplit(id: number, payload: { bib_number?: string; notes?: string }) {
  const response = await fetch(apiUrl(`/api/splits/${id}`), {
    method: 'PATCH',
    headers: jsonHeaders,
    body: JSON.stringify(payload),
  });
  if (!response.ok) throw new ApiError(response.status, await readErrorMessage(response));
  return response.json();
}

export async function deleteSplit(id: number) {
  const response = await fetch(apiUrl(`/api/splits/${id}`), { method: 'DELETE' });
  if (!response.ok) throw new ApiError(response.status, await readErrorMessage(response));
  return response.json();
}

export async function importCps(cps: CP[]) {
  const response = await fetch(apiUrl('/api/admin/cps'), {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ cps }),
  });
  if (!response.ok) throw new ApiError(response.status, await readErrorMessage(response));
  return response.json();
}
