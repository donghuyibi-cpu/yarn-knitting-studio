const cloud = require('wx-server-sdk');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const COLLECTION = 'knitting_charts';

async function ensureCollection() {
  try {
    await db.createCollection(COLLECTION);
  } catch (err) {
    // Ignore if collection already exists
  }
}

/**
 * 保存或更新用户的编织图解记录
 */
exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  const chart = event && event.chart;

  if (!chart || !chart.type || !chart.title) {
    return { ok: false, error: '图解数据不完整（缺少类型或标题）' };
  }

  const now = Date.now();
  const docData = {
    _openid: OPENID,
    localId: chart.id || '',
    type: chart.type,
    title: String(chart.title).slice(0, 80),
    knittingMode: chart.knittingMode || 'flat',
    cols: Number(chart.cols) || 0,
    rows: Number(chart.rows) || 0,
    gauge: chart.gauge || { stitches: 20, rows: 26 },
    payload: chart.payload || {},
    sourceFileId: chart.sourceFileId || '',
    progressRow: Number(chart.progressRow) || 1,
    updatedAt: now
  };

  const writeDoc = async () => {
    if (chart.cloudId) {
      const existing = await db.collection(COLLECTION).doc(chart.cloudId).get();
      if (existing.data && existing.data._openid === OPENID) {
        await db.collection(COLLECTION).doc(chart.cloudId).update({
          data: docData
        });
        return { ok: true, cloudId: chart.cloudId, updatedAt: now };
      }
    }

    docData.createdAt = chart.createdAt || now;
    const res = await db.collection(COLLECTION).add({ data: docData });
    return { ok: true, cloudId: res._id, updatedAt: now };
  };

  try {
    return await writeDoc();
  } catch (err) {
    const msg = String((err && (err.errMsg || err.message)) || '');
    if (err && (err.errCode === -502005 || msg.includes('not exist'))) {
      await ensureCollection();
      try {
        return await writeDoc();
      } catch (retryErr) {
        return { ok: false, error: retryErr.message || '保存失败' };
      }
    }
    return { ok: false, error: err.message || '保存失败' };
  }
};
