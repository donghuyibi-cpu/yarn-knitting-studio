const {
  generateColorworkChart,
  recomputeColorworkStats
} = require('../../utils/colorwork');
const { saveChartRecord } = require('../../utils/chartStorage');
const { exportChartToAlbum } = require('../../utils/exportImage');

function extractRgbaFromFile(filePath, maxSampleDim = 400) {
  return new Promise((resolve, reject) => {
    if (!wx.createOffscreenCanvas) {
      reject(new Error('当前基础库不支持离屏画布解析图片'));
      return;
    }

    wx.getImageInfo({
      src: filePath,
      success: (info) => {
        const scale = Math.min(1, maxSampleDim / Math.max(info.width, info.height));
        const w = Math.max(1, Math.round(info.width * scale));
        const h = Math.max(1, Math.round(info.height * scale));
        const canvas = wx.createOffscreenCanvas({ type: '2d', width: w, height: h });
        const ctx = canvas.getContext('2d');
        const img = canvas.createImage();
        img.onload = () => {
          ctx.clearRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          const imgData = ctx.getImageData(0, 0, w, h);
          resolve({
            rgba: imgData.data,
            width: w,
            height: h,
            origWidth: info.width,
            origHeight: info.height
          });
        };
        img.onerror = () => reject(new Error('图片解码失败，请更换图片'));
        img.src = filePath;
      },
      fail: () => reject(new Error('读取图片信息失败'))
    });
  });
}

function buildSampleImageFile(sampleName) {
  return new Promise((resolve, reject) => {
    if (!wx.createOffscreenCanvas) {
      reject(new Error('不支持示例画布'));
      return;
    }
    const size = 180;
    const canvas = wx.createOffscreenCanvas({ type: '2d', width: size, height: size });
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#FBF4EA';
    ctx.fillRect(0, 0, size, size);

    if (sampleName === 'heart') {
      ctx.fillStyle = '#C04838';
      ctx.beginPath();
      ctx.moveTo(90, 142);
      ctx.bezierCurveTo(26, 98, 22, 46, 56, 38);
      ctx.bezierCurveTo(76, 34, 90, 52, 90, 62);
      ctx.bezierCurveTo(90, 52, 104, 34, 124, 38);
      ctx.bezierCurveTo(158, 46, 154, 98, 90, 142);
      ctx.fill();

      ctx.strokeStyle = '#365848';
      ctx.lineWidth = 8;
      ctx.strokeRect(12, 12, 156, 156);
    } else {
      // Nordic snowflake sample
      ctx.fillStyle = '#254159';
      ctx.fillRect(0, 0, size, size);
      ctx.strokeStyle = '#FFFDF9';
      ctx.lineWidth = 10;
      ctx.lineCap = 'round';
      for (let i = 0; i < 4; i++) {
        ctx.save();
        ctx.translate(90, 90);
        ctx.rotate((Math.PI / 4) * i);
        ctx.beginPath();
        ctx.moveTo(0, -64);
        ctx.lineTo(0, 64);
        ctx.moveTo(-18, -42);
        ctx.lineTo(0, -24);
        ctx.lineTo(18, -42);
        ctx.moveTo(-18, 42);
        ctx.lineTo(0, 24);
        ctx.lineTo(18, 42);
        ctx.stroke();
        ctx.restore();
      }
    }

    const dataUrl = canvas.toDataURL('image/png');
    const base64 = dataUrl.replace(/^data:image\/\w+;base64,/, '');
    const filePath = `${wx.env.USER_DATA_PATH}/sample_${sampleName}.png`;
    wx.getFileSystemManager().writeFile({
      filePath,
      data: base64,
      encoding: 'base64',
      success: () => resolve(filePath),
      fail: reject
    });
  });
}

Page({
  data: {
    imagePath: '',
    imgInfo: null,
    sizeMode: 'stitches',
    targetCols: '48',
    targetRows: '',
    targetWidthCm: '24',
    targetHeightCm: '',
    gaugeStitches: '20',
    gaugeRows: '26',
    simplifyMode: 'clean',
    simplifyOptions: [
      { id: 'clean', title: '规整色块', tag: '推荐', desc: '抚平阴影噪点 · 消除细碎杂针' },
      { id: 'bold', title: '极简大块', tag: '强力', desc: '大面积色块概括 · 适合复杂实拍' },
      { id: 'silhouette', title: '双色剪影', tag: '百搭', desc: '提取高对比轮廓 · 北欧单色提花' },
      { id: 'detail', title: '原图细节', tag: '原样', desc: '保留精细像素 · 适合像素画/图标' }
    ],
    cleanBackground: true,
    colorCount: 4,
    colorCountOptions: [2, 3, 4, 5, 6, 8],
    quantizeMode: 'crisp',
    knittingMode: 'round',
    despeckle: true,
    generating: false,
    chart: null,
    chartTitle: '我的提花图解',
    savedId: '',
    editable: false,
    activeColorIndex: 0,
    realProportion: true,
    showAdvanced: false
  },

  onChooseImage() {
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sizeType: ['original'],
      sourceType: ['album', 'camera'],
      success: (res) => {
        const file = res.tempFiles && res.tempFiles[0];
        if (!file) return;
        this.loadImagePreview(file.tempFilePath);
      }
    });
  },

  onCropImage() {
    if (!this.data.imagePath) return;
    if (!wx.canIUse || !wx.canIUse('cropImage')) {
      wx.showToast({ title: '当前微信版本不支持裁剪，请升级客户端', icon: 'none' });
      return;
    }
    const scales = ['1:1', '4:5', '4:3', '3:4', '16:9'];
    wx.showActionSheet({
      itemList: ['1:1 正方形框选', '4:5 竖向毛衣比例', '4:3 横向矩形', '3:4 竖向矩形', '16:9 宽幅'],
      success: (sheetRes) => {
        const cropScale = scales[sheetRes.tapIndex] || '1:1';
        wx.cropImage({
          src: this.data.imagePath,
          cropScale,
          success: (cropRes) => {
            if (cropRes && cropRes.tempFilePath) {
              this.loadImagePreview(cropRes.tempFilePath);
            }
          },
          fail: (err) => {
            if (err && err.errMsg && !err.errMsg.includes('cancel')) {
              wx.showToast({ title: '裁剪取消或失败', icon: 'none' });
            }
          }
        });
      }
    });
  },

  async onUseSample(e) {
    const sampleName = e.currentTarget.dataset.sample || 'heart';
    try {
      const path = await buildSampleImageFile(sampleName);
      this.setData({
        chartTitle: sampleName === 'heart' ? '红心提花织片' : '北欧雪花提花'
      });
      this.loadImagePreview(path);
    } catch (err) {
      wx.showToast({ title: '生成示例失败', icon: 'none' });
    }
  },

  loadImagePreview(filePath) {
    wx.getImageInfo({
      src: filePath,
      success: (info) => {
        this.setData({
          imagePath: filePath,
          imgInfo: { width: info.width, height: info.height }
        });
      },
      fail: () => {
        wx.showToast({ title: '读取图片失败', icon: 'none' });
      }
    });
  },

  onSizeModeChange(e) {
    this.setData({ sizeMode: e.currentTarget.dataset.mode });
  },

  onInputField(e) {
    const key = e.currentTarget.dataset.key;
    this.setData({ [key]: e.detail.value });
  },

  onPickColorCount(e) {
    this.setData({ colorCount: Number(e.currentTarget.dataset.count) });
  },

  onSimplifyModeChange(e) {
    this.setData({ simplifyMode: e.currentTarget.dataset.mode });
  },

  onToggleCleanBg() {
    this.setData({ cleanBackground: !this.data.cleanBackground });
  },

  onQuantizeChange(e) {
    this.setData({ quantizeMode: e.currentTarget.dataset.mode });
  },

  onDespeckleChange(e) {
    this.setData({ despeckle: e.currentTarget.dataset.val === '1' });
  },

  toggleAdvanced() {
    this.setData({ showAdvanced: !this.data.showAdvanced });
  },

  onKnittingModeChange(e) {
    const mode = e.currentTarget.dataset.mode;
    this.setData({ knittingMode: mode });
    if (this.data.chart) {
      const updated = recomputeColorworkStats(
        { ...this.data.chart, knittingMode: mode },
        mode
      );
      this.setData({ chart: updated });
    }
  },

  async onGenerate() {
    if (!this.data.imagePath) {
      wx.showToast({ title: '请先上传图片或点示例图', icon: 'none' });
      return;
    }

    this.setData({ generating: true });
    try {
      const pixelInfo = await extractRgbaFromFile(this.data.imagePath);
      const chart = generateColorworkChart(pixelInfo.rgba, pixelInfo.width, pixelInfo.height, {
        sizeMode: this.data.sizeMode,
        targetCols: Number(this.data.targetCols) || 48,
        targetRows: this.data.targetRows ? Number(this.data.targetRows) : null,
        targetWidthCm: Number(this.data.targetWidthCm) || 24,
        targetHeightCm: this.data.targetHeightCm ? Number(this.data.targetHeightCm) : null,
        gauge: {
          stitches: Number(this.data.gaugeStitches) || 20,
          rows: Number(this.data.gaugeRows) || 26
        },
        simplifyMode: this.data.simplifyMode,
        cleanBackground: this.data.cleanBackground,
        colorCount: this.data.colorCount,
        quantizeMode: this.data.quantizeMode,
        knittingMode: this.data.knittingMode,
        despeckle: this.data.despeckle
      });

      this.setData({
        chart,
        savedId: '',
        activeColorIndex: 0
      });
    } catch (err) {
      wx.showToast({ title: err.message || '生成失败', icon: 'none' });
    } finally {
      this.setData({ generating: false });
    }
  },

  toggleEditMode() {
    this.setData({ editable: !this.data.editable });
  },

  onSelectBrushColor(e) {
    const idx = Number(e.currentTarget.dataset.index);
    this.setData({ activeColorIndex: idx });
  },

  onCellTap(e) {
    if (!this.data.editable || !this.data.chart) return;
    const { rowIdx, colIdx } = e.detail;
    const chart = this.data.chart;
    const nextGrid = chart.grid.map((row, r) => (
      r === rowIdx ? row.map((cell, c) => (c === colIdx ? this.data.activeColorIndex : cell)) : row
    ));
    const updated = recomputeColorworkStats(
      { ...chart, grid: nextGrid },
      this.data.knittingMode
    );
    this.setData({ chart: updated });
  },

  onProportionChange(e) {
    this.setData({ realProportion: Boolean(e.detail.value) });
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
        type: 'colorwork',
        title: this.data.chartTitle || '我的提花图解',
        knittingMode: this.data.chart.knittingMode,
        cols: this.data.chart.cols,
        rows: this.data.chart.rows,
        gauge: this.data.chart.gauge,
        payload: this.data.chart,
        sourceImagePath: this.data.imagePath,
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
        this.data.chartTitle || '棒针提花图解',
        this.data.realProportion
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
      type: 'colorwork',
      title: this.data.chartTitle || '我的提花图解',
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
