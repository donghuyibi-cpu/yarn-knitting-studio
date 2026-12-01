const {
  MOTIF_CATEGORIES,
  MOTIFS,
  MOTIF_MAP,
  PRESET_COMBOS,
  parseStitchToken
} = require('../../utils/stitchLibrary');
const { generatePatternChart, expandComboUnit } = require('../../utils/patternEngine');
const { saveChartRecord } = require('../../utils/chartStorage');
const { exportChartToAlbum } = require('../../utils/exportImage');

const MINI_SYMBOL_MAP = {
  K: '|',
  P: '—',
  YO: '○',
  K2TOG: '╱',
  SSK: '╲',
  SK2P: '△',
  SL: 'V'
};

function buildMotifPreviewRows(motif) {
  const rows = (motif && motif.rows) || [];
  if (rows.length === 0) return [];
  const maxRows = Math.min(4, rows.length);
  const startRow = Math.max(0, rows.length - maxRows);
  const out = [];
  for (let r = rows.length - 1; r >= startRow; r--) {
    const row = rows[r] || [];
    const cols = Math.min(5, row.length);
    const cells = [];
    for (let c = 0; c < cols; c++) {
      const parsed = parseStitchToken(row[c]);
      let sym = MINI_SYMBOL_MAP[parsed.code];
      if (!sym) {
        sym = parsed.code && parsed.code.startsWith('C') ? '✕' : '·';
      }
      cells.push({
        sym,
        isSpecial: parsed.code !== 'K' && parsed.code !== 'P'
      });
    }
    out.push(cells);
  }
  return out;
}

const DECORATED_MOTIFS = MOTIFS.map((m) => ({
  ...m,
  previewRows: buildMotifPreviewRows(m)
}));

let uidSeed = 1;

function hydrateSelectedItems(items) {
  return (items || [])
    .filter((it) => MOTIF_MAP[it.motifId])
    .map((it) => {
      const m = MOTIF_MAP[it.motifId];
      return {
        uid: `m_${uidSeed++}`,
        motifId: m.id,
        name: m.name,
        width: m.width,
        height: m.height,
        repeat: it.repeat || 1
      };
    });
}

Page({
  data: {
    presets: PRESET_COMBOS,
    activePresetId: 'aran_classic',
    categories: MOTIF_CATEGORIES,
    activeCategory: 'all',
    filteredMotifs: DECORATED_MOTIFS,
    paddingOptions: [
      { id: 'P', label: '全反针' },
      { id: 'K', label: '全正针' },
      { id: 'seed', label: '单桂花' },
      { id: 'moss', label: '双桂花' }
    ],
    borderRowOptions: [0, 4, 6, 8],
    borderMotifOptions: [
      { id: 'rib_1x1', label: '1×1单罗纹' },
      { id: 'rib_2x2', label: '2×2双罗纹' },
      { id: 'garter', label: '搓板针' }
    ],
    totalStitches: '36',
    totalRows: '24',
    layoutMode: 'center',
    knittingMode: 'flat',
    selvedgeStitches: '1',
    gapStitches: '2',
    gapStitch: 'P',
    paddingStitch: 'moss',
    bottomBorderRows: 4,
    bottomBorderMotifId: 'rib_1x1',
    selectedItems: [],
    comboUnitWidth: 0,
    chart: null,
    chartTitle: '对称麻花 + 树叶镂空',
    savedId: '',
    showInstructions: false,
    showDetailParams: false
  },

  onLoad() {
    this.applyPresetById('aran_classic');
  },

  applyPresetById(presetId) {
    const preset = PRESET_COMBOS.find((p) => p.id === presetId) || PRESET_COMBOS[0];
    const selectedItems = hydrateSelectedItems(preset.items);
    this.setData(
      {
        activePresetId: preset.id,
        totalStitches: String(preset.totalStitches),
        totalRows: String(preset.totalRows),
        layoutMode: preset.layoutMode,
        knittingMode: 'flat',
        selvedgeStitches: String(preset.selvedgeStitches),
        gapStitches: String(preset.gapStitches),
        gapStitch: preset.gapStitch,
        paddingStitch: preset.paddingStitch,
        bottomBorderRows: preset.bottomBorderRows,
        bottomBorderMotifId: preset.bottomBorderMotifId,
        selectedItems,
        chartTitle: preset.name,
        savedId: ''
      },
      () => {
        this.updateUnitWidth();
        this.onGenerate();
      }
    );
  },

  onApplyPreset(e) {
    this.applyPresetById(e.currentTarget.dataset.id);
  },

  onInputField(e) {
    const key = e.currentTarget.dataset.key;
    this.setData({ [key]: e.detail.value }, () => {
      if (key === 'gapStitches') this.updateUnitWidth();
    });
  },

  onSetParam(e) {
    const { key, val } = e.currentTarget.dataset;
    this.setData({ [key]: val });
  },

  onPickBorderRows(e) {
    this.setData({ bottomBorderRows: Number(e.currentTarget.dataset.rows) });
  },

  onCategoryChange(e) {
    const cat = e.currentTarget.dataset.id;
    const filteredMotifs = cat === 'all'
      ? DECORATED_MOTIFS
      : DECORATED_MOTIFS.filter((m) => m.category === cat);
    this.setData({ activeCategory: cat, filteredMotifs });
  },

  toggleDetailParams() {
    this.setData({ showDetailParams: !this.data.showDetailParams });
  },

  updateUnitWidth() {
    const { unitWidth } = expandComboUnit(
      this.data.selectedItems,
      Number(this.data.gapStitches) || 0,
      this.data.gapStitch
    );
    this.setData({ comboUnitWidth: unitWidth });
  },

  onAddMotif(e) {
    const id = e.currentTarget.dataset.id;
    const motif = MOTIF_MAP[id];
    if (!motif) return;
    const next = this.data.selectedItems.concat({
      uid: `m_${uidSeed++}`,
      motifId: motif.id,
      name: motif.name,
      width: motif.width,
      height: motif.height,
      repeat: 1
    });
    this.setData({ selectedItems: next, activePresetId: '' }, () => this.updateUnitWidth());
  },

  onMoveItem(e) {
    const idx = Number(e.currentTarget.dataset.idx);
    const dir = Number(e.currentTarget.dataset.dir);
    const target = idx + dir;
    const list = this.data.selectedItems.slice();
    if (target < 0 || target >= list.length) return;
    const tmp = list[idx];
    list[idx] = list[target];
    list[target] = tmp;
    this.setData({ selectedItems: list });
  },

  onChangeRepeat(e) {
    const idx = Number(e.currentTarget.dataset.idx);
    const delta = Number(e.currentTarget.dataset.delta);
    const list = this.data.selectedItems.slice();
    if (!list[idx]) return;
    const nextRep = Math.max(1, Math.min(8, (list[idx].repeat || 1) + delta));
    list[idx] = { ...list[idx], repeat: nextRep };
    this.setData({ selectedItems: list }, () => this.updateUnitWidth());
  },

  onRemoveItem(e) {
    const idx = Number(e.currentTarget.dataset.idx);
    const list = this.data.selectedItems.filter((_, i) => i !== idx);
    this.setData({ selectedItems: list }, () => this.updateUnitWidth());
  },

  onGenerate() {
    if (this.data.selectedItems.length === 0) {
      wx.showToast({ title: '请先添加至少一个花样', icon: 'none' });
      return;
    }

    try {
      const chart = generatePatternChart({
        totalStitches: Number(this.data.totalStitches) || 36,
        totalRows: Number(this.data.totalRows) || 24,
        layoutMode: this.data.layoutMode,
        knittingMode: this.data.knittingMode,
        selvedgeStitches: Number(this.data.selvedgeStitches) || 0,
        gapStitches: Number(this.data.gapStitches) || 0,
        gapStitch: this.data.gapStitch,
        paddingStitch: this.data.paddingStitch,
        bottomBorderRows: this.data.bottomBorderRows,
        bottomBorderMotifId: this.data.bottomBorderMotifId,
        items: this.data.selectedItems.map((it) => ({
          motifId: it.motifId,
          repeat: it.repeat
        }))
      });
      this.setData({ chart, savedId: '' });
    } catch (err) {
      wx.showToast({ title: err.message || '排布失败', icon: 'none' });
    }
  },

  toggleInstructions() {
    this.setData({ showInstructions: !this.data.showInstructions });
  },

  onTitleInput(e) {
    this.setData({ chartTitle: e.detail.value });
  },

  async onSaveChart() {
    if (!this.data.chart) return;
    wx.showLoading({ title: '保存中...' });
    try {
      const res = await saveChartRecord({
        id: this.data.savedId || undefined,
        type: 'pattern',
        title: this.data.chartTitle || '我的棒针花样图解',
        knittingMode: this.data.chart.knittingMode,
        cols: this.data.chart.cols,
        rows: this.data.chart.rows,
        gauge: this.data.chart.gauge,
        payload: this.data.chart,
        progressRow: 1
      });
      this.setData({ savedId: res.record.id });
      wx.hideLoading();
      wx.showToast({
        title: res.mode === 'cloud' ? '已同步至云端' : '已保存到本地',
        icon: 'success'
      });
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: '保存失败', icon: 'none' });
    }
  },

  async onExportAlbum() {
    if (!this.data.chart) return;
    wx.showLoading({ title: '正在生成高清图...' });
    try {
      await exportChartToAlbum(
        this.data.chart,
        this.data.chartTitle || '棒针花样图解',
        false
      );
      wx.hideLoading();
      wx.showToast({ title: '已保存到相册', icon: 'success' });
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: (err && err.message) || '导出失败', icon: 'none' });
    }
  },

  onOpenViewer() {
    if (!this.data.chart) return;
    const app = getApp();
    app.globalData.pendingChart = {
      id: this.data.savedId || '',
      type: 'pattern',
      title: this.data.chartTitle || '我的棒针花样图解',
      knittingMode: this.data.chart.knittingMode,
      cols: this.data.chart.cols,
      rows: this.data.chart.rows,
      gauge: this.data.chart.gauge,
      payload: this.data.chart,
      progressRow: 1
    };
    wx.navigateTo({ url: '/pages/viewer/index' });
  }
});
