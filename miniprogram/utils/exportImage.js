const { getExportCanvasDimensions, renderExportSheet } = require('./chartRenderer');

/**
 * 将图解渲染成完整高清长图并保存到系统相册
 */
function exportChartToAlbum(chart, title, realProportion = false) {
  return new Promise((resolve, reject) => {
    if (!chart) {
      reject(new Error('暂无可导出的图解'));
      return;
    }

    const dim = getExportCanvasDimensions(chart, realProportion);
    const scale = 2;

    if (!wx.createOffscreenCanvas) {
      reject(new Error('当前微信基础库不支持离屏导出，请升级微信客户端'));
      return;
    }

    const canvas = wx.createOffscreenCanvas({
      type: '2d',
      width: dim.totalW * scale,
      height: dim.totalH * scale
    });
    const ctx = canvas.getContext('2d');
    ctx.scale(scale, scale);

    renderExportSheet(ctx, chart, title || '棒针编织图解', realProportion);

    const dataUrl = canvas.toDataURL('image/png');
    const base64Data = dataUrl.replace(/^data:image\/\w+;base64,/, '');
    const filePath = `${wx.env.USER_DATA_PATH}/knitting_chart_${Date.now()}.png`;
    const fs = wx.getFileSystemManager();

    fs.writeFile({
      filePath,
      data: base64Data,
      encoding: 'base64',
      success: () => {
        wx.saveImageToPhotosAlbum({
          filePath,
          success: () => resolve({ ok: true, filePath }),
          fail: (err) => {
            const msg = (err && err.errMsg) || '';
            if (msg.includes('privacy')) {
              reject(new Error('需先在微信公众平台配置用户隐私保护指引（相册写入权限）并同意授权'));
              return;
            }
            if (msg.includes('auth deny') || msg.includes('authorize:fail')) {
              wx.showModal({
                title: '需要相册权限',
                content: '请在右上角设置中开启「保存到相册」权限后重试',
                confirmText: '去设置',
                success: (modalRes) => {
                  if (modalRes.confirm) wx.openSetting();
                }
              });
            }
            reject(err);
          }
        });
      },
      fail: (err) => reject(err)
    });
  });
}

module.exports = {
  exportChartToAlbum
};
