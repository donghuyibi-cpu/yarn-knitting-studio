const test = require('node:test');
const assert = require('node:assert/strict');
const {
  saveChartRecord,
  listChartRecords,
  deleteChartRecord,
  updateChartProgress
} = require('../miniprogram/utils/chartStorage');

function createMockPlatform({ cloudEnabled = false, failCloud = false } = {}) {
  const localStore = new Map();
  const cloudDb = new Map();
  let seq = 1;

  return {
    cloudEnabled,
    getStorage: (key) => localStore.get(key) || [],
    setStorage: (key, val) => localStore.set(key, JSON.parse(JSON.stringify(val))),
    uploadFile: async ({ cloudPath }) => {
      if (failCloud) throw new Error('network error');
      return { fileID: `cloud://mock/${cloudPath}` };
    },
    callFunction: async ({ name, data }) => {
      if (failCloud) throw new Error('cloud timeout');
      if (name === 'saveChart') {
        const c = data.chart;
        const cloudId = c.cloudId || `doc_${seq++}`;
        cloudDb.set(cloudId, { ...c, _id: cloudId });
        return { result: { ok: true, cloudId, updatedAt: c.updatedAt } };
      }
      if (name === 'listCharts') {
        const list = Array.from(cloudDb.values()).map((doc) => ({
          ...doc,
          id: doc.localId || doc.id,
          cloudId: doc._id
        }));
        return { result: { ok: true, list } };
      }
      if (name === 'deleteChart') {
        cloudDb.delete(data.cloudId);
        return { result: { ok: true } };
      }
      return { result: { ok: false } };
    }
  };
}

test('chartStorage works in local-only mode when CloudBase is not configured', async () => {
  const platform = createMockPlatform({ cloudEnabled: false });

  const saved = await saveChartRecord({
    type: 'pattern',
    title: '麻花测试',
    cols: 30,
    rows: 20,
    payload: { cols: 30, rows: 20 }
  }, platform);

  assert.equal(saved.mode, 'local');
  assert.equal(saved.record.syncStatus, 'local_only');

  await updateChartProgress(saved.record.id, 8, platform);
  const listed = await listChartRecords('pattern', platform);
  assert.equal(listed.list.length, 1);
  assert.equal(listed.list[0].progressRow, 8);

  await deleteChartRecord(saved.record, platform);
  const afterDelete = await listChartRecords('all', platform);
  assert.equal(afterDelete.list.length, 0);
});

test('chartStorage syncs to CloudBase and gracefully falls back if cloud fails', async () => {
  const cloudPlatform = createMockPlatform({ cloudEnabled: true });

  const saved = await saveChartRecord({
    type: 'colorwork',
    title: '云端提花测试',
    cols: 40,
    rows: 40,
    sourceImagePath: '/tmp/heart.png',
    payload: { cols: 40, rows: 40 }
  }, cloudPlatform);

  assert.equal(saved.mode, 'cloud');
  assert.equal(saved.record.syncStatus, 'synced');
  assert.ok(saved.record.cloudId);
  assert.ok(saved.record.sourceFileId.startsWith('cloud://mock/'));

  const listed = await listChartRecords('colorwork', cloudPlatform);
  assert.equal(listed.mode, 'cloud');
  assert.equal(listed.list.length, 1);

  // Simulate offline / cloud error on next save
  const offlinePlatform = { ...cloudPlatform, callFunction: async () => { throw new Error('offline'); } };
  const offlineSave = await saveChartRecord({
    type: 'pattern',
    title: '离线草稿',
    cols: 20,
    rows: 10,
    payload: { cols: 20, rows: 10 }
  }, offlinePlatform);

  assert.equal(offlineSave.mode, 'local');
  assert.equal(offlineSave.record.syncStatus, 'local_only');

  // Re-listing online should keep both synced cloud record and unsynced local draft
  const merged = await listChartRecords('all', cloudPlatform);
  assert.equal(merged.list.length, 2);
});
