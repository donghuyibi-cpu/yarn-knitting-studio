const test = require('node:test');
const assert = require('node:assert/strict');
const {
  computeTargetDimensions,
  generateColorworkChart,
  recomputeColorworkStats,
  describeColorworkRow,
  despeckleRawGrid,
  unifyBorderBackground,
  mergeSmallRegions,
  smoothRowSpikes
} = require('../miniprogram/utils/colorwork');

test('computeTargetDimensions adjusts rows by stitch gauge aspect ratio', () => {
  const dims = computeTargetDimensions({
    imgWidth: 200,
    imgHeight: 200,
    sizeMode: 'stitches',
    targetCols: 40,
    gauge: { stitches: 20, rows: 26 }
  });
  // Square image with 20x26 gauge -> 40 stitches wide needs ~52 rows tall to stay square physically
  assert.equal(dims.cols, 40);
  assert.equal(dims.rows, 52);
  assert.equal(dims.widthCm, 20);
  assert.equal(dims.heightCm, 20);
});

test('computeTargetDimensions supports cm mode accurately', () => {
  const dims = computeTargetDimensions({
    imgWidth: 100,
    imgHeight: 150,
    sizeMode: 'cm',
    targetWidthCm: 25,
    targetHeightCm: 30,
    gauge: { stitches: 20, rows: 30 }
  });
  assert.equal(dims.cols, 50);
  assert.equal(dims.rows, 90);
});

test('generateColorworkChart quantizes synthetic 2-color artwork cleanly and detects long floats', () => {
  const w = 40;
  const h = 40;
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const isBand = y >= 15 && y < 25 && x >= 6 && x < 34;
      // Cream background vs terracotta band
      rgba[idx] = isBand ? 192 : 250;
      rgba[idx + 1] = isBand ? 90 : 244;
      rgba[idx + 2] = isBand ? 62 : 235;
      rgba[idx + 3] = 255;
    }
  }

  const chart = generateColorworkChart(rgba, w, h, {
    targetCols: 20,
    targetRows: 20,
    colorCount: 2,
    quantizeMode: 'crisp',
    knittingMode: 'round',
    maxFloatWarning: 5
  });

  assert.equal(chart.cols, 20);
  assert.equal(chart.rows, 20);
  assert.equal(chart.palette.length, 2);
  assert.equal(chart.palette[0].count + chart.palette[1].count, 400);
  // Rows intersecting the central band have 14 consecutive contrast stitches -> float warning triggered
  assert.ok(chart.floatReport.warningRowCount > 0);
  assert.ok(chart.floatReport.maxObservedSpan >= 10);

  const rowDesc = describeColorworkRow(chart, 10);
  assert.equal(rowDesc.dirHint, '正面·从右往左');
  assert.ok(rowDesc.text.includes('主色') || rowDesc.text.includes('配色'));
});

test('recomputeColorworkStats updates counts after manual stitch paint', () => {
  const w = 16;
  const h = 16;
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const isLeft = x < w / 2;
      rgba[i * 4] = isLeft ? 255 : 20;
      rgba[i * 4 + 1] = isLeft ? 255 : 40;
      rgba[i * 4 + 2] = isLeft ? 255 : 80;
      rgba[i * 4 + 3] = 255;
    }
  }

  const chart = generateColorworkChart(rgba, w, h, {
    targetCols: 8,
    targetRows: 8,
    colorCount: 2,
    quantizeMode: 'dither'
  });

  assert.equal(chart.palette.length, 2);
  const before0 = chart.palette[0].count;
  const targetVal = chart.grid[0][0] === 0 ? 1 : 0;
  chart.grid[0][0] = targetVal;
  const updated = recomputeColorworkStats(chart);
  const expected0 = targetVal === 1 ? before0 - 1 : before0 + 1;
  assert.equal(updated.palette[0].count, expected0);
  assert.equal(updated.palette[0].count + updated.palette[1].count, 64);
});

test('despeckleRawGrid removes isolated 1x1 noise while preserving connected features', () => {
  // 5x5 background=0, isolated noise=1 at (1,1), connected 2x1 feature=2 at (3,2)-(3,3)
  const raw = new Int32Array([
    0, 0, 0, 0, 0,
    0, 1, 0, 0, 0,
    0, 0, 0, 0, 0,
    0, 0, 2, 2, 0,
    0, 0, 0, 0, 0
  ]);
  const cleaned = despeckleRawGrid(raw, 5, 5);
  assert.equal(cleaned[1 * 5 + 1], 0); // isolated dot cleaned
  assert.equal(cleaned[3 * 5 + 2], 2); // connected feature preserved
  assert.equal(cleaned[3 * 5 + 3], 2);
});

test('mergeSmallRegions and smoothRowSpikes clean messy photo islands while keeping vertical lines', () => {
  // 6x6 grid: 2-stitch tiny island of color 2 at (1,1)-(1,2), and a 3-row vertical line of color 1 at col 4
  const raw = new Int32Array([
    0, 0, 0, 0, 0, 0,
    0, 2, 2, 0, 1, 0,
    0, 0, 0, 0, 1, 0,
    0, 3, 0, 0, 1, 0,
    0, 0, 0, 0, 0, 0,
    0, 0, 0, 0, 0, 0
  ]);
  const merged = mergeSmallRegions(raw, 6, 6, 3);
  const smoothed = smoothRowSpikes(merged, 6, 6);
  // 2-stitch island (size 2 < 3) and 1-stitch spike removed
  assert.equal(smoothed[1 * 6 + 1], 0);
  assert.equal(smoothed[1 * 6 + 2], 0);
  assert.equal(smoothed[3 * 6 + 1], 0);
  // 3-stitch vertical feature at col 4 strictly preserved!
  assert.equal(smoothed[1 * 6 + 4], 1);
  assert.equal(smoothed[2 * 6 + 4], 1);
  assert.equal(smoothed[3 * 6 + 4], 1);
});

test('clean simplifyMode + cleanBackground unifies gradient noisy background and preserves enclosed highlight', () => {
  const w = 30;
  const h = 30;
  const rgba = new Uint8ClampedArray(w * h * 4);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const inSubject = x >= 8 && x < 22 && y >= 8 && y < 22;
      const inEyeHighlight = x >= 13 && x < 17 && y >= 13 && y < 17;

      if (inEyeHighlight) {
        // Warm amber detail enclosed inside dark subject
        rgba[idx] = 238;
        rgba[idx + 1] = 182;
        rgba[idx + 2] = 68;
      } else if (inSubject) {
        // Subject with minor texture variation + tiny 1px noise
        const jitter = ((x + y) % 3) * 8;
        rgba[idx] = 45 + jitter;
        rgba[idx + 1] = 75 + jitter;
        rgba[idx + 2] = 120 + jitter;
      } else {
        // Uneven gradient wall background (215..245) that would normally split into multiple grays
        const grad = Math.round(((x + y) / (w + h)) * 32);
        rgba[idx] = 212 + grad;
        rgba[idx + 1] = 210 + grad;
        rgba[idx + 2] = 205 + grad;
      }
      rgba[idx + 3] = 255;
    }
  }

  const chart = generateColorworkChart(rgba, w, h, {
    targetCols: 30,
    targetRows: 30,
    simplifyMode: 'clean',
    cleanBackground: true,
    colorCount: 3
  });

  // Outer border cells (0,0) and (29,29) must unify to exact same background color index
  assert.equal(chart.grid[0][0], chart.grid[29][29]);
  // Subject body and enclosed eye detail both preserved distinctly
  assert.notEqual(chart.grid[10][10], chart.grid[0][0]);
  assert.notEqual(chart.grid[15][15], chart.grid[10][10]);
  assert.notEqual(chart.grid[15][15], chart.grid[0][0]);

  // Verify unifyBorderBackground never leaks across dark subject contour into enclosed light pixels
  const miniSampled = new Array(25).fill(null).map(() => [220, 220, 220]);
  for (let r = 1; r <= 3; r++) {
    for (let c = 1; c <= 3; c++) {
      miniSampled[r * 5 + c] = [30, 40, 60]; // dark ring
    }
  }
  miniSampled[2 * 5 + 2] = [232, 232, 232]; // enclosed center close to border color
  const bgCleaned = unifyBorderBackground(miniSampled, 5, 5);
  assert.deepEqual(bgCleaned[2 * 5 + 2], [232, 232, 232]); // untouched!

  // Silhouette mode produces crisp 2-color chart on the same complex input
  const silChart = generateColorworkChart(rgba, w, h, {
    targetCols: 30,
    targetRows: 30,
    simplifyMode: 'silhouette',
    cleanBackground: true,
    colorCount: 6
  });
  assert.equal(silChart.palette.length, 2);
  assert.notEqual(silChart.grid[10][10], silChart.grid[0][0]);
});

test('contour and rare facial features (eyes/blush) survive downscaling to 48x30 without broken diagonal outlines', () => {
  // Simulate a high-res sticker (192x120) with white body, thin diagonal brown outline, tiny blue eyes (0.4% area), and pink blush
  const w = 192;
  const h = 120;
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      // Transparent outside ellipse
      const dx = (x - 96) / 76;
      const dy = (y - 60) / 46;
      const d = dx * dx + dy * dy;
      if (d > 1.0) {
        rgba[idx + 3] = 0; // transparent background
        continue;
      }
      rgba[idx + 3] = 255;
      if (d >= 0.84) {
        // Thin cinnamon brown outline (~3px wide)
        rgba[idx] = 190;
        rgba[idx + 1] = 148;
        rgba[idx + 2] = 104;
      } else if (y >= 46 && y < 52 && ((x >= 66 && x < 78) || (x >= 114 && x < 126))) {
        // Tiny sky-blue eyes (~0.6% pixels)
        rgba[idx] = 85;
        rgba[idx + 1] = 196;
        rgba[idx + 2] = 240;
      } else if (y >= 58 && y < 68 && ((x >= 56 && x < 74) || (x >= 118 && x < 136))) {
        // Soft pink blush
        rgba[idx] = 248;
        rgba[idx + 1] = 216;
        rgba[idx + 2] = 230;
      } else {
        // White body
        rgba[idx] = 255;
        rgba[idx + 1] = 255;
        rgba[idx + 2] = 255;
      }
    }
  }

  const chart = generateColorworkChart(rgba, w, h, {
    targetCols: 48,
    targetRows: 30,
    simplifyMode: 'clean',
    cleanBackground: true,
    colorCount: 4
  });

  // Must extract all 4 distinct colors: white, brown, pink, sky-blue (not waste slots on anti-aliased light-browns)
  assert.equal(chart.palette.length, 4);
  const hasBlue = chart.palette.some((p) => p.rgb[2] > 210 && p.rgb[0] < 130);
  const hasBrown = chart.palette.some((p) => p.rgb[0] > 150 && p.rgb[2] < 135);
  const hasPink = chart.palette.some((p) => p.rgb[0] > 230 && p.rgb[1] < 230 && p.rgb[2] > 215);
  assert.ok(hasBlue, 'Sky-blue eyes must be preserved in 4-color palette');
  assert.ok(hasBrown, 'Cinnamon outline must be preserved');
  assert.ok(hasPink, 'Soft pink blush must be preserved');

  // Even on opaque white JPEG with an open gap in the outline (flood-fill enters white face),
  // chroma guard must stop background flood from eating pastel pink blush!
  const opaqueWithGap = new Uint8ClampedArray(rgba);
  for (let i = 0; i < w * h; i++) {
    if (opaqueWithGap[i * 4 + 3] === 0) {
      opaqueWithGap[i * 4] = 255;
      opaqueWithGap[i * 4 + 1] = 255;
      opaqueWithGap[i * 4 + 2] = 255;
      opaqueWithGap[i * 4 + 3] = 255;
    }
  }
  for (let y = 0; y < 35; y++) {
    for (let x = 93; x < 99; x++) {
      const idx = (y * w + x) * 4;
      opaqueWithGap[idx] = 255;
      opaqueWithGap[idx + 1] = 255;
      opaqueWithGap[idx + 2] = 255;
    }
  }
  const gapChart = generateColorworkChart(opaqueWithGap, w, h, {
    targetCols: 48,
    targetRows: 30,
    simplifyMode: 'clean',
    cleanBackground: true,
    colorCount: 4
  });
  assert.equal(gapChart.palette.length, 4);
  const gapHasPink = gapChart.palette.some((p) => p.rgb[0] > 230 && p.rgb[1] < 232 && p.rgb[2] > 215 && p.count >= 4);
  assert.ok(gapHasPink, 'Pastel pink blush must survive background flood even when outline has gaps');
});

test('chartRenderer renders both colorwork and pattern charts cleanly', () => {
  const {
    renderInteractiveChart,
    renderExportSheet,
    hitTestCell
  } = require('../miniprogram/utils/chartRenderer');
  const { generatePatternChart } = require('../miniprogram/utils/patternEngine');

  const noop = () => {};
  const mockCtx = {
    save: noop,
    restore: noop,
    clearRect: noop,
    fillRect: noop,
    strokeRect: noop,
    beginPath: noop,
    moveTo: noop,
    lineTo: noop,
    arc: noop,
    stroke: noop,
    fillText: noop,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'round',
    lineJoin: 'round',
    font: '',
    textAlign: 'left',
    textBaseline: 'top'
  };

  const patternChart = generatePatternChart({
    totalStitches: 20,
    totalRows: 10,
    items: [{ motifId: 'cable_4_left', repeat: 1 }]
  });
  const layout = renderInteractiveChart(mockCtx, 360, 400, patternChart, {
    scale: 1,
    activeRowNumber: 3,
    showRowGuide: true
  });
  const hit = hitTestCell(layout.originX + layout.cellW * 2, layout.originY + layout.cellH * 1, layout, patternChart);
  assert.ok(hit);
  assert.equal(hit.colIdx, 2);
  assert.equal(hit.rowIdx, 1);
  assert.equal(hit.rowNumber, 9);

  const exportDim = renderExportSheet(mockCtx, patternChart, '测试导出', false);
  assert.ok(exportDim.totalW >= 540 && exportDim.totalH > 200);

  // Verify cable symbols in legend stay strictly within their legend box bounds (never overlap label text)
  const strokes = [];
  const texts = [];
  const trackingCtx = {
    ...mockCtx,
    moveTo: (x, y) => strokes.push({ type: 'move', x, y }),
    lineTo: (x, y) => strokes.push({ type: 'line', x, y }),
    fillText: (text, x, y) => texts.push({ text, x, y })
  };
  const aranChart = generatePatternChart({
    totalStitches: 37,
    totalRows: 24,
    items: [{ motifId: 'cable_4_left', repeat: 1 }, { motifId: 'lace_leaf', repeat: 1 }, { motifId: 'cable_4_right', repeat: 1 }]
  });
  renderExportSheet(trackingCtx, aranChart, '对称麻花 + 树叶镂空', false);
  const cableLabel = texts.find((t) => String(t.text).includes('左上4针麻花'));
  assert.ok(cableLabel);
  // Check bottom legend section strokes (y >= cableLabel.y - 20) do not cross into label x
  const legendStrokesNearLabel = strokes.filter((s) => s.y >= cableLabel.y - 16 && s.y <= cableLabel.y + 16 && s.x < cableLabel.x + 120 && s.x >= cableLabel.x - 48);
  for (const s of legendStrokesNearLabel) {
    assert.ok(s.x <= cableLabel.x - 10, `Legend stroke x=${s.x} overlaps cable label x=${cableLabel.x}`);
  }
});
