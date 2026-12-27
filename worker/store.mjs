/* The same small set of commands that Netlify Blobs had, kept in one table of a Cloudflare D1 database.
   `space` keeps reviews and visits apart. */
const TABLE = 'CREATE TABLE IF NOT EXISTS blobs (space TEXT NOT NULL, key TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY (space, key)) WITHOUT ROWID';
export function makeStore(db, space) {
  /* the table is created the first time somebody needs it */
  const run = async (how, sql, ...args) => {
    const go = () => db.prepare(sql).bind(...args)[how]();
    try { return await go(); } catch (e) { if (!/no such table/i.test(String(e && e.message))) throw e; await db.prepare(TABLE).run(); return go(); }
  };
  return {
    async list({ prefix }) { /* "~" sorts after every letter and digit used in keys */
      const r = await run('all', 'SELECT key FROM blobs WHERE space = ? AND key >= ? AND key < ? ORDER BY key', space, prefix, prefix + '~');
      return { blobs: r.results };
    },
    async get(key) { const r = await run('first', 'SELECT value FROM blobs WHERE space = ? AND key = ?', space, key); return r ? JSON.parse(r.value) : null; },
    async setJSON(key, value, { onlyIfNew } = {}) {
      await run('run', `INSERT INTO blobs (space, key, value) VALUES (?, ?, ?) ON CONFLICT (space, key) DO ${onlyIfNew ? 'NOTHING' : 'UPDATE SET value = excluded.value'}`, space, key, JSON.stringify(value));
    },
    /* many new records in one go; records that are already there stay as they are */
    async addAll(pairs) {
      for (let i = 0; i < pairs.length; i += 500)
        await run('run', "INSERT INTO blobs (space, key, value) SELECT ?, json_extract(j.value, '$[0]'), json_extract(j.value, '$[1]') FROM json_each(?) AS j WHERE true ON CONFLICT (space, key) DO NOTHING",
          space, JSON.stringify(pairs.slice(i, i + 500).map(([k, v]) => [k, JSON.stringify(v)])));
    },
    async delete(key) { await run('run', 'DELETE FROM blobs WHERE space = ? AND key = ?', space, key); },
  };
}
