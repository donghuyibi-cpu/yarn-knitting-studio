const cloud = require('wx-server-sdk');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const COLLECTION = 'knitting_charts';

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  const cloudId = event && event.cloudId;
  if (!cloudId) {
    return { ok: false, error: '缺少 cloudId' };
  }

  try {
    const docRes = await db.collection(COLLECTION).doc(cloudId).get();
    const doc = docRes.data;
    if (!doc || doc._openid !== OPENID) {
      return { ok: false, error: '无权限或图解不存在' };
    }

    if (doc.sourceFileId) {
      try {
        await cloud.deleteFile({ fileList: [doc.sourceFileId] });
      } catch (e) {
        // Ignore missing cloud file cleanup errors
      }
    }

    await db.collection(COLLECTION).doc(cloudId).remove();
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message || '删除失败' };
  }
};
