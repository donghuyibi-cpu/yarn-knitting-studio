const {
  renderInteractiveChart,
  computeFitScale,
  hitTestCell
} = require('../../utils/chartRenderer');

Component({
  properties: {
    chart: {
      type: Object,
      value: null,
      observer(newVal, oldVal) {
        const sizeChanged = !oldVal || !newVal ||
          newVal.cols !== oldVal.cols ||
          newVal.rows !== oldVal.rows ||
          newVal.type !== oldVal.type;
        if (this._ready) {
          if (sizeChanged) {
            this.resetView();
          } else {
            this.redraw();
          }
        }
      }
    },
    activeRow: {
      type: Number,
      value: 1,
      observer() {
        if (this._ready) this.redraw();
      }
    },
    showRowGuide: {
      type: Boolean,
      value: false,
      observer() {
        if (this._ready) this.redraw();
      }
    },
    realProportion: {
      type: Boolean,
      value: false,
      observer() {
        if (this._ready) this.resetView();
      }
    },
    showSymbols: {
      type: Boolean,
      value: true,
      observer() {
        if (this._ready) this.redraw();
      }
    },
    editable: {
      type: Boolean,
      value: false
    },
    heightRpx: {
      type: Number,
      value: 660
    }
  },

  data: {},

  lifetimes: {
    ready() {
      this._scale = 1;
      this._offsetX = 0;
      this._offsetY = 0;
      this._touchMode = null;
      this._hasMoved = false;
      this.initCanvas();
    }
  },

  methods: {
    initCanvas(attempt = 0) {
      this.createSelectorQuery()
        .select('#chartCanvas')
        .fields({ node: true, size: true })
        .exec((res) => {
          const item = res && res[0];
          if (!item || !item.node || !item.width || !item.height) {
            if (attempt < 10) {
              setTimeout(() => this.initCanvas(attempt + 1), 60);
            }
            return;
          }
          const canvas = item.node;
          const dpr = wx.getWindowInfo ? wx.getWindowInfo().pixelRatio : wx.getSystemInfoSync().pixelRatio;
          canvas.width = item.width * dpr;
          canvas.height = item.height * dpr;
          const ctx = canvas.getContext('2d');
          ctx.scale(dpr, dpr);

          this._canvas = canvas;
          this._ctx = ctx;
          this._width = item.width;
          this._height = item.height;
          this._ready = true;
          this.resetView();
          setTimeout(() => {
            if (this._ready) this.redraw();
          }, 150);
        });
    },

    refresh() {
      if (!this._ready) {
        this.initCanvas(0);
      } else {
        this.resetView();
      }
    },

    resetView() {
      if (!this._ready || !this.data.chart) {
        if (this._ready) this.redraw();
        return;
      }
      this._scale = computeFitScale(
        this._width,
        this._height,
        this.data.chart,
        this.data.realProportion
      );
      this._offsetX = 0;
      this._offsetY = 0;
      this.redraw();
    },

    redraw() {
      if (!this._ready || !this._ctx) return;
      const paint = () => {
        if (!this._ready || !this._ctx) return;
        this._layout = renderInteractiveChart(this._ctx, this._width, this._height, this.data.chart, {
          scale: this._scale,
          offsetX: this._offsetX,
          offsetY: this._offsetY,
          realProportion: this.data.realProportion,
          showSymbols: this.data.showSymbols,
          activeRowNumber: this.data.activeRow,
          showRowGuide: this.data.showRowGuide
        });
      };
      if (this._canvas && typeof this._canvas.requestAnimationFrame === 'function') {
        this._canvas.requestAnimationFrame(paint);
      } else {
        paint();
      }
    },

    toggleProportion() {
      const next = !this.data.realProportion;
      this.setData({ realProportion: next });
      this.triggerEvent('proportionchange', { value: next });
    },

    toggleSymbols() {
      const next = !this.data.showSymbols;
      this.setData({ showSymbols: next });
    },

    toggleRowGuide() {
      const next = !this.data.showRowGuide;
      this.setData({ showRowGuide: next });
      this.triggerEvent('guidechange', { value: next });
    },

    zoomIn() {
      this._scale = Math.min(4.5, (this._scale || 1) * 1.25);
      this.redraw();
    },

    zoomOut() {
      this._scale = Math.max(0.2, (this._scale || 1) * 0.8);
      this.redraw();
    },

    onTouchStart(e) {
      const touches = e.touches || [];
      this._hasMoved = false;
      if (touches.length === 1) {
        this._touchMode = 'pan';
        this._startX = touches[0].x;
        this._startY = touches[0].y;
        this._startOffsetX = this._offsetX;
        this._startOffsetY = this._offsetY;
      } else if (touches.length >= 2) {
        this._touchMode = 'pinch';
        this._pinchDist = Math.hypot(
          touches[0].x - touches[1].x,
          touches[0].y - touches[1].y
        );
        this._pinchStartScale = this._scale;
      }
    },

    onTouchMove(e) {
      const touches = e.touches || [];
      if (this._touchMode === 'pan' && touches.length === 1) {
        const dx = touches[0].x - this._startX;
        const dy = touches[0].y - this._startY;
        if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
          this._hasMoved = true;
        }
        this._offsetX = this._startOffsetX + dx;
        this._offsetY = this._startOffsetY + dy;
        this.redraw();
      } else if (this._touchMode === 'pinch' && touches.length >= 2) {
        this._hasMoved = true;
        const dist = Math.hypot(
          touches[0].x - touches[1].x,
          touches[0].y - touches[1].y
        );
        if (this._pinchDist > 0) {
          this._scale = Math.max(0.2, Math.min(4.5, this._pinchStartScale * (dist / this._pinchDist)));
          this.redraw();
        }
      }
    },

    onTouchEnd(e) {
      const changed = (e.changedTouches && e.changedTouches[0]) || null;
      if (!this._hasMoved && this._touchMode === 'pan' && changed && this.data.chart) {
        const hit = hitTestCell(changed.x, changed.y, this._layout, this.data.chart);
        if (hit) {
          this.triggerEvent('celltap', hit);
        }
      }
      this._touchMode = null;
    }
  }
});
