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

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  const type = event && event.type;
  const limit = Math.min(Number(event && event.limit) || 50, 100);

  const query = { _openid: OPENID };
  if (type && type !== 'all') {
    query.type = type;
  }

  const fetchDocs = async () => {
    const res = await db
      .collection(COLLECTION)
      .where(query)
      .orderBy('updatedAt', 'desc')
      .limit(limit)
      .get();

    const list = (res.data || []).map((doc) => ({
      id: doc.localId || doc._id,
      cloudId: doc._id,
      type: doc.type,
      title: doc.title,
      knittingMode: doc.knittingMode || 'flat',
      cols: doc.cols,
      rows: doc.rows,
      gauge: doc.gauge,
      payload: doc.payload,
      sourceFileId: doc.sourceFileId || '',
      progressRow: doc.progressRow || 1,
      createdAt: doc.createdAt || doc.updatedAt,
      updatedAt: doc.updatedAt
    }));

    return { ok: true, list };
  };

  try {
    return await fetchDocs();
  } catch (err) {
    const msg = String((err && (err.errMsg || err.message)) || '');
    if (err && (err.errCode === -502005 || msg.includes('not exist'))) {
      await ensureCollection();
      return { ok: true, list: [] };
    }
    return { ok: false, error: err.message || '读取图解列表失败', list: [] };
  }
};
