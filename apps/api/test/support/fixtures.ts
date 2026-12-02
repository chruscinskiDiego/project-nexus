import { createHash, randomUUID } from 'node:crypto';
import type { Pool } from 'pg';

export const syntheticVector = `[${Array.from({ length: 768 }, (_, i) => (i === 0 ? 1 : 0)).join(',')}]`;
export const syntheticHash = () => createHash('sha256').update(randomUUID()).digest('hex');

export async function insertUser(pool: Pool) {
  const { rows } = await pool.query<{ id: string }>(
    'INSERT INTO users (google_id, email) VALUES ($1, $2) RETURNING id',
    [randomUUID(), `${randomUUID()}@example.test`],
  );

  return rows[0].id;
}

export async function insertDocument(pool: Pool, userId: string) {
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO documents (user_id,r2_key,title,content_hash,environment)
     VALUES ($1,$2,'Fixture',$3,'test') RETURNING id`,
    [userId, randomUUID(), syntheticHash()],
  );

  return rows[0].id;
}
