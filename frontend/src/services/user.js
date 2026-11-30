import { apiGet } from './http';
import { progress as mockProgress } from '@/mocks/user';
import { mockResponse } from './mock-utils';

const initialsFromName = (name = '') => name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0].toLocaleUpperCase('pt-BR')).join('');

export async function getCurrentUser() {
  const user = await apiGet('/api/v1/users/me');
  return { ...user, initials: initialsFromName(user.name) };
}

// O banco ainda não possui uma fonte de progresso por usuário.
export async function getProgress() {
  return mockResponse(mockProgress);
}
