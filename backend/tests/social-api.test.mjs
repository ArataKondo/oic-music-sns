import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';

test('authenticated likes and friends API', async t => {
  const db = new PGlite();
  const one = async (sql, params = []) => (await db.query(sql, params)).rows[0];
  async function role(name, action) {
    await db.exec(`SET ROLE ${name}`);
    try { return await action(); } finally { await db.exec('RESET ROLE'); }
  }
  const call = async (sql, params = []) => role('authenticated', async () => (await one(sql, params)).result);
  const actAs = async user => db.query("SELECT set_config('request.jwt.claim.sub', $1, false)", [user?.auth_user_id ?? '']);
  const feed = () => call('SELECT public.get_today_feed() AS result');
  const like = post => call('SELECT public.send_post_like($1) AS result', [post.id]);
  const unlike = id => call('SELECT public.cancel_post_like($1) AS result', [id]);
  try {
    await db.exec(`CREATE SCHEMA auth;
      CREATE TABLE auth.users(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text, is_anonymous boolean DEFAULT false);
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $f$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $f$;
      CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN;
      CREATE ROLE service_role NOLOGIN BYPASSRLS; CREATE ROLE supabase_auth_admin NOLOGIN;`);
    const folder = new URL('../supabase/migrations/', import.meta.url);
    for (const file of (await readdir(folder)).filter(f => f.endsWith('.sql')).sort()) await db.exec(await readFile(new URL(file, folder), 'utf8'));
    const school = await one("SELECT id FROM app.schools WHERE code='ritsumeikan'");
    const otherSchool = await one("INSERT INTO app.schools(code,name) VALUES ('other','別学校') RETURNING id");
    const track = await one("INSERT INTO app.tracks(provider,provider_track_id,title,artist) VALUES ('fixture','social','曲','検証') RETURNING id");
    const users = [], posts = [];
    for (let i = 0; i < 6; i++) {
      const auth = await one('INSERT INTO auth.users(email) VALUES ($1) RETURNING id', [`fixture${i}@ed.ritsumei.ac.jp`]);
      users.push(await one('INSERT INTO app.users(auth_user_id,school_id,display_name,study_year) VALUES ($1,$2,$3,1) RETURNING *', [auth.id, i === 5 ? otherSchool.id : school.id, `利用者${i}`]));
      posts.push(await one('INSERT INTO app.posts(author_id,school_id,track_id) VALUES ($1,$2,$3) RETURNING *', [users[i].id, users[i].school_id, track.id]));
    }
    let firstLike, secondLike;
    await t.test('rejects anonymous, missing profile, and private helper access', async () => {
      for (const fn of ['send_post_like','cancel_post_like']) {
        await role('anon', () => assert.rejects(() => db.query(`SELECT public.${fn}(gen_random_uuid())`), e => e.code === '42501'));
        await assert.rejects(() => call(`SELECT public.${fn}(gen_random_uuid()) AS result`), e => e.code === '42501');
      }
      await role('authenticated', () => assert.rejects(() => db.query('SELECT app.social_state()'), e => e.code === '42501'));
      const auth = await one("INSERT INTO auth.users(email) VALUES ('no-profile@ed.ritsumei.ac.jp') RETURNING id");
      await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)",[auth.id]);
      await assert.rejects(() => like(posts[1]), e => e.code === '42501');
    });
    await t.test('rejects self, cross-school, unknown and yesterday posts without consuming', async () => {
      await actAs(users[0]);
      for (const post of [posts[0],posts[5],{id:'00000000-0000-0000-0000-000000000000'}]) await assert.rejects(() => like(post),e => e.code === '22023');
      await db.exec('ALTER TABLE app.posts DISABLE TRIGGER prepare_post');
      try { await db.query('UPDATE app.posts SET posted_on=app.japan_today()-1 WHERE id=$1',[posts[4].id]); }
      finally { await db.exec('ALTER TABLE app.posts ENABLE TRIGGER prepare_post'); }
      await assert.rejects(() => like(posts[4]), e => e.code === '22023');
      assert.equal((await feed()).remaining_likes,3);
    });
    await t.test('send and duplicate retry spend one slot, one-way does not match', async () => {
      const sent = await like(posts[1]); firstLike = sent.likes[0].id;
      assert.equal(sent.remaining_likes,2); assert.equal(sent.likes.length,1); assert.deepEqual(sent.friends,[]);
      assert.equal((await like(posts[1])).likes[0].id,firstLike);
      assert.equal((await feed()).remaining_likes,2);
    });
    await t.test('cannot cancel someone else’s like', async () => {
      await actAs(users[1]);
      await assert.rejects(() => unlike(firstLike),e => e.code === '22023');
      assert.equal((await feed()).remaining_likes,3);
    });
    await t.test('reciprocal send establishes exactly one friend visible to both', async () => {
      const state = await like(posts[0]);
      assert.equal(state.friends.length,1); assert.equal(state.friends[0].user_id,users[0].id);
      assert.deepEqual(Object.keys(state.friends[0]).sort(),['display_name','match_id','study_year','user_id']);
      await actAs(users[0]);
      assert.equal((await feed()).friends[0].user_id,users[1].id);
      assert.equal((await like(posts[1])).friends.length,1);
    });
    await t.test('cancel is retryable, never refunds and never removes an established match', async () => {
      const state = await unlike(firstLike);
      assert.equal(state.remaining_likes,2); assert.equal(state.likes.length,0); assert.equal(state.friends.length,1);
      assert.equal((await unlike(firstLike)).remaining_likes,2);
    });
    await t.test('resend spends another slot, and an old cancellation cannot cancel it', async () => {
      const state = await like(posts[1]);secondLike=state.likes[0].id;
      assert.notEqual(secondLike,firstLike); assert.equal(state.remaining_likes,1);
      const after = await unlike(firstLike);
      assert.equal(after.likes[0].id,secondLike);assert.equal(after.remaining_likes,1);
    });
    await t.test('fourth send fails, exhausted slots still allow cancellation and duplicate retries', async () => {
      assert.equal((await like(posts[2])).remaining_likes,0);
      await assert.rejects(() => like(posts[3]),e=>e.code==='23514');
      assert.equal((await like(posts[1])).remaining_likes,0);
      assert.equal((await unlike(secondLike)).remaining_likes,0);
      await assert.rejects(() => like(posts[1]),e=>e.code==='23514');
      const state=await feed(); assert.equal(state.likes.length,1);assert.equal(state.friends.length,1);
    });
    await t.test('next Japan day resets quota and keeps friends but hides yesterday active likes', async () => {
      await db.exec("CREATE OR REPLACE FUNCTION app.japan_today() RETURNS date LANGUAGE sql STABLE SET search_path='' AS $$ SELECT (statement_timestamp() AT TIME ZONE 'Asia/Tokyo')::date + 1 $$");
      const state=await feed();assert.equal(state.remaining_likes,3);assert.equal(state.likes.length,0);
      assert.equal(state.posts.length,0);assert.equal(state.friends.length,1);
      await actAs(users[5]);assert.deepEqual((await feed()).friends,[]);
    });
  } finally { await db.close(); }
});
