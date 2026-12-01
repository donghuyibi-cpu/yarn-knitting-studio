/**
 * 图解持久化层：支持「微信小程序云开发」与「本地 Storage」无缝切换与容错回退
 */

const LOCAL_KEY = 'knitting_charts_v1';

function createLocalId() {
  return `chart_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

function getDefaultPlatform() {
  const hasWx = typeof wx !== 'undefined';
  const app = typeof getApp === 'function' ? getApp() : null;
  return {
    cloudEnabled: Boolean(app && app.globalData && app.globalData.cloudEnabled && hasWx && wx.cloud),
    getStorage: (key) => (hasWx ? wx.getStorageSync(key) : []),
    setStorage: (key, val) => {
      if (hasWx) wx.setStorageSync(key, val);
    },
    callFunction: (opts) => wx.cloud.callFunction(opts),
    uploadFile: (opts) => wx.cloud.uploadFile(opts)
  };
}

function readLocalList(platform) {
  try {
    const raw = platform.getStorage(LOCAL_KEY);
    return Array.isArray(raw) ? raw : [];
  } catch (e) {
    return [];
  }
}

function writeLocalList(platform, list) {
  try {
    platform.setStorage(LOCAL_KEY, list);
  } catch (e) {
    console.warn('本地保存图解失败:', e);
  }
}

/**
 * 保存图解（本地立即可见；若开启云开发则异步同步云数据库与云存储）
 */
async function saveChartRecord(chartInput, platformOverride) {
  const platform = platformOverride || getDefaultPlatform();
  const now = Date.now();
  const localList = readLocalList(platform);
  const existingIdx = chartInput.id
    ? localList.findIndex((item) => item.id === chartInput.id)
    : -1;

  const existing = existingIdx >= 0 ? localList[existingIdx] : null;
  const record = {
    id: (existing && existing.id) || chartInput.id || createLocalId(),
    cloudId: (existing && existing.cloudId) || chartInput.cloudId || '',
    type: chartInput.type,
    title: String(chartInput.title || '未命名图解').trim(),
    knittingMode: chartInput.knittingMode || 'flat',
    cols: Number(chartInput.cols) || 0,
    rows: Number(chartInput.rows) || 0,
    gauge: chartInput.gauge || { stitches: 20, rows: 26 },
    payload: chartInput.payload || {},
    sourceImagePath: chartInput.sourceImagePath || (existing && existing.sourceImagePath) || '',
    sourceFileId: chartInput.sourceFileId || (existing && existing.sourceFileId) || '',
    progressRow: Number(chartInput.progressRow) || (existing && existing.progressRow) || 1,
    createdAt: (existing && existing.createdAt) || chartInput.createdAt || now,
    updatedAt: now,
    syncStatus: platform.cloudEnabled ? 'syncing' : 'local_only'
  };

  if (existingIdx >= 0) {
    localList[existingIdx] = record;
  } else {
    localList.unshift(record);
  }
  writeLocalList(platform, localList);

  if (!platform.cloudEnabled) {
    return { ok: true, mode: 'local', record };
  }

  try {
    if (record.sourceImagePath && !record.sourceFileId && !record.sourceImagePath.startsWith('cloud://')) {
      const uploadRes = await platform.uploadFile({
        cloudPath: `charts/${record.id}_${now}.png`,
        filePath: record.sourceImagePath
      });
      if (uploadRes && uploadRes.fileID) {
        record.sourceFileId = uploadRes.fileID;
      }
    }

    const res = await platform.callFunction({
      name: 'saveChart',
      data: { chart: record }
    });

    const result = res && res.result;
    if (result && result.ok) {
      record.cloudId = result.cloudId;
      record.updatedAt = result.updatedAt || now;
      record.syncStatus = 'synced';
    } else {
      record.syncStatus = 'local_only';
    }
  } catch (err) {
    console.warn('云同步失败，已保留本地副本:', err);
    record.syncStatus = 'local_only';
  }

  const latestList = readLocalList(platform);
  const idx = latestList.findIndex((item) => item.id === record.id);
  if (idx >= 0) latestList[idx] = record;
  writeLocalList(platform, latestList);

  return {
    ok: true,
    mode: record.syncStatus === 'synced' ? 'cloud' : 'local',
    record
  };
}

/**
 * 获取图解列表（合并云端记录与未同步的本地草稿）
 */
async function listChartRecords(filterType = 'all', platformOverride) {
  const platform = platformOverride || getDefaultPlatform();
  const localList = readLocalList(platform);

  let merged = localList;
  let mode = 'local';

  if (platform.cloudEnabled) {
    try {
      const res = await platform.callFunction({
        name: 'listCharts',
        data: { type: 'all', limit: 100 }
      });
      const result = res && res.result;
      if (result && result.ok && Array.isArray(result.list)) {
        mode = 'cloud';
        const cloudById = new Map();
        const cloudNormalized = result.list.map((doc) => {
          const item = {
            ...doc,
            syncStatus: 'synced'
          };
          cloudById.set(item.id, item);
          return item;
        });

        // 保留仅本地存在或更新时间戳更新的本地记录
        const localOnly = localList.filter((item) => {
          const cloudMatch = cloudById.get(item.id);
          return !cloudMatch || (item.updatedAt > cloudMatch.updatedAt && item.syncStatus !== 'synced');
        });

        const localIds = new Set(localOnly.map((i) => i.id));
        merged = [
          ...localOnly,
          ...cloudNormalized.filter((i) => !localIds.has(i.id))
        ];
        merged.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
        writeLocalList(platform, merged);
      }
    } catch (err) {
      console.warn('拉取云端图解列表失败，展示本地缓存:', err);
    }
  }

  const filtered = filterType && filterType !== 'all'
    ? merged.filter((item) => item.type === filterType)
    : merged;

  return { ok: true, mode, list: filtered };
}

/**
 * 删除指定图解
 */
async function deleteChartRecord(chart, platformOverride) {
  const platform = platformOverride || getDefaultPlatform();
  const localList = readLocalList(platform).filter((item) => item.id !== chart.id);
  writeLocalList(platform, localList);

  if (platform.cloudEnabled && chart.cloudId) {
    try {
      await platform.callFunction({
        name: 'deleteChart',
        data: { cloudId: chart.cloudId }
      });
    } catch (err) {
      console.warn('删除云端图解失败:', err);
    }
  }
  return { ok: true };
}

/**
 * 获取单条记录（优先本地缓存）
 */
function getChartRecordById(id, platformOverride) {
  const platform = platformOverride || getDefaultPlatform();
  const localList = readLocalList(platform);
  return localList.find((item) => item.id === id) || null;
}

/**
 * 更新读图进度行号
 */
async function updateChartProgress(chartId, progressRow, platformOverride) {
  const platform = platformOverride || getDefaultPlatform();
  const localList = readLocalList(platform);
  const idx = localList.findIndex((item) => item.id === chartId);
  if (idx < 0) return null;

  localList[idx].progressRow = progressRow;
  localList[idx].updatedAt = Date.now();
  writeLocalList(platform, localList);

  const record = localList[idx];
  if (platform.cloudEnabled && record.cloudId) {
    try {
      await platform.callFunction({
        name: 'saveChart',
        data: { chart: record }
      });
    } catch (err) {
      console.warn('同步读图进度失败:', err);
    }
  }
  return record;
}

module.exports = {
  LOCAL_KEY,
  saveChartRecord,
  listChartRecords,
  deleteChartRecord,
  getChartRecordById,
  updateChartProgress
};
