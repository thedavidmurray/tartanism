import { test } from 'node:test';
import assert from 'node:assert/strict';
import { exportSubject, mediaFilename, mediaSuccess, createExportGate } from '../../src/ui/export-state.js';

const a = { id: 'a', threadcount: 'R4 B4' }, b = { id: 'b', threadcount: 'G8 B8' }, c = { id: 'c' };
const state = () => ({ viewed: b, selected: new Set(['a']), kept: [c], byId: new Map([['a', a]]), litter: [a, b] });

test('viewed individual overrides a different selected parent and most recently kept sett', () => {
  assert.equal(exportSubject(state()), b);
  assert.equal(exportSubject({ ...state(), viewed: null }), a);
  assert.equal(exportSubject({ ...state(), viewed: null, selected: new Set(['missing']) }), c);
  assert.equal(exportSubject({ ...state(), viewed: null, selected: new Set(), kept: [] }), a);
  assert.equal(exportSubject({ ...state(), viewed: null, selected: new Set(), kept: [], litter: [] }), null);
});

test('one export at a time across card and MP4; captured subject survives selection changes', async () => {
  const events = [];
  const gate = createExportGate((active) => events.push(active?.kind || 'idle'));
  let finish, actualSubject;
  const current = state();
  const job = gate.run('loop', exportSubject(current), async (subject) => {
    await new Promise((resolve) => { finish = resolve; });
    actualSubject = subject;
  });
  current.viewed = a;
  current.selected.clear();
  assert.equal(await gate.run('card', c, () => assert.fail('concurrent export ran')), false);
  assert.equal(gate.active.subject, b);
  finish();
  assert.equal(await job, true);
  assert.equal(actualSubject, b);
  assert.deepEqual(events, ['loop', 'idle']);
  assert.equal(await gate.run('card', c, async () => {}), true);
});

test('export lock resets after errors and does not lock on absent subject', async () => {
  const gate = createExportGate();
  await assert.rejects(gate.run('loop', a, async () => { throw new Error('encoder failed'); }));
  assert.equal(gate.active, null);
  assert.equal(await gate.run('card', null, () => assert.fail()), false);
  assert.equal(await gate.run('card', b, async () => {}), true);
});

test('filenames are bounded basenames even for names containing separators or non-Latin text', () => {
  assert.equal(mediaFilename({ name: '../../my/set:tt\\hello' }, 'png'), 'tartanism-my-set-tt-hello.png');
  assert.equal(mediaFilename({ name: '💛 /' }, 'mp4'), 'tartanism-sett.mp4');
  assert.ok(mediaFilename({ name: 'a'.repeat(200) }, 'png').length < 90);
});

test('download and partial native sharing outcomes never claim a browser Photos save', () => {
  assert.equal(mediaSuccess('Card', { destination: 'download' }), 'Card download started');
  assert.equal(mediaSuccess('Loop', { destination: 'photos', shared: true }), 'Loop saved to Photos');
  assert.equal(mediaSuccess('Card', { destination: 'photos', shared: false }), 'Card saved to Photos. Sharing was not completed.');
});
