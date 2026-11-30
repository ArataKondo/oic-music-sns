import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { migrate } from '../db/migrate.mjs';

test('PostgreSQL schema and matching rules', async t => {
  const db = new PGlite();
  const connection = {
    query: (sql, values) => values ? db.query(sql, values) : db.exec(sql),
  };
  const query = (sql, values = []) => db.query(sql, values);
  const one = async (sql, values = []) => (await query(sql, values)).rows[0];
  let school, otherSchool, users, track, posts;
  const like = (sender, post) => one(
    'INSERT INTO app.likes(sender_id, post_id) VALUES ($1, $2) RETURNING *', [sender.id, post.id]);
  const cancel = id => query('UPDATE app.likes SET cancelled_at = now() WHERE id = $1', [id]);
  const match = async () => {
    await like(users[0], posts[1]);
    await like(users[1], posts[0]);
    return one('SELECT * FROM app.matches');
  };
  const exchange = async relationship => one(`INSERT INTO app.exchanges
    (match_id, sender_id, recipient_id, question_id) VALUES ($1, $2, $3, 'morning') RETURNING *`,
    [relationship.id, users[0].id, users[1].id]);
  const rejects = (fn, code = '23514') => assert.rejects(fn, error => error.code === code);
  async function scenario(name, fn) {
    await t.test(name, async () => {
      await query('TRUNCATE app.schools, app.tracks CASCADE');
      school = await one("INSERT INTO app.schools(code, name) VALUES ('oic-test', '試験校') RETURNING *");
      otherSchool = await one("INSERT INTO app.schools(code, name) VALUES ('other-test', '別の試験校') RETURNING *");
      track = await one(`INSERT INTO app.tracks(provider, provider_track_id, title, artist)
        VALUES ('fixture', 'track-1', '試験曲', '試験アーティスト') RETURNING *`);
      users = [];
      posts = [];
      for (let i = 0; i < 5; i++) {
        const user = await one('INSERT INTO app.users(school_id, display_name) VALUES ($1, $2) RETURNING *',
          [school.id, `試験ユーザー${i}`]);
        users.push(user);
        posts.push(await one('INSERT INTO app.posts(author_id, school_id, track_id) VALUES ($1, $2, $3) RETURNING *',
          [user.id, school.id, track.id]));
      }
      await fn();
    });
  }
  try {
    assert.deepEqual(await migrate(connection), ['001_initial.sql', '002_rules.sql']);
    await t.test('migration rerun preserves existing records', async () => {
      await query("INSERT INTO app.schools(code, name) VALUES ('preserve', '保持確認')");
      assert.deepEqual(await migrate(connection), []);
      assert.equal((await one("SELECT count(*)::int AS n FROM app.schools WHERE code = 'preserve'")).n, 1);
    });
    await scenario('one post per person per Japan day; client dates are ignored', async () => {
      await rejects(() => query(`INSERT INTO app.posts(author_id, school_id, track_id, posted_on)
        VALUES ($1, $2, $3, '2000-01-01')`, [users[0].id, school.id, track.id]), '23505');
      assert.equal((await one('SELECT posted_on = app.japan_today() AS valid FROM app.posts LIMIT 1')).valid, true);
      await rejects(() => query('UPDATE app.posts SET track_id = $1 WHERE id = $2', [track.id, posts[0].id]));
    });
    await scenario('self-like and cross-school like rejected', async () => {
      await rejects(() => like(users[0], posts[0]));
      const outsider = await one("INSERT INTO app.users(school_id, display_name) VALUES ($1, '他校生') RETURNING *", [otherSchool.id]);
      await rejects(() => like(outsider, posts[0]), '23503');
    });
    await scenario('missing track and forged post ownership rejected', async () => {
      const fresh = await one("INSERT INTO app.users(school_id, display_name) VALUES ($1, '未投稿') RETURNING *", [school.id]);
      await rejects(() => query('INSERT INTO app.posts(author_id, school_id, track_id) VALUES ($1, $2, $3)',
        [fresh.id, otherSchool.id, track.id]), '23503');
      await rejects(() => query('INSERT INTO app.posts(author_id, school_id, track_id) VALUES ($1, $2, gen_random_uuid())',
        [fresh.id, school.id]), '23503');
    });
    await scenario('duplicate active like does not consume another slot', async () => {
      await like(users[0], posts[1]);
      await rejects(() => like(users[0], posts[1]), '23505');
      assert.equal((await one('SELECT count(*)::int AS n FROM app.likes')).n, 1);
      assert.equal((await one('SELECT used_count FROM app.daily_like_usage')).used_count, 1);
    });
    await scenario('cancel and resend consume slots; fourth send rejected', async () => {
      const first = await like(users[0], posts[1]);
      await cancel(first.id);
      const second = await like(users[0], posts[1]);
      assert.equal(second.daily_slot, 2);
      await like(users[0], posts[2]);
      await rejects(() => like(users[0], posts[3]));
      await cancel(second.id);
      await rejects(() => like(users[0], posts[1]));
    });
    await scenario('client cannot spoof like time, quota slot or recipient', async () => {
      const value = await one(`INSERT INTO app.likes(sender_id, post_id, recipient_id, school_id, sent_on, daily_slot)
        VALUES ($1, $2, $1, $3, '2000-01-01', 3) RETURNING *, sent_on = app.japan_today() AS valid`,
        [users[0].id, posts[1].id, otherSchool.id]);
      assert.equal(value.daily_slot, 1);
      assert.equal(value.valid, true);
      assert.equal(value.recipient_id, users[1].id);
      assert.equal(value.school_id, school.id);
      await rejects(() => query('UPDATE app.likes SET sent_on = sent_on - 1 WHERE id = $1', [value.id]));
    });
    await scenario('recipient deletion does not refund consumed daily slots', async () => {
      await like(users[0], posts[1]);
      await query('DELETE FROM app.users WHERE id = $1', [users[1].id]);
      await like(users[0], posts[2]);
      await like(users[0], posts[3]);
      await rejects(() => like(users[0], posts[4]));
    });
    await scenario('one-way like does not match; reciprocal like creates one persistent match', async () => {
      const first = await like(users[0], posts[1]);
      assert.equal((await one('SELECT count(*)::int AS n FROM app.matches')).n, 0);
      const second = await like(users[1], posts[0]);
      assert.equal((await one('SELECT count(*)::int AS n FROM app.matches')).n, 1);
      await cancel(first.id);
      await cancel(second.id);
      await like(users[0], posts[1]);
      await like(users[1], posts[0]);
      assert.equal((await one('SELECT count(*)::int AS n FROM app.matches')).n, 1);
    });
    await scenario('cancelled incoming like cannot create a match or be restored', async () => {
      const first = await like(users[0], posts[1]);
      await cancel(first.id);
      await like(users[1], posts[0]);
      assert.equal((await one('SELECT count(*)::int AS n FROM app.matches')).n, 0);
      await rejects(() => query('UPDATE app.likes SET cancelled_at = NULL WHERE id = $1', [first.id]));
    });
    await scenario('seven-day boundary includes day -6, excludes -7 and future', async () => {
      const result = await one(`SELECT app.is_recent_post('2026-10-28', '2026-11-03') AS oldest,
        app.is_recent_post('2026-10-27', '2026-11-03') AS expired,
        app.is_recent_post('2026-11-04', '2026-11-03') AS future,
        ('2026-11-02T15:00:00Z'::timestamptz AT TIME ZONE 'Asia/Tokyo')::date = '2026-11-03'::date AS midnight`);
      assert.deepEqual(result, { oldest: true, expired: false, future: false, midnight: true });
    });
    await scenario('expired reciprocal post is excluded from matching', async () => {
      await like(users[0], posts[1]);
      // Historical fixtures only: simulate time passing without exposing a client clock override.
      await db.exec('ALTER TABLE app.posts DISABLE TRIGGER prepare_post');
      try { await query('UPDATE app.posts SET posted_on = app.japan_today() - 7 WHERE id = $1', [posts[1].id]); }
      finally { await db.exec('ALTER TABLE app.posts ENABLE TRIGGER prepare_post'); }
      await like(users[1], posts[0]);
      assert.equal((await one('SELECT count(*)::int AS n FROM app.matches')).n, 0);
      await rejects(() => like(users[2], posts[1]));
    });
    await scenario('questions require an existing match and its two participants', async () => {
      const relationship = await match();
      await rejects(() => query(`INSERT INTO app.exchanges(match_id, sender_id, recipient_id, question_id)
        VALUES ($1, $2, $3, 'morning')`, [relationship.id, users[0].id, users[2].id]));
      await rejects(() => query(`INSERT INTO app.exchanges(match_id, sender_id, recipient_id, question_id)
        VALUES (gen_random_uuid(), $1, $2, 'morning')`, [users[0].id, users[1].id]));
    });
    await scenario('only prepared, enabled questions; duplicate send rejected', async () => {
      const relationship = await match();
      await exchange(relationship);
      await rejects(() => exchange(relationship), '23505');
      await rejects(() => query(`INSERT INTO app.exchanges(match_id, sender_id, recipient_id, question_id)
        VALUES ($1, $2, $3, 'free-text')`, [relationship.id, users[0].id, users[1].id]));
      await query("UPDATE app.question_templates SET enabled = false WHERE id = 'repeat'");
      try {
        await rejects(() => query(`INSERT INTO app.exchanges(match_id, sender_id, recipient_id, question_id)
          VALUES ($1, $2, $3, 'repeat')`, [relationship.id, users[0].id, users[1].id]));
      } finally { await query("UPDATE app.question_templates SET enabled = true WHERE id = 'repeat'"); }
    });
    await scenario('song answer is saved once, separately from daily posts', async () => {
      const value = await exchange(await match());
      await query('UPDATE app.exchanges SET answer_track_id = $1 WHERE id = $2', [track.id, value.id]);
      assert.ok((await one('SELECT answered_at FROM app.exchanges WHERE id = $1', [value.id])).answered_at);
      await rejects(() => query('UPDATE app.exchanges SET answer_track_id = $1 WHERE id = $2', [track.id, value.id]));
      assert.equal((await one('SELECT count(*)::int AS n FROM app.posts')).n, 5);
      await rejects(() => query('DELETE FROM app.tracks WHERE id = $1', [track.id]), '23503');
    });
    await scenario('account deletion removes personal posts, likes, matches and exchanges', async () => {
      await exchange(await match());
      await query('DELETE FROM app.users WHERE id = $1', [users[0].id]);
      for (const table of ['likes', 'matches', 'exchanges']) {
        assert.equal((await one(`SELECT count(*)::int AS n FROM app.${table}`)).n, 0);
      }
      assert.equal((await one('SELECT count(*)::int AS n FROM app.posts')).n, 4);
    });
  } finally {
    await db.close();
  }
});
