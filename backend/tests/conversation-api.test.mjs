import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';

test('authenticated questions and song answers API', async t => {
  const db = new PGlite();
  const one = async (sql, params = []) => (await db.query(sql, params)).rows[0];
  async function role(name, action) {
    await db.exec(`SET ROLE ${name}`);
    try { return await action(); } finally { await db.exec('RESET ROLE'); }
  }
  const call = async (sql, params = []) => role('authenticated', async () => (await one(sql, params)).result);
  const actAs = async user => db.query("SELECT set_config('request.jwt.claim.sub', $1, false)", [user?.auth_user_id ?? '']);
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
    const match = await one('INSERT INTO app.matches(user_a_id,user_b_id,school_id) VALUES (least($1::uuid,$2::uuid),greatest($1::uuid,$2::uuid),$3) RETURNING id', [users[0].id,users[1].id,school.id]);
    const second = await one("INSERT INTO app.tracks(provider,provider_track_id,title,artist) VALUES ('fixture','answer-2','別回答','検証') RETURNING id");
    const load = () => call('SELECT public.get_conversation($1) AS result',[match.id]);
    const send = q => call('SELECT public.send_question($1,$2) AS result',[match.id,q]);
    const answer = (id,trackId) => call('SELECT public.answer_question($1,$2) AS result',[id,trackId]);
    let exchange;
    await t.test('anonymous and missing sessions cannot call any conversation API', async () => {
      for (const sql of ["SELECT public.get_conversation(gen_random_uuid())", "SELECT public.send_question(gen_random_uuid(),'morning')", "SELECT public.answer_question(gen_random_uuid(),gen_random_uuid())"]) {
        await role('anon',()=>assert.rejects(()=>db.query(sql),e=>e.code==='42501'));
        await role('authenticated',()=>assert.rejects(()=>db.query(sql),e=>e.code==='42501'));
      }
      await role('authenticated',()=>assert.rejects(()=>db.query('SELECT app.read_conversation(gen_random_uuid())'),e=>e.code==='42501'));
    });
    await t.test('outsiders and other schools cannot read or send into a match', async () => {
      for (const user of [users[2],users[5]]) {
        await actAs(user); await assert.rejects(load,e=>e.code==='42501');await assert.rejects(()=>send('morning'),e=>e.code==='42501');
      }
      await actAs(users[0]);await assert.rejects(()=>call('SELECT public.get_conversation(gen_random_uuid()) AS result'),e=>e.code==='42501');
    });
    await t.test('member reads only their peer, enabled templates and pair exchanges', async () => {
      const c=await load();assert.equal(c.my_id,users[0].id);assert.equal(c.peer.user_id,users[1].id);
      assert.equal(c.questions.length,3);assert.deepEqual(c.exchanges,[]);
      assert.deepEqual(Object.keys(c.peer).sort(),['display_name','study_year','user_id']);
    });
    await t.test('send derives participants and repeated requests return the same exchange', async () => {
      const c=await send('morning');exchange=c.exchanges[0];
      assert.equal(exchange.sender_id,users[0].id);assert.equal(exchange.recipient_id,users[1].id);
      assert.equal(exchange.answer,null);assert.equal(exchange.answered_at,null);
      assert.equal((await send('morning')).exchanges[0].id,exchange.id);
      assert.equal((await load()).exchanges.length,1);
    });
    await t.test('unknown and disabled templates rejected; sent disabled questions remain readable and retryable', async () => {
      await assert.rejects(()=>send('free-text'),e=>e.code==='22023');
      await db.exec("UPDATE app.question_templates SET enabled=false WHERE id IN ('morning','repeat')");
      await assert.rejects(()=>send('repeat'),e=>e.code==='22023');
      const c=await load();assert.equal(c.questions.length,1);assert.equal(c.exchanges[0].question,exchange.question);
      assert.equal((await send('morning')).exchanges.length,1);
      await db.exec('UPDATE app.question_templates SET enabled=true');
    });
    await t.test('only recipient may answer; invalid exchange and track cannot change state', async () => {
      await assert.rejects(()=>answer(exchange.id,track.id),e=>e.code==='42501');
      await actAs(users[2]);await assert.rejects(()=>answer(exchange.id,track.id),e=>e.code==='42501');
      await actAs(users[1]);await assert.rejects(()=>answer('00000000-0000-0000-0000-000000000000',track.id),e=>e.code==='42501');
      await assert.rejects(()=>answer(exchange.id,'00000000-0000-0000-0000-000000000000'),e=>e.code==='22023');
      await assert.rejects(()=>answer(exchange.id,null),e=>e.code==='22023');
      assert.equal((await load()).exchanges[0].answer,null);
    });
    await t.test('song answer persists, exact retries are safe and a different answer is rejected', async () => {
      const before=await call('SELECT public.get_today_feed() AS result');
      const c=await answer(exchange.id,track.id);assert.equal(c.exchanges[0].answer.id,track.id);assert.ok(c.exchanges[0].answered_at);
      const after=await call('SELECT public.get_today_feed() AS result');
      assert.equal(after.remaining_posts,before.remaining_posts);assert.equal(after.remaining_likes,before.remaining_likes);
      const retry=await answer(exchange.id,track.id);assert.equal(retry.exchanges[0].answered_at,c.exchanges[0].answered_at);
      await assert.rejects(()=>answer(exchange.id,second.id),e=>e.code==='23505');
      await actAs(users[0]);assert.equal((await load()).exchanges[0].answer.id,track.id);
    });
    await t.test('opposite direction may send the same question, without spending daily post or like slots', async () => {
      await actAs(users[1]);const before=await call('SELECT public.get_today_feed() AS result');
      const c=await send('morning');assert.equal(c.exchanges.length,2);
      const incoming=c.exchanges.find(e=>e.sender_id===users[1].id);assert.ok(incoming);
      await actAs(users[0]);await answer(incoming.id,second.id);
      await actAs(users[1]);const after=await call('SELECT public.get_today_feed() AS result');
      assert.equal(before.remaining_posts,after.remaining_posts);assert.equal(before.remaining_likes,after.remaining_likes);
      assert.equal(after.posts.length,before.posts.length);
    });
  } finally { await db.close(); }
});
