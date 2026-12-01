/**
 * 棒针图解 Canvas 2D 高清矢量渲染器
 * 同时支持「提花格子图」与「棒针符号图」，以及「交互视图渲染」和「完整带图例长图导出渲染」。
 */

const { parseStitchToken, getStitchDef } = require('./stitchLibrary');

function getContrastTextColor(hex) {
  const clean = String(hex || '#FFFFFF').replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) || 0;
  const g = parseInt(clean.slice(2, 4), 16) || 0;
  const b = parseInt(clean.slice(4, 6), 16) || 0;
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  return lum > 145 ? '#2F241F' : '#FFFFFF';
}

function getCellGeometry(chart, options = {}) {
  const cols = Math.max(1, chart.cols || 1);
  const rows = Math.max(1, chart.rows || 1);
  const baseSize = options.cellSize || 24;
  const stitchAspect = chart.stitchAspect || 1.3;
  const realProp = Boolean(options.realProportion);

  const cellW = baseSize;
  const cellH = realProp ? Math.max(8, baseSize / stitchAspect) : baseSize;
  return { cols, rows, cellW, cellH };
}

/**
 * 绘制单个棒针矢量符号（单元格内）
 */
function drawStitchSymbol(ctx, token, x, y, w, h, strokeColor = '#2F241F', options = {}) {
  const { baseCode, cableIndex } = parseStitchToken(token);
  if (cableIndex > 0) return; // 跨格麻花由 cableIndex === 0 统一绘制

  ctx.save();
  ctx.strokeStyle = strokeColor;
  ctx.fillStyle = strokeColor;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const lineW = Math.max(1.2, Math.min(w, h) * 0.095);
  ctx.lineWidth = lineW;

  const cx = x + w / 2;
  const cy = y + h / 2;
  const padX = w * 0.22;
  const padY = h * 0.2;

  if (baseCode === 'K') {
    ctx.beginPath();
    ctx.moveTo(cx, y + padY);
    ctx.lineTo(cx, y + h - padY);
    ctx.stroke();
  } else if (baseCode === 'P') {
    ctx.beginPath();
    ctx.moveTo(x + padX, cy);
    ctx.lineTo(x + w - padX, cy);
    ctx.stroke();
  } else if (baseCode === 'YO') {
    const r = Math.min(w, h) * 0.26;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  } else if (baseCode === 'K2TOG') {
    // 右上二并一：左下到右上斜杠 + 右侧短腿
    ctx.beginPath();
    ctx.moveTo(x + padX, y + h - padY);
    ctx.lineTo(x + w - padX, y + padY);
    ctx.moveTo(cx, cy);
    ctx.lineTo(x + w - padX, y + h - padY);
    ctx.stroke();
  } else if (baseCode === 'SSK') {
    // 左上二并一：右下到左上斜杠 + 左侧短腿
    ctx.beginPath();
    ctx.moveTo(x + w - padX, y + h - padY);
    ctx.lineTo(x + padX, y + padY);
    ctx.moveTo(cx, cy);
    ctx.lineTo(x + padX, y + h - padY);
    ctx.stroke();
  } else if (baseCode === 'SK2P') {
    // 中上三并一：中柱 + 左右斜脚
    ctx.beginPath();
    ctx.moveTo(cx, y + padY);
    ctx.lineTo(cx, y + h - padY);
    ctx.moveTo(cx, y + padY + (h - 2 * padY) * 0.15);
    ctx.lineTo(x + padX, y + h - padY);
    ctx.moveTo(cx, y + padY + (h - 2 * padY) * 0.15);
    ctx.lineTo(x + w - padX, y + h - padY);
    ctx.stroke();
  } else if (baseCode === 'SL') {
    ctx.beginPath();
    ctx.moveTo(x + padX, y + padY);
    ctx.lineTo(cx, y + h - padY);
    ctx.lineTo(x + w - padX, y + padY);
    ctx.stroke();
  } else if (baseCode.startsWith('C')) {
    const def = getStitchDef(baseCode);
    const span = def.span || 2;
    const totalW = options.overrideWidth || w * span;
    const isLeft = def.direction === 'left';
    const bandPadX = totalW * 0.08;
    const bandPadY = h * 0.14;
    const xL = x + bandPadX;
    const xR = x + totalW - bandPadX;
    const yTop = y + bandPadY;
    const yBot = y + h - bandPadY;

    // 淡底色突出麻花交叉格
    ctx.fillStyle = '#FAF3EC';
    ctx.fillRect(x + 0.5, y + 0.5, totalW - 1, h - 1);

    const strokeW = Math.max(1.6, Math.min(h * 0.19, totalW * 0.065));
    const drawRibbon = (x1, y1, x2, y2, over) => {
      if (over) {
        // 宽隔断底色层，让“上压下”的交叉方向一目了然
        ctx.strokeStyle = '#FAF3EC';
        ctx.lineWidth = strokeW * 2.7;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = strokeW;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    };

    // 先画底层股，再画表层交叉股
    if (isLeft) {
      // 左上交叉：右下股压在左下股上方（从右下往左上走 \）
      drawRibbon(xL + totalW * 0.08, yBot, xR - totalW * 0.08, yTop, false);
      drawRibbon(xR - totalW * 0.08, yBot, xL + totalW * 0.08, yTop, true);
    } else {
      // 右上交叉：左下股压在右下股上方（从左下往右上走 /）
      drawRibbon(xR - totalW * 0.08, yBot, xL + totalW * 0.08, yTop, false);
      drawRibbon(xL + totalW * 0.08, yBot, xR - totalW * 0.08, yTop, true);
    }
  }

  ctx.restore();
}

/**
 * 在指定位置与单元格大小下绘制网格主体、坐标编号和行高亮遮罩
 */
function drawChartGrid(ctx, chart, originX, originY, cellW, cellH, options = {}) {
  const { cols, rows, grid, type, palette, knittingMode } = chart;
  const {
    showSymbols = true,
    activeRowNumber = 0,
    showRowGuide = false
  } = options;

  const gridW = cols * cellW;
  const gridH = rows * cellH;

  // 1. 绘制单元格内容
  ctx.save();
  for (let r = 0; r < rows; r++) {
    const y = originY + r * cellH;
    const rowArr = grid[r] || [];
    for (let c = 0; c < cols; c++) {
      const x = originX + c * cellW;
      if (type === 'colorwork') {
        const colorIdx = rowArr[c] || 0;
        const swatch = (palette && palette[colorIdx]) || { hex: '#FFFFFF', symbol: '' };
        ctx.fillStyle = swatch.hex;
        ctx.fillRect(x, y, cellW + 0.4, cellH + 0.4);

        if (showSymbols && swatch.symbol && Math.min(cellW, cellH) >= 12) {
          ctx.fillStyle = getContrastTextColor(swatch.hex);
          ctx.font = `${Math.max(8, Math.round(Math.min(cellW, cellH) * 0.55))}px sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(swatch.symbol, x + cellW / 2, y + cellH / 2 + 0.5);
        }
      } else {
        const token = rowArr[c] || 'K';
        const { cableIndex } = parseStitchToken(token);
        if (cableIndex <= 0) {
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(x, y, cellW, cellH);
        }
      }
    }
  }

  // 2. 绘制网格细线与每 5/10 针主刻度线
  ctx.lineWidth = 0.75;
  ctx.strokeStyle = type === 'colorwork' ? 'rgba(47, 36, 31, 0.22)' : '#D9CEC3';
  ctx.beginPath();
  for (let r = 0; r <= rows; r++) {
    const y = originY + r * cellH;
    ctx.moveTo(originX, y);
    ctx.lineTo(originX + gridW, y);
  }
  for (let c = 0; c <= cols; c++) {
    const x = originX + c * cellW;
    ctx.moveTo(x, originY);
    ctx.lineTo(x, originY + gridH);
  }
  ctx.stroke();

  // 每5针加粗参考线（从右侧起算列号，从底部起算行号）
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = type === 'colorwork' ? 'rgba(47, 36, 31, 0.5)' : '#A9988A';
  ctx.beginPath();
  for (let step = 5; step < cols; step += 5) {
    const c = cols - step;
    const x = originX + c * cellW;
    ctx.moveTo(x, originY);
    ctx.lineTo(x, originY + gridH);
  }
  for (let step = 5; step < rows; step += 5) {
    const r = rows - step;
    const y = originY + r * cellH;
    ctx.moveTo(originX, y);
    ctx.lineTo(originX + gridW, y);
  }
  ctx.stroke();

  // 外框线
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = '#5C4A3E';
  ctx.strokeRect(originX, originY, gridW, gridH);

  // 3. 棒针符号图绘制矢量符号（在网格线之上绘制，确保跨格麻花完整盖住内部格线）
  if (type !== 'colorwork') {
    for (let r = 0; r < rows; r++) {
      const y = originY + r * cellH;
      const rowArr = grid[r] || [];
      for (let c = 0; c < cols; c++) {
        const x = originX + c * cellW;
        drawStitchSymbol(ctx, rowArr[c] || 'K', x, y, cellW, cellH, '#2F241F');
      }
    }
  }

  // 4. 坐标行号与列号（列号从右往左 1..cols，行号从底往上 1..rows）
  const labelFontSize = Math.max(9, Math.min(13, Math.round(Math.min(cellW, cellH) * 0.56)));
  ctx.font = `${labelFontSize}px sans-serif`;
  ctx.fillStyle = '#6E5D53';

  // 底部列号（每5针或首尾显示，避免末尾与5的倍数重叠）
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  for (let stitchNum = 1; stitchNum <= cols; stitchNum++) {
    const showEnd = stitchNum === cols && (cols % 5 === 0 || cols % 5 >= 3);
    const shouldShow = cols <= 20 || stitchNum === 1 || showEnd || stitchNum % 5 === 0;
    if (!shouldShow) continue;
    const c = cols - stitchNum;
    const cx = originX + c * cellW + cellW / 2;
    ctx.fillText(String(stitchNum), cx, originY + gridH + 5);
  }

  // 左右侧行号（行数较多时按间隔标号，避免同侧顶部行号重叠）
  ctx.textBaseline = 'middle';
  const rowStep = rows <= 24 ? 1 : rows <= 40 ? 2 : 5;
  const topOnLeft = knittingMode === 'flat' && rows % 2 === 0;
  for (let rowNum = 1; rowNum <= rows; rowNum++) {
    const r = rows - rowNum;
    const cy = originY + r * cellH + cellH / 2;
    const isEven = rowNum % 2 === 0;
    const onLeft = knittingMode === 'flat' && isEven;
    const isActive = showRowGuide && activeRowNumber === rowNum;
    const isTop = rowNum === rows;
    const isFirst = rowNum === 1;
    const sameSideAsTop = onLeft === topOnLeft;
    const farFromTopOnSameSide = !sameSideAsTop || rows - rowNum >= 2;
    const onGridStep = rowStep === 1 || (rowStep === 2 && rowNum % 2 === (isEven ? 0 : 1)) || (rowStep === 5 && rowNum % 5 === 0);
    const shouldLabel = isActive || isFirst || isTop || (farFromTopOnSameSide && onGridStep);

    if (!shouldLabel) continue;
    if (onLeft) {
      ctx.textAlign = 'right';
      ctx.fillStyle = isActive ? '#C05A3E' : '#6E5D53';
      ctx.fillText(String(rowNum), originX - 6, cy);
    } else {
      ctx.textAlign = 'left';
      ctx.fillStyle = isActive ? '#C05A3E' : '#6E5D53';
      ctx.fillText(String(rowNum), originX + gridW + 6, cy);
    }
  }

  // 5. 读图遮罩高亮尺
  if (showRowGuide && activeRowNumber >= 1 && activeRowNumber <= rows) {
    const activeR = rows - activeRowNumber;
    const activeY = originY + activeR * cellH;
    ctx.fillStyle = 'rgba(47, 36, 31, 0.42)';
    if (activeR > 0) {
      ctx.fillRect(originX, originY, gridW, activeR * cellH);
    }
    if (activeR < rows - 1) {
      ctx.fillRect(originX, activeY + cellH, gridW, (rows - 1 - activeR) * cellH);
    }

    ctx.strokeStyle = '#C05A3E';
    ctx.lineWidth = 2.4;
    ctx.strokeRect(originX - 1, activeY, gridW + 2, cellH);

    // 读图方向箭头
    const isLeftToRight = knittingMode === 'flat' && activeRowNumber % 2 === 0;
    ctx.fillStyle = '#C05A3E';
    ctx.font = `bold ${Math.max(11, labelFontSize)}px sans-serif`;
    ctx.textAlign = isLeftToRight ? 'right' : 'left';
    ctx.textBaseline = 'middle';
    const arrow = isLeftToRight ? '→' : '←';
    const arrowX = isLeftToRight ? originX - 24 : originX + gridW + 24;
    ctx.fillText(arrow, arrowX, activeY + cellH / 2);
  }

  ctx.restore();
}

/**
 * 交互画布视口渲染
 */
function renderInteractiveChart(ctx, width, height, chart, viewState = {}) {
  ctx.save();
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = '#F7F1EA';
  ctx.fillRect(0, 0, width, height);

  if (!chart || !chart.grid || !chart.cols || !chart.rows) {
    ctx.restore();
    return { originX: 0, originY: 0, cellW: 20, cellH: 20 };
  }

  const baseCell = 22;
  const geom = getCellGeometry(chart, {
    cellSize: baseCell,
    realProportion: viewState.realProportion
  });

  const scale = viewState.scale || 1;
  const cellW = geom.cellW * scale;
  const cellH = geom.cellH * scale;
  const gridW = geom.cols * cellW;
  const gridH = geom.rows * cellH;

  const originX = (width - gridW) / 2 + (viewState.offsetX || 0);
  const originY = (height - gridH) / 2 + (viewState.offsetY || 0);

  drawChartGrid(ctx, chart, originX, originY, cellW, cellH, {
    showSymbols: viewState.showSymbols !== false,
    activeRowNumber: viewState.activeRowNumber || 0,
    showRowGuide: Boolean(viewState.showRowGuide)
  });

  ctx.restore();
  return { originX, originY, cellW, cellH };
}

/**
 * 计算自适应铺满容器的初始缩放比
 */
function computeFitScale(viewportW, viewportH, chart, realProportion = false) {
  if (!chart || !chart.cols || !chart.rows) return 1;
  const geom = getCellGeometry(chart, { cellSize: 22, realProportion });
  const padX = 76;
  const padY = 58;
  const rawW = geom.cols * geom.cellW;
  const rawH = geom.rows * geom.cellH;
  const sx = Math.max(0.25, (viewportW - padX) / rawW);
  const sy = Math.max(0.25, (viewportH - padY) / rawH);
  return Math.min(2.2, Math.min(sx, sy));
}

/**
 * 屏幕坐标反查网格单元格
 */
function hitTestCell(tapX, tapY, layout, chart) {
  if (!layout || !chart) return null;
  const { originX, originY, cellW, cellH } = layout;
  const c = Math.floor((tapX - originX) / cellW);
  const r = Math.floor((tapY - originY) / cellH);
  if (c < 0 || c >= chart.cols || r < 0 || r >= chart.rows) {
    return null;
  }
  return {
    rowIdx: r,
    colIdx: c,
    rowNumber: chart.rows - r,
    stitchNumber: chart.cols - c
  };
}

/**
 * 计算导出长图尺寸并在指定 canvas 上完整绘制（标题 + 网格 + 完整图例）
 */
function getExportCanvasDimensions(chart, realProportion = false) {
  const cellSize = Math.max(18, Math.min(34, Math.floor(860 / Math.max(chart.cols, 12))));
  const geom = getCellGeometry(chart, { cellSize, realProportion });
  const marginX = 64;
  const headerH = 92;
  const gridW = geom.cols * geom.cellW;
  const gridH = geom.rows * geom.cellH;
  const legendItems = chart.type === 'colorwork' ? (chart.palette || []) : (chart.legend || []);
  const legendCols = chart.type === 'colorwork' ? 2 : 2;
  const legendRows = Math.max(1, Math.ceil(legendItems.length / legendCols));
  const legendH = 48 + legendRows * 38;
  const totalW = Math.max(540, Math.round(gridW + marginX * 2));
  const totalH = Math.round(headerH + gridH + 46 + legendH + 30);
  return { totalW, totalH, marginX, headerH, cellW: geom.cellW, cellH: geom.cellH };
}

function renderExportSheet(ctx, chart, title = '棒针编织图解', realProportion = false) {
  const dim = getExportCanvasDimensions(chart, realProportion);
  const { totalW, totalH, headerH, cellW, cellH } = dim;
  const gridW = chart.cols * cellW;
  const gridH = chart.rows * cellH;
  const originX = (totalW - gridW) / 2;
  const originY = headerH;

  ctx.save();
  ctx.fillStyle = '#FFFDF9';
  ctx.fillRect(0, 0, totalW, totalH);

  // 顶部标题信息
  ctx.fillStyle = '#2F241F';
  ctx.font = 'bold 26px sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(title, 36, 26);

  const modeLabel = chart.knittingMode === 'round' ? '圈织（每行从右向左）' : '片织（奇数行右→左，偶数行左→右）';
  const gauge = chart.gauge || { stitches: 20, rows: 26 };
  const subText = `${chart.cols}针 × ${chart.rows}行  |  参考尺寸 ${chart.widthCm}×${chart.heightCm}cm（密度 ${gauge.stitches}针/${gauge.rows}行） |  ${modeLabel}`;
  ctx.fillStyle = '#6E5D53';
  ctx.font = '14px sans-serif';
  ctx.fillText(subText, 36, 62);

  drawChartGrid(ctx, chart, originX, originY, cellW, cellH, {
    showSymbols: true,
    showRowGuide: false
  });

  // 底部图例区
  const legendTop = originY + gridH + 42;
  ctx.fillStyle = '#2F241F';
  ctx.font = 'bold 16px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(chart.type === 'colorwork' ? '配色与针数图例' : '棒针符号图例', 36, legendTop);

  const items = chart.type === 'colorwork' ? (chart.palette || []) : (chart.legend || []);
  const colW = (totalW - 72) / 2;
  items.forEach((item, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const lx = 36 + col * colW;
    const ly = legendTop + 34 + row * 36;

    if (chart.type === 'colorwork') {
      ctx.fillStyle = item.hex;
      ctx.fillRect(lx, ly, 24, 24);
      ctx.strokeStyle = '#5C4A3E';
      ctx.lineWidth = 1;
      ctx.strokeRect(lx, ly, 24, 24);

      ctx.fillStyle = getContrastTextColor(item.hex);
      ctx.font = '14px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(item.symbol || '', lx + 12, ly + 12);

      ctx.fillStyle = '#2F241F';
      ctx.font = '14px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(`${item.role} ${item.hex} · ${item.count}针 (${item.ratioPercent}%)`, lx + 34, ly + 12);
    } else {
      const boxW = 38;
      const boxH = 24;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(lx, ly, boxW, boxH);
      ctx.strokeStyle = '#A9988A';
      ctx.lineWidth = 1;
      ctx.strokeRect(lx, ly, boxW, boxH);
      if (item.code && item.code.startsWith('C')) {
        drawStitchSymbol(ctx, item.code, lx, ly, boxW, boxH, '#2F241F', { overrideWidth: boxW });
      } else {
        drawStitchSymbol(ctx, item.code, lx + (boxW - 24) / 2, ly, 24, boxH, '#2F241F');
      }

      ctx.fillStyle = '#2F241F';
      ctx.font = '14px sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${item.name}`, lx + boxW + 10, ly + 12);
    }
  });

  ctx.restore();
  return dim;
}

module.exports = {
  getCellGeometry,
  drawStitchSymbol,
  drawChartGrid,
  renderInteractiveChart,
  computeFitScale,
  hitTestCell,
  getExportCanvasDimensions,
  renderExportSheet
};
