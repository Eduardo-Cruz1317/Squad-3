import { describe, test, expect, jest } from '@jest/globals';
import * as repository from '../../src/persistence/repositories/social/feed.repository.js';

const fakeDb = (rows = []) => ({ unsafe: jest.fn(async () => rows) });

describe('feed repository guild access', () => {
  test('feed includes guild publications only for active members of active guilds', async () => {
    const db = fakeDb([]);

    await repository.findFeedPublications({ userId: 7, since: null, beforeId: null, limit: 50 }, db);

    const sql = db.unsafe.mock.calls[0][0];
    expect(sql).toContain("m.status = 'ATIVO'");
    expect(sql).toContain('member_guild.active = TRUE');
    expect(sql).toContain('member_guild.closed_at IS NULL');
    expect(sql).toContain('pub.guild_id IS NULL');
    expect(sql).toContain('boundary.created_at, boundary.id');
    expect(sql).toContain('LIMIT $4');
    expect(db.unsafe.mock.calls[0][1]).toEqual([7, null, null, 50]);
  });

  test('publishing into a guild requires an active membership and an open guild', async () => {
    const db = fakeDb([]);

    expect(await repository.isGuildMember({ userId: 7, guildId: 12 }, db)).toBe(false);

    const sql = db.unsafe.mock.calls[0][0];
    expect(sql).toContain("m.status = 'ATIVO'");
    expect(sql).toContain('g.active = TRUE');
    expect(sql).toContain('g.closed_at IS NULL');
    expect(db.unsafe.mock.calls[0][1]).toEqual([12, 7]);
  });
});
