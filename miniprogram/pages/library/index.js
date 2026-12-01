const { listChartRecords, deleteChartRecord } = require('../../utils/chartStorage');

function formatDate(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${m}-${day} ${hh}:${mm}`;
}

function buildLibraryPreview(item) {
  const payload = item && item.payload;
  if (!payload) return { kind: 'empty' };

  if (item.type === 'colorwork' && Array.isArray(payload.grid) && Array.isArray(payload.palette)) {
    const rows = payload.grid;
    const h = rows.length;
    const w = (rows[0] && rows[0].length) || 0;
    const palette = payload.palette;
    const size = 6;
    const miniGrid = [];
    if (h > 0 && w > 0) {
      for (let r = 0; r < size; r++) {
        const srcR = Math.min(h - 1, Math.floor(((size - 1 - r) + 0.5) * h / size));
        const rowCells = [];
        for (let c = 0; c < size; c++) {
          const srcC = Math.min(w - 1, Math.floor((c + 0.5) * w / size));
          const colorIdx = rows[srcR][srcC];
          const swatch = palette[colorIdx] || palette[0];
          rowCells.push((swatch && swatch.hex) || '#EDE8E1');
        }
        miniGrid.push(rowCells);
      }
    }
    return {
      kind: 'colorwork',
      miniGrid,
      swatches: palette.slice(0, 5).map((p) => p.hex)
    };
  }

  const legend = Array.isArray(payload.legend) ? payload.legend : [];
  return {
    kind: 'pattern',
    miniSymbols: legend.slice(0, 4).map((l) => l.symbol)
  };
}

Page({
  data: {
    syncMode: 'local',
    filterType: 'all',
    list: []
  },

  onShow() {
    this.loadList();
  },

  async loadList() {
    const res = await listChartRecords(this.data.filterType);
    const list = (res.list || []).map((item) => {
      const total = Math.max(1, item.rows || 1);
      const cur = Math.min(total, Math.max(1, item.progressRow || 1));
      return {
        ...item,
        progressRow: cur,
        progressPercent: Math.round((cur / total) * 100),
        updatedLabel: formatDate(item.updatedAt),
        preview: buildLibraryPreview(item)
      };
    });
    this.setData({
      syncMode: res.mode || 'local',
      list
    });
  },

  onFilterChange(e) {
    this.setData({ filterType: e.currentTarget.dataset.type }, () => {
      this.loadList();
    });
  },

  onRefresh() {
    this.loadList();
  },

  onShowSyncTip() {
    const app = getApp();
    if (app && app.globalData && app.globalData.cloudEnabled) {
      wx.showModal({
        title: '云开发已连接',
        content: `当前环境 ID：${app.globalData.cloudEnvId}。你的图解和编织进度会自动保存在云端数据库中。`,
        showCancel: false
      });
      return;
    }
    wx.showModal({
      title: '启用云开发同步步骤',
      content: '1. 在微信开发者工具绑定真实 AppID 并开通「云开发」；\n2. 创建集合 knitting_charts；\n3. 部署 cloudfunctions 下的 3 个云函数；\n4. 将环境 ID 填入 miniprogram/config/env.js 即可。',
      showCancel: false
    });
  },

  onOpenChart(e) {
    const id = e.currentTarget.dataset.id;
    wx.navigateTo({ url: `/pages/viewer/index?id=${encodeURIComponent(id)}` });
  },

  onDeleteChart(e) {
    const idx = Number(e.currentTarget.dataset.idx);
    const target = this.data.list[idx];
    if (!target) return;

    wx.showModal({
      title: '确认删除图解',
      content: `删除后无法恢复：「${target.title}」`,
      confirmColor: '#B43C29',
      success: async (res) => {
        if (!res.confirm) return;
        await deleteChartRecord(target);
        wx.showToast({ title: '已删除', icon: 'success' });
        this.loadList();
      }
    });
  },

  goColorwork() {
    wx.switchTab({ url: '/pages/colorwork/index' });
  },

  goPattern() {
    wx.switchTab({ url: '/pages/pattern/index' });
  }
});
