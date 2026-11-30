import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';

test('Supabase migrations: auth linkage and backend-only access', async t => {
  const db = new PGlite();
  const one = async (sql, values = []) => (await db.query(sql, values)).rows[0];
  const asRole = async (role, fn) => {
    await db.exec(`SET ROLE ${role}`);
    try { return await fn(); }
    finally { await db.exec('RESET ROLE'); }
  };
  try {
    // Only emulate Supabase's pre-existing DB objects. This is not an Auth service test.
    await db.exec(`CREATE SCHEMA auth;
      CREATE TABLE auth.users(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text, is_anonymous boolean DEFAULT false);
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $f$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $f$;
      CREATE ROLE anon NOLOGIN;
      CREATE ROLE authenticated NOLOGIN;
      CREATE ROLE service_role NOLOGIN BYPASSRLS;`);
    await db.exec('CREATE ROLE supabase_auth_admin NOLOGIN;');
    const folder = new URL('../supabase/migrations/', import.meta.url);
    for (const file of (await readdir(folder)).filter(name => name.endsWith('.sql')).sort()) {
      await db.exec(await readFile(new URL(file, folder), 'utf8'));
    }
    await t.test('signup hook allows only exact student domain and rejects malformed or anonymous signups', async () => {
      for (const email of ['student@ed.ritsumei.ac.jp', 'STUDENT@ED.RITSUMEI.AC.JP']) {
        assert.deepEqual((await one('SELECT app.restrict_student_signup($1::jsonb) AS result', [JSON.stringify({ user: { email } })])).result, {});
      }
      for (const email of [null, '', 'student@gmail.com', 'student@fc.ritsumei.ac.jp', 'student@ed.ritsumei.ac.jp.evil.test', 'student@@ed.ritsumei.ac.jp', 'a..b@ed.ritsumei.ac.jp']) {
        assert.equal((await one('SELECT app.restrict_student_signup($1::jsonb) AS result', [JSON.stringify({ user: { email } })])).result.error.http_code, 403);
      }
      assert.equal((await one('SELECT app.restrict_student_signup($1::jsonb) AS result', [JSON.stringify({ user: { email: 'student@ed.ritsumei.ac.jp', is_anonymous: true } })])).result.error.http_code, 403);
    });
    await t.test('profile API isolates users, validates and updates idempotently', async () => {
      await asRole('anon', () => assert.rejects(() => db.query('SELECT public.get_my_profile()'), e => e.code === '42501'));
      await asRole('authenticated', () => assert.rejects(() => db.query('SELECT public.get_my_profile()'), e => e.code === '42501'));
      const a = await one("INSERT INTO auth.users(email) VALUES ('fixture-a@ed.ritsumei.ac.jp') RETURNING id");
      const b = await one("INSERT INTO auth.users(email) VALUES ('fixture-b@gmail.com') RETURNING id");
      await db.query("SELECT set_config('request.jwt.claim.sub', $1, false)", [a.id]);
      await asRole('authenticated', async () => {
        assert.equal((await one('SELECT public.get_my_profile() AS p')).p, null);
        await assert.rejects(() => db.query("SELECT public.save_my_profile('　 ', 1)"), e => e.code === '22023');
        await assert.rejects(() => db.query("SELECT public.save_my_profile('Aoi', 7)"), e => e.code === '22023');
        for (const year of ['NULL', '0', '5', '6']) {
          await assert.rejects(() => db.query(`SELECT public.save_my_profile('名前', ${year})`), e => e.code === '22023');
        }
        await assert.rejects(() => db.query("SELECT public.save_my_profile(repeat('名', 41), 1)"), e => e.code === '22023');
        const first = (await one("SELECT public.save_my_profile('  好きな名前🎵  ', 4) AS p")).p;
        assert.equal(first.display_name, '好きな名前🎵');
        assert.equal(first.study_year, 4);
        const next = (await one("SELECT public.save_my_profile('Ren', 1) AS p")).p;
        assert.equal(first.id, next.id); assert.equal(next.display_name, 'Ren'); assert.equal(next.study_year, 1);
        assert.equal((await one('SELECT public.get_my_profile() AS p')).p.id, first.id);
        await assert.rejects(() => db.query('SELECT * FROM app.users'), e => e.code === '42501');
      });
      await db.query("SELECT set_config('request.jwt.claim.sub', $1, false)", [b.id]);
      await asRole('authenticated', async () => {
        assert.equal((await one('SELECT public.get_my_profile() AS p')).p, null);
        await assert.rejects(() => db.query("SELECT public.save_my_profile('Aoi', 1)"), e => e.code === '42501');
      });
      await db.query("SELECT set_config('request.jwt.claim.sub', '', false)");
    });
    const school = await one("INSERT INTO app.schools(code, name) VALUES ('fixture', '検証用学校') RETURNING *");
    const identities = [];
    const users = [];
    for (let i = 0; i < 3; i++) {
      identities.push(await one('INSERT INTO auth.users DEFAULT VALUES RETURNING id'));
      users.push(await one(`INSERT INTO app.users(school_id, display_name, auth_user_id, study_year)
        VALUES ($1, $2, $3, 1) RETURNING *`, [school.id, `検証${i}`, identities[i].id]));
    }
    await t.test('every app table has RLS enabled', async () => {
      const { rows } = await db.query(`SELECT c.relname, c.relrowsecurity FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'app' AND c.relkind = 'r'`);
      assert.equal(rows.length, 9);
      assert.ok(rows.every(row => row.relrowsecurity));
    });
    await t.test('missing, nonexistent and duplicate Auth identities are rejected', async () => {
      await assert.rejects(() => db.query('INSERT INTO app.users(school_id, display_name) VALUES ($1, $2)',
        [school.id, '未認証']), error => error.code === '23502');
      await assert.rejects(() => db.query(`INSERT INTO app.users(school_id, display_name, auth_user_id, study_year)
        VALUES ($1, '不明', gen_random_uuid(), 1)`, [school.id]), error => error.code === '23503');
      await assert.rejects(() => db.query(`INSERT INTO app.users(school_id, display_name, auth_user_id, study_year)
        VALUES ($1, '重複', $2, 1)`, [school.id, identities[0].id]), error => error.code === '23505');
    });
    await t.test('anonymous and signed-in clients cannot read private tables or call helpers', async () => {
      for (const role of ['anon', 'authenticated']) {
        await asRole(role, async () => {
          await assert.rejects(() => db.query('SELECT * FROM app.users'), error => error.code === '42501');
          await assert.rejects(() => db.query('SELECT app.japan_today()'), error => error.code === '42501');
        });
      }
    });
    await t.test('RLS still denies rows and writes if client grants are accidentally added', async () => {
      await db.exec('GRANT USAGE ON SCHEMA app TO authenticated; GRANT SELECT, INSERT ON app.schools TO authenticated;');
      try {
        await asRole('authenticated', async () => {
          assert.equal((await db.query('SELECT * FROM app.schools')).rows.length, 0);
          await assert.rejects(() => db.query("INSERT INTO app.schools(code, name) VALUES ('bad', '不許可')"),
            error => error.code === '42501');
        });
      } finally {
        await db.exec('REVOKE ALL ON app.schools FROM authenticated; REVOKE ALL ON SCHEMA app FROM authenticated;');
      }
    });
    await t.test('trusted backend can post, mutually match, send and answer', async () => {
      await asRole('service_role', async () => {
        const track = await one(`INSERT INTO app.tracks(provider, provider_track_id, title, artist)
          VALUES ('fixture', '1', '試験曲', '試験アーティスト') RETURNING *`);
        const posts = [];
        for (const user of users.slice(0, 2)) {
          posts.push(await one(`INSERT INTO app.posts(author_id, school_id, track_id)
            VALUES ($1, $2, $3) RETURNING *`, [user.id, school.id, track.id]));
        }
        await db.query('INSERT INTO app.likes(sender_id, post_id) VALUES ($1, $2)', [users[0].id, posts[1].id]);
        await db.query('INSERT INTO app.likes(sender_id, post_id) VALUES ($1, $2)', [users[1].id, posts[0].id]);
        const match = await one('SELECT * FROM app.matches');
        assert.ok(match.id);
        const exchange = await one(`INSERT INTO app.exchanges(match_id, sender_id, recipient_id, question_id)
          VALUES ($1, $2, $3, 'morning') RETURNING *`, [match.id, users[0].id, users[1].id]);
        await db.query('UPDATE app.exchanges SET answer_track_id = $1 WHERE id = $2', [track.id, exchange.id]);
        assert.ok((await one('SELECT answered_at FROM app.exchanges')).answered_at);
      });
    });
    await t.test('post RPC authenticates, isolates schools and days, and retries safely', async () => {
      const call = async (sql, params = []) => asRole('authenticated', () => one(sql, params));
      for (const sql of ['SELECT public.get_today_feed()', 'SELECT public.get_post_tracks()', 'SELECT public.post_today_track(NULL)']) {
        await asRole('anon', () => assert.rejects(() => db.query(sql), e => e.code === '42501'));
        await assert.rejects(() => call(sql), e => e.code === '42501');
      }
      const track = await one("SELECT id FROM app.tracks LIMIT 1");
      const other = await one("INSERT INTO app.tracks(provider,provider_track_id,title,artist) VALUES ('fixture','2','別曲','検証') RETURNING id");
      const identity = await one("INSERT INTO auth.users(email) VALUES ('poster@ed.ritsumei.ac.jp') RETURNING id");
      await db.query("SELECT set_config('request.jwt.claim.sub', $1, false)", [identity.id]);
      await assert.rejects(() => call('SELECT public.get_today_feed()'), e => e.code === '42501');
      const person = (await call("SELECT public.save_my_profile('投稿者', 2) AS p")).p;
      assert.equal((await call('SELECT public.get_today_feed() AS f')).f.posts.length, 0);
      assert.equal((await call('SELECT public.get_today_feed() AS f')).f.remaining_posts, 1);
      assert.equal((await call('SELECT public.get_post_tracks() AS tracks')).tracks.length, 2);
      await assert.rejects(() => call('SELECT public.post_today_track(gen_random_uuid())'), e => e.code === '22023');
      await assert.rejects(() => call('SELECT public.post_today_track(NULL)'), e => e.code === '22023');
      const first = (await call('SELECT public.post_today_track($1) AS f', [track.id])).f;
      assert.equal(first.remaining_posts, 0); assert.equal(first.posts.length, 1);
      assert.equal(first.posts[0].author_id, person.id); assert.equal(first.posts[0].track.id, track.id);
      assert.equal(first.day, (await one('SELECT app.japan_today()::text AS day')).day);
      assert.equal((await call('SELECT public.post_today_track($1) AS f', [track.id])).f.posts[0].id, first.posts[0].id);
      await assert.rejects(() => call('SELECT public.post_today_track($1)', [other.id]), e => e.code === '23505');
      const peerIdentity = await one("INSERT INTO auth.users(email) VALUES ('peer@ed.ritsumei.ac.jp') RETURNING id");
      await db.query("SELECT set_config('request.jwt.claim.sub', $1, false)", [peerIdentity.id]);
      const peer = (await call("SELECT public.save_my_profile('相手', 1) AS p")).p;
      assert.equal((await call('SELECT public.get_today_feed() AS f')).f.posts[0].author_id, person.id);
      await db.exec('ALTER TABLE app.posts DISABLE TRIGGER prepare_post');
      try {
        await db.query('INSERT INTO app.posts(author_id, school_id, track_id, posted_on) SELECT id, school_id, $1, app.japan_today()-1 FROM app.users WHERE id=$2', [track.id, peer.id]);
      } finally { await db.exec('ALTER TABLE app.posts ENABLE TRIGGER prepare_post'); }
      assert.equal((await call('SELECT public.get_today_feed() AS f')).f.posts.length, 1);
      assert.equal((await call('SELECT public.get_today_feed() AS f')).f.remaining_posts, 1);
      const next = (await call('SELECT public.post_today_track($1) AS f', [other.id])).f;
      assert.equal(next.posts.length, 2); assert.equal(next.remaining_posts, 0);
      assert.equal((await one('SELECT count(*)::int AS n FROM app.posts WHERE author_id=$1', [peer.id])).n, 2);
      await db.query("SELECT set_config('request.jwt.claim.sub', '', false)");
    });
    await t.test('iTunes registration and global gate are service-only, validated and idempotent', async () => {
      for (const role of ['anon','authenticated']) {
        await asRole(role, async()=>{
          for (const sql of ["SELECT public.reserve_itunes_request()", "SELECT public.get_cached_itunes_track('123')", "SELECT public.register_itunes_track('123','曲','作者',NULL,'https://music.apple.com/jp/song/123')"]) {
            await assert.rejects(()=>db.query(sql),e=>e.code==='42501');
          }
        });
      }
      await asRole('service_role', async()=>{
        assert.equal((await one('SELECT public.reserve_itunes_request() AS allowed')).allowed,true);
        assert.equal((await one('SELECT public.reserve_itunes_request() AS allowed')).allowed,false);
        assert.equal((await one("SELECT public.get_cached_itunes_track('123') AS t")).t,null);
        await assert.rejects(()=>db.query("SELECT public.register_itunes_track('123','曲','作者',NULL,'https://evil.test/123')"),e=>e.code==='22023');
        const first=(await one("SELECT public.register_itunes_track('123','曲','作者',NULL,'https://music.apple.com/jp/song/123') AS t")).t;
        const next=(await one("SELECT public.register_itunes_track('123','曲更新','作者',NULL,'https://music.apple.com/jp/song/123') AS t")).t;
        assert.equal(first.id,next.id);assert.equal(next.title,'曲更新');
      });
    });
    await t.test('iTunes search cache expires, stores empty results, and is inaccessible to clients', async () => {
      const key='a'.repeat(64), other='b'.repeat(64);
      for(const role of ['anon','authenticated']) await asRole(role,async()=>{
        await assert.rejects(()=>db.query('SELECT public.get_itunes_search_cache($1)',[key]),e=>e.code==='42501');
        await assert.rejects(()=>db.query("SELECT public.save_itunes_search_cache($1,'[]')",[key]),e=>e.code==='42501');
        await assert.rejects(()=>db.query('SELECT * FROM integrations.itunes_search_cache'),e=>e.code==='42501');
      });
      await asRole('service_role',async()=>{
        assert.equal((await one('SELECT public.get_itunes_search_cache($1) AS c',[key])).c,null);
        await db.query("SELECT public.save_itunes_search_cache($1,'[]')",[key]);
        assert.deepEqual((await one('SELECT public.get_itunes_search_cache($1) AS c',[key])).c,[]);
        await assert.rejects(()=>db.query("SELECT public.save_itunes_search_cache('bad','[]')"),e=>e.code==='23514');
        await assert.rejects(()=>db.query("SELECT public.save_itunes_search_cache($1,'{}')",[key]));
      });
      await db.query("UPDATE integrations.itunes_search_cache SET expires_at=statement_timestamp()-interval '1 second' WHERE cache_key=$1",[key]);
      await asRole('service_role',async()=>{
        assert.equal((await one('SELECT public.get_itunes_search_cache($1) AS c',[key])).c,null);
        await db.query("SELECT public.save_itunes_search_cache($1,'[]')",[other]);
      });
      assert.equal((await one('SELECT count(*)::int AS n FROM integrations.itunes_search_cache WHERE cache_key=$1',[key])).n,0);
      assert.equal((await one("SELECT expires_at > statement_timestamp()+interval '14 minutes' AS fresh FROM integrations.itunes_search_cache WHERE cache_key=$1",[other])).fresh,true);
    });
    await t.test('deleting Supabase Auth identity cascades through business data', async () => {
      await db.query('DELETE FROM auth.users WHERE id = $1', [identities[0].id]);
      assert.equal((await one('SELECT count(*)::int AS n FROM app.users WHERE id = $1', [users[0].id])).n, 0);
      for (const table of ['likes', 'matches', 'exchanges']) {
        assert.equal((await one(`SELECT count(*)::int AS n FROM app.${table}`)).n, 0);
      }
    });
  } finally {
    await db.close();
  }
});
