import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dailyClock } from './mcp-clock';
test('daily date/year/hour use one instant in the configured timezone including year boundary', () => {
  const now = new Date('2027-01-01T01:30:00Z');
  assert.deepEqual(dailyClock(now, 'America/Sao_Paulo'), { date: '2026-12-31', time: '22:30' });
  assert.deepEqual(dailyClock(now, 'America/Sao_Paulo', '0001-01-01'), {
    date: '0001-01-01',
    time: '22:30',
  });
  assert.deepEqual(dailyClock(new Date('2026-12-06T03:00:00Z'), 'America/Sao_Paulo'), {
    date: '2026-12-06',
    time: '00:00',
  });
  assert.throws(() => dailyClock(now, 'invalid/zone'));
});
