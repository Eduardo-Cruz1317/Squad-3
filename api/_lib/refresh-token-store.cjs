'use strict';

const { createHash, randomBytes, randomUUID } = require('node:crypto');

const REFRESH_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60;

function hashRefreshToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

function createOpaqueToken() {
  return randomBytes(32).toString('base64url');
}

async function createRefreshSession(sql, userId) {
  const familyId = randomUUID();
  const tokenId = randomUUID();
  const token = createOpaqueToken();
  const expiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_SECONDS * 1000);

  await sql.begin(async (transaction) => {
    await transaction`
      INSERT INTO public.refresh_token_families (id, user_id)
      VALUES (${familyId}, ${userId})
    `;
    await transaction`
      INSERT INTO public.refresh_tokens (id, family_id, token_hash, expires_at)
      VALUES (${tokenId}, ${familyId}, ${hashRefreshToken(token)}, ${expiresAt})
    `;
  });

  return token;
}

async function rotateRefreshSession(sql, token) {
  const tokenHash = hashRefreshToken(token);
  const replacementId = randomUUID();
  const replacementToken = createOpaqueToken();
  const replacementExpiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_SECONDS * 1000);

  return sql.begin(async (transaction) => {
    const matches = await transaction`
      SELECT refresh_tokens.id, refresh_tokens.family_id, refresh_tokens.expires_at,
             refresh_tokens.used_at, refresh_tokens.revoked_at,
             refresh_token_families.user_id, refresh_token_families.revoked_at AS family_revoked_at,
             users.role
      FROM public.refresh_tokens
      JOIN public.refresh_token_families
        ON refresh_token_families.id = refresh_tokens.family_id
      JOIN public.users ON users.id = refresh_token_families.user_id
      WHERE refresh_tokens.token_hash = ${tokenHash}
      FOR UPDATE OF refresh_tokens
    `;
    const current = matches[0];
    if (!current) return { status: 'invalid' };

    const families = await transaction`
      SELECT revoked_at
      FROM public.refresh_token_families
      WHERE id = ${current.family_id}
      FOR UPDATE
    `;
    const family = families[0];
    if (!family || family.revoked_at) return { status: 'invalid' };

    if (current.used_at || current.revoked_at) {
      await transaction`
        UPDATE public.refresh_token_families
        SET revoked_at = COALESCE(revoked_at, NOW())
        WHERE id = ${current.family_id}
      `;
      await transaction`
        UPDATE public.refresh_tokens
        SET revoked_at = COALESCE(revoked_at, NOW())
        WHERE family_id = ${current.family_id}
      `;
      return { status: 'reused' };
    }

    if (new Date(current.expires_at).getTime() <= Date.now()) {
      await transaction`
        UPDATE public.refresh_tokens
        SET revoked_at = COALESCE(revoked_at, NOW())
        WHERE id = ${current.id}
      `;
      return { status: 'invalid' };
    }

    await transaction`
      UPDATE public.refresh_tokens
      SET used_at = NOW(), revoked_at = NOW()
      WHERE id = ${current.id}
    `;
    await transaction`
      INSERT INTO public.refresh_tokens (id, family_id, token_hash, expires_at)
      VALUES (${replacementId}, ${current.family_id}, ${hashRefreshToken(replacementToken)}, ${replacementExpiresAt})
    `;

    return {
      status: 'rotated',
      refreshToken: replacementToken,
      user: { id: Number(current.user_id), role: current.role },
    };
  });
}

async function revokeRefreshSession(sql, token) {
  const matches = await sql`
    SELECT family_id
    FROM public.refresh_tokens
    WHERE token_hash = ${hashRefreshToken(token)}
    LIMIT 1
  `;
  if (!matches[0]) return;

  await sql.begin(async (transaction) => {
    await transaction`
      UPDATE public.refresh_token_families
      SET revoked_at = COALESCE(revoked_at, NOW())
      WHERE id = ${matches[0].family_id}
    `;
    await transaction`
      UPDATE public.refresh_tokens
      SET revoked_at = COALESCE(revoked_at, NOW())
      WHERE family_id = ${matches[0].family_id}
    `;
  });
}

module.exports = {
  REFRESH_TOKEN_TTL_SECONDS,
  createRefreshSession,
  hashRefreshToken,
  revokeRefreshSession,
  rotateRefreshSession,
};
