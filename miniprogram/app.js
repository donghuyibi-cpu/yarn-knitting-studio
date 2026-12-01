const envConfig = require('./config/env');

App({
  globalData: {
    cloudEnabled: false,
    cloudEnvId: envConfig.CLOUD_ENV_ID || '',
    pendingChart: null
  },

  onLaunch() {
    const envId = (envConfig.CLOUD_ENV_ID || '').trim();
    if (envId && wx.cloud) {
      try {
        wx.cloud.init({
          env: envId,
          traceUser: true
        });
        this.globalData.cloudEnabled = true;
      } catch (err) {
        console.warn('云开发初始化失败，将回退至本地存储模式:', err);
        this.globalData.cloudEnabled = false;
      }
    } else {
      this.globalData.cloudEnabled = false;
    }
  }
});
