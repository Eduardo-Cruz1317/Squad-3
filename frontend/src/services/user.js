import { apiGet, apiPatch } from './http';

export const initialsFromName = (name = '') => name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0].toLocaleUpperCase('pt-BR')).join('');

export async function getCurrentUser() {
  const user = await apiGet('/api/v1/users/me');
  return { ...user, initials: initialsFromName(user.name) };
}

/**
 * PATCH /api/v1/users/me — edita o perfil. Envia só o que mudou:
 * { name?, email?, image? (data URL | null), currentPassword?, newPassword? }.
 */
export async function updateProfile(changes) {
  const user = await apiPatch('/api/v1/users/me', changes);
  return { ...user, initials: initialsFromName(user.name) };
}

export async function getProgress() {
  const progress = await apiGet('/api/v1/users/me/progress');
  return { level: progress.level, xp: progress.totalXp };
}
