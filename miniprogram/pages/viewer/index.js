const { describeColorworkRow } = require('../../utils/colorwork');
const {
  getChartRecordById,
  saveChartRecord,
  updateChartProgress
} = require('../../utils/chartStorage');
const { exportChartToAlbum } = require('../../utils/exportImage');

Page({
  data: {
    record: null,
    progressRow: 1,
    showRowGuide: true,
    currentRowInfo: { rowNumber: 1, dirHint: '', text: '' }
  },

  onLoad(options) {
    let record = null;
    if (options && options.id) {
      record = getChartRecordById(decodeURIComponent(options.id));
    }
    if (!record) {
      const app = getApp();
      record = (app && app.globalData && app.globalData.pendingChart) || null;
    }

    if (!record || !record.payload) return;

    const totalRows = Math.max(1, record.rows || record.payload.rows || 1);
    const initialRow = Math.min(totalRows, Math.max(1, record.progressRow || 1));

    this.setData(
      {
        record,
        progressRow: initialRow
      },
      () => this.refreshRowInstruction()
    );
  },

  onReady() {
    const viewer = this.selectComponent('#chartViewer');
    if (viewer && viewer.refresh) {
      viewer.refresh();
    }
  },

  refreshRowInstruction() {
    const { record, progressRow } = this.data;
    if (!record || !record.payload) return;
    const payload = record.payload;

    let info;
    if (record.type === 'colorwork') {
      info = describeColorworkRow(payload, progressRow);
    } else {
      const list = payload.rowInstructions || [];
      info = list[progressRow - 1] || {
        rowNumber: progressRow,
        dirHint: record.knittingMode === 'flat' && progressRow % 2 === 0 ? '反面·从左往右' : '正面·从右往左',
        text: ''
      };
    }

    this.setData({ currentRowInfo: info });
  },

  setActiveRow(nextRow) {
    const { record } = this.data;
    if (!record) return;
    const clamped = Math.max(1, Math.min(record.rows, nextRow));
    this.setData({ progressRow: clamped }, () => {
      this.refreshRowInstruction();
      if (record.id) {
        updateChartProgress(record.id, clamped);
      }
    });
  },

  onPrevRow() {
    this.setActiveRow(this.data.progressRow - 1);
  },

  onNextRow() {
    const { record, progressRow } = this.data;
    if (!record) return;
    if (progressRow >= record.rows) {
      this.setActiveRow(1);
      wx.showToast({ title: '已回到第 1 行', icon: 'none' });
    } else {
      this.setActiveRow(progressRow + 1);
    }
  },

  onCellTap(e) {
    const rowNumber = e.detail && e.detail.rowNumber;
    if (rowNumber) {
      this.setActiveRow(rowNumber);
    }
  },

  onGuideChange(e) {
    this.setData({ showRowGuide: Boolean(e.detail.value) });
  },

  async onSaveRecord() {
    const { record, progressRow } = this.data;
    if (!record) return;
    wx.showLoading({ title: '保存中...' });
    const res = await saveChartRecord({
      ...record,
      progressRow
    });
    wx.hideLoading();
    this.setData({ record: res.record });
    wx.showToast({
      title: res.mode === 'cloud' ? '已同步云端' : '已保存本地',
      icon: 'success'
    });
  },

  async onExportAlbum() {
    const { record } = this.data;
    if (!record || !record.payload) return;
    wx.showLoading({ title: '正在生成高清图...' });
    try {
      await exportChartToAlbum(
        record.payload,
        record.title,
        record.type === 'colorwork'
      );
      wx.hideLoading();
      wx.showToast({ title: '已保存到相册', icon: 'success' });
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: (err && err.message) || '导出失败', icon: 'none' });
    }
  }
});
