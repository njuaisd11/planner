import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../src/logic.js';
const wrap = (data, id = 'x') => ({ id, data });
const cls = { title: 'Maths', category: 'School', date: '2027-02-01', repeat: 'weekly', days: [1, 3], start: '07:30', end: '08:20' };
const on = (evs, a, b) => Object.entries(L.occurrences(evs, a, b)).filter(([, v]) => v.length).map(([k]) => k);

test('weekly classes repeat on their weekdays', () => assert.deepEqual(on([wrap(cls)], '2027-02-01', '2027-02-14'), ['2027-02-01', '2027-02-03', '2027-02-08', '2027-02-10']));
test('edit one occurrence', () => {
  const r = L.editSeries(cls, '2027-02-03', 'one', { start: '10:00' });
  const o = L.occurrences([wrap(r.update), wrap(r.create, 'y')], '2027-02-01', '2027-02-08');
  assert.equal(o['2027-02-03'].length, 1); assert.equal(o['2027-02-03'][0].data.start, '10:00'); assert.equal(o['2027-02-08'][0].data.start, '07:30');
});
test('edit from a date onward', () => {
  const r = L.editSeries(cls, '2027-02-08', 'after', { start: '09:00' });
  const o = L.occurrences([wrap(r.update), wrap(r.create, 'y')], '2027-02-01', '2027-02-17');
  assert.equal(o['2027-02-03'][0].data.start, '07:30'); assert.equal(o['2027-02-10'][0].data.start, '09:00');
  assert.ok(Object.values(o).every(v => v.length < 2));
});
test('editing the whole series keeps its first date', () => assert.equal(L.editSeries(cls, '2027-02-08', 'all', { title: 'Algebra', date: '2027-02-08' }).update.date, '2027-02-01'));
test('delete one, from here on, or all', () => {
  assert.ok(L.deleteSeries(cls, '2027-02-08', 'all').remove);
  assert.deepEqual(on([wrap(L.deleteSeries(cls, '2027-02-08', 'one').update)], '2027-02-08', '2027-02-10'), ['2027-02-10']);
  assert.deepEqual(on([wrap(L.deleteSeries(cls, '2027-02-08', 'after').update)], '2027-02-08', '2027-02-28'), []);
});
test('a holiday hides classes and nothing else', () => {
  const h = { title: 'Carnival', category: 'Holiday', allDay: true, noClasses: true, date: '2027-02-08', endDate: '2027-02-10' };
  const o = L.occurrences([wrap(cls), wrap(h, 'h'), wrap({ ...cls, category: 'Debate' }, 'd')], '2027-02-08', '2027-02-10');
  assert.deepEqual(o['2027-02-08'].map(e => e.id).sort(), ['d', 'h']);
});
test('review plan is 1, 3, 7, 14, 30, 60 days', () => assert.deepEqual(L.planReviews('2027-01-01').map(r => r.due), ['2027-01-02', '2027-01-04', '2027-01-08', '2027-01-15', '2027-01-31', '2027-03-02']));
const S = { date: '2027-01-01', reviews: L.planReviews('2027-01-01') };
test('good, on time, keeps the plan', () => assert.deepEqual(L.rateReview(S, 'good', '2027-01-02').reviews.slice(1).map(r => r.due), ['2027-01-04', '2027-01-08', '2027-01-15', '2027-01-31', '2027-03-02']));
test('easy spreads, hard tightens', () => { const d = r => L.rateReview(S, r, '2027-01-02').reviews.at(-1).due; assert.ok(d('easy') > d('good')); assert.ok(d('hard') < d('good')); });
test('forgot repeats tomorrow without losing steps', () => { const r = L.rateReview(S, 'forgot', '2027-01-02'); assert.equal(r.reviews.length, 7); assert.equal(L.nextReview(r).due, '2027-01-03'); });
test('a late review moves the rest forward', () => assert.equal(L.nextReview(L.rateReview(S, 'good', '2027-01-10')).due, '2027-01-12'));
test('completed work stays in its day', () => {
  const t = [wrap({ due: '2027-03-01', status: 'done', doneOn: '2027-03-01' }), wrap({ due: '2027-03-01', status: 'todo' })];
  const a = L.dayTasks(t, '2027-03-01', '2027-03-01'), b = L.dayTasks(t, '2027-03-01', '2027-03-02');
  assert.deepEqual([a.completed.length, a.pending.length, a.overdue.length], [1, 1, 0]);
  assert.deepEqual([b.completed.length, b.pending.length, b.overdue.length], [1, 0, 1]);
});
test('a weekly habit is full at its target', () => {
  assert.equal(L.habitRate({ freq: 'weekly', target: 4, since: '2027-01-04' }, new Set(['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07']), '2027-01-04', '2027-01-10'), 1);
  assert.equal(L.habitRate({ freq: 'daily', since: '2027-01-09' }, new Set(['2027-01-09']), '2027-01-01', '2027-01-10'), 0.5);
});
test('overlapping events share the width', () => assert.deepEqual(L.layoutDay([wrap({ start: '09:00', end: '10:00' }), wrap({ start: '09:30', end: '10:30' }), wrap({ start: '11:00' })]).map(i => [i.col, i.cols]), [[0, 2], [1, 2], [0, 1]]));
test('search ignores accents', () => assert.equal(L.search([wrap({ title: 'Olimpíada OBF' }), wrap({ title: 'x' })], 'olimpiada obf').length, 1));
test('the newest edit wins', () => {
  assert.ok(L.keepLocal({ dirty: true, ts: 5 }, { client_ts: 4 })); assert.ok(!L.keepLocal({ dirty: true, ts: 3 }, { client_ts: 4 })); assert.ok(!L.keepLocal({ dirty: false, ts: 5 }, { client_ts: 4 }));
});
