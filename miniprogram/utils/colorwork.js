/**
 * 棒针提花图像转图解核心算法
 *
 * 约定：
 * - grid[rowIdx][colIdx] 中 rowIdx=0 表示图解最上方（织片收尾方向），
 *   编织行号为 rowNumber = rows - rowIdx（第 1 行在最底部）。
 * - 织片密度 gauge = { stitches: 10cm横向针数, rows: 10cm纵向行数 }。
 *   棒针针目宽高比 stitchAspect = gauge.rows / gauge.stitches（通常 > 1，代表针目偏扁宽）。
 */

const SYMBOLS = ['●', '○', '×', '△', '□', '◆', '+', '★'];

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function rgbToHex(r, g, b) {
  const toHex = (n) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0').toUpperCase();
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function hexToRgb(hex) {
  const clean = String(hex || '').replace('#', '').trim();
  if (clean.length === 3) {
    return [
      parseInt(clean[0] + clean[0], 16) || 0,
      parseInt(clean[1] + clean[1], 16) || 0,
      parseInt(clean[2] + clean[2], 16) || 0
    ];
  }
  if (clean.length === 6) {
    return [
      parseInt(clean.slice(0, 2), 16) || 0,
      parseInt(clean.slice(2, 4), 16) || 0,
      parseInt(clean.slice(4, 6), 16) || 0
    ];
  }
  return [255, 255, 255];
}

/**
 * 感知加权 RGB 距离平方（Redmean 近似），贴近人眼对毛线色差的判断
 */
function redmeanDistanceSq(c1, c2) {
  const rMean = (c1[0] + c2[0]) * 0.5;
  const dr = c1[0] - c2[0];
  const dg = c1[1] - c2[1];
  const db = c1[2] - c2[2];
  return (2 + rMean / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rMean) / 256) * db * db;
}

/**
 * 根据输入参数和图片尺寸计算目标网格针数、行数以及对应实物尺寸（cm）
 */
function computeTargetDimensions({
  imgWidth,
  imgHeight,
  sizeMode = 'stitches',
  targetCols = 48,
  targetRows = null,
  targetWidthCm = 24,
  targetHeightCm = null,
  gauge = { stitches: 20, rows: 26 }
}) {
  const safeImgW = Math.max(1, Number(imgWidth) || 1);
  const safeImgH = Math.max(1, Number(imgHeight) || 1);
  const gStitches = clamp(Number(gauge && gauge.stitches) || 20, 4, 80);
  const gRows = clamp(Number(gauge && gauge.rows) || 26, 4, 100);
  const stitchAspect = gRows / gStitches;

  let cols;
  let rows;

  if (sizeMode === 'cm') {
    const wCm = clamp(Number(targetWidthCm) || 24, 2, 200);
    cols = clamp(Math.round((wCm * gStitches) / 10), 4, 160);
    if (targetHeightCm && Number(targetHeightCm) > 0) {
      rows = clamp(Math.round((Number(targetHeightCm) * gRows) / 10), 4, 220);
    } else {
      rows = clamp(Math.round(cols * (safeImgH / safeImgW) * stitchAspect), 4, 220);
    }
  } else {
    cols = clamp(Math.round(Number(targetCols) || 48), 4, 160);
    if (targetRows && Number(targetRows) > 0) {
      rows = clamp(Math.round(Number(targetRows)), 4, 220);
    } else {
      rows = clamp(Math.round(cols * (safeImgH / safeImgW) * stitchAspect), 4, 220);
    }
  }

  return {
    cols,
    rows,
    gauge: { stitches: gStitches, rows: gRows },
    stitchAspect,
    widthCm: Number(((cols / gStitches) * 10).toFixed(1)),
    heightCm: Number(((rows / gRows) * 10).toFixed(1))
  };
}

/**
 * 将源 RGBA 像素采样到 cols x rows 的 RGB 格子矩阵
 */
function sampleGridRGB(rgba, imgWidth, imgHeight, cols, rows, mode = 'crisp') {
  const sampled = new Array(rows * cols);

  for (let r = 0; r < rows; r++) {
    const y0 = Math.floor((r * imgHeight) / rows);
    const y1 = Math.max(y0 + 1, Math.floor(((r + 1) * imgHeight) / rows));

    for (let c = 0; c < cols; c++) {
      const x0 = Math.floor((c * imgWidth) / cols);
      const x1 = Math.max(x0 + 1, Math.floor(((c + 1) * imgWidth) / cols));

      if (mode === 'crisp') {
        // 遍历格子内全部像素并按 5-bit 容差色桶选主色，避免边缘锯齿或隔行漏采
        const buckets = new Map();
        for (let py = y0; py < y1; py++) {
          for (let px = x0; px < x1; px++) {
            const idx = (py * imgWidth + px) * 4;
            const alpha = rgba[idx + 3] / 255;
            const cr = Math.round(rgba[idx] * alpha + 255 * (1 - alpha));
            const cg = Math.round(rgba[idx + 1] * alpha + 255 * (1 - alpha));
            const cb = Math.round(rgba[idx + 2] * alpha + 255 * (1 - alpha));
            const key = ((cr >> 3) << 10) | ((cg >> 3) << 5) | (cb >> 3);
            let entry = buckets.get(key);
            if (!entry) {
              entry = { count: 0, r: 0, g: 0, b: 0 };
              buckets.set(key, entry);
            }
            entry.count += 1;
            entry.r += cr;
            entry.g += cg;
            entry.b += cb;
          }
        }
        let best = null;
        for (const entry of buckets.values()) {
          if (!best || entry.count > best.count) best = entry;
        }
        sampled[r * cols + c] = best
          ? [best.r / best.count, best.g / best.count, best.b / best.count]
          : [255, 255, 255];
      } else {
        // 区域均值采样（适合写实照片）
        let sumR = 0;
        let sumG = 0;
        let sumB = 0;
        let count = 0;
        for (let py = y0; py < y1; py++) {
          for (let px = x0; px < x1; px++) {
            const idx = (py * imgWidth + px) * 4;
            const alpha = rgba[idx + 3] / 255;
            sumR += rgba[idx] * alpha + 255 * (1 - alpha);
            sumG += rgba[idx + 1] * alpha + 255 * (1 - alpha);
            sumB += rgba[idx + 2] * alpha + 255 * (1 - alpha);
            count += 1;
          }
        }
        sampled[r * cols + c] = count > 0
          ? [sumR / count, sumG / count, sumB / count]
          : [255, 255, 255];
      }
    }
  }

  return sampled;
}

/**
 * 将原始 RGBA 图像下采样至适中的工作分辨率（长边约 maxWorkDim，默认 180px），
 * 同时妥善处理透明通道（过滤半透明抗锯齿黑/灰脏边）并使用局部色桶众数抑制边缘混色伪影。
 */
function buildWorkingBuffer(rgba, imgWidth, imgHeight, maxWorkDim = 180, mode = 'clean') {
  const scale = Math.min(1, maxWorkDim / Math.max(imgWidth, imgHeight));
  const workW = Math.max(1, Math.round(imgWidth * scale));
  const workH = Math.max(1, Math.round(imgHeight * scale));
  const pixels = new Array(workW * workH);

  // 先快速检测整张图是否存在显著透明背景，以及不透明像素的平均亮度
  let transparentCount = 0;
  let totalSample = 0;
  const stepCheck = Math.max(1, Math.floor((imgWidth * imgHeight) / 4000));
  for (let i = 0; i < imgWidth * imgHeight; i += stepCheck) {
    totalSample += 1;
    if (rgba[i * 4 + 3] < 128) transparentCount += 1;
  }
  const hasTransparentBg = totalSample > 0 && transparentCount / totalSample > 0.08;
  // 透明区域统一垫纯白底，且彻底忽略半透明边缘残影避免黑灰脏边
  const transparentFill = [255, 255, 255];

  for (let wy = 0; wy < workH; wy++) {
    const y0 = Math.floor((wy * imgHeight) / workH);
    const y1 = Math.max(y0 + 1, Math.floor(((wy + 1) * imgHeight) / workH));

    for (let wx = 0; wx < workW; wx++) {
      const x0 = Math.floor((wx * imgWidth) / workW);
      const x1 = Math.max(x0 + 1, Math.floor(((wx + 1) * imgWidth) / workW));

      if (mode === 'dither') {
        let sumR = 0;
        let sumG = 0;
        let sumB = 0;
        let cnt = 0;
        for (let py = y0; py < y1; py++) {
          for (let px = x0; px < x1; px++) {
            const idx = (py * imgWidth + px) * 4;
            const a = rgba[idx + 3] / 255;
            sumR += rgba[idx] * a + 255 * (1 - a);
            sumG += rgba[idx + 1] * a + 255 * (1 - a);
            sumB += rgba[idx + 2] * a + 255 * (1 - a);
            cnt += 1;
          }
        }
        pixels[wy * workW + wx] = cnt > 0 ? [sumR / cnt, sumG / cnt, sumB / cnt] : [255, 255, 255];
      } else {
        let opaqueCnt = 0;
        let totalCnt = 0;
        const buckets = new Map();

        for (let py = y0; py < y1; py++) {
          for (let px = x0; px < x1; px++) {
            totalCnt += 1;
            const idx = (py * imgWidth + px) * 4;
            const alpha = rgba[idx + 3];
            if (hasTransparentBg && alpha < 210) {
              continue;
            }
            opaqueCnt += 1;
            const a = alpha / 255;
            const cr = hasTransparentBg ? rgba[idx] : Math.round(rgba[idx] * a + 255 * (1 - a));
            const cg = hasTransparentBg ? rgba[idx + 1] : Math.round(rgba[idx + 1] * a + 255 * (1 - a));
            const cb = hasTransparentBg ? rgba[idx + 2] : Math.round(rgba[idx + 2] * a + 255 * (1 - a));
            const key = ((cr >> 3) << 10) | ((cg >> 3) << 5) | (cb >> 3);
            let entry = buckets.get(key);
            if (!entry) {
              entry = { count: 0, r: 0, g: 0, b: 0 };
              buckets.set(key, entry);
            }
            entry.count += 1;
            entry.r += cr;
            entry.g += cg;
            entry.b += cb;
          }
        }

        if (hasTransparentBg && opaqueCnt < totalCnt * 0.35) {
          pixels[wy * workW + wx] = transparentFill.slice();
        } else {
          let best = null;
          for (const entry of buckets.values()) {
            if (!best || entry.count > best.count) best = entry;
          }
          pixels[wy * workW + wx] = best
            ? [best.r / best.count, best.g / best.count, best.b / best.count]
            : transparentFill.slice();
        }
      }
    }
  }

  return { pixels, workW, workH, hasTransparentBg };
}

/**
 * 确定性 K-Means++ 色彩量化（过滤 1px 边缘过渡伪影 + 鲜艳度/马卡龙浅色五官保护加权）
 */
function quantizeColorsKMeans(pixels, k, maxIterations = 16, gridW = 0, gridH = 0, seedInit = null) {
  const targetK = clamp(Math.round(k) || 4, 2, 8);
  const colorHistogram = new Map();
  const checkInterior = gridW >= 20 && gridH >= 20 && gridW * gridH === pixels.length;

  for (let i = 0; i < pixels.length; i++) {
    const p = pixels[i];
    if (checkInterior) {
      const r = Math.floor(i / gridW);
      const c = i % gridW;
      let hasCoherentNeighbor = false;
      const nCoords = [
        [r - 1, c],
        [r + 1, c],
        [r, c - 1],
        [r, c + 1]
      ];
      for (let n = 0; n < 4; n++) {
        const nr = nCoords[n][0];
        const nc = nCoords[n][1];
        if (nr < 0 || nr >= gridH || nc < 0 || nc >= gridW) continue;
        if (redmeanDistanceSq(p, pixels[nr * gridW + nc]) <= 2200) {
          hasCoherentNeighbor = true;
          break;
        }
      }
      // 跳过孤立在色块交界处的 1px 抗锯齿黑边/混色像素，防止伪影抢占调色板名额
      if (!hasCoherentNeighbor) continue;
    }

    const qr = Math.round(p[0] / 6) * 6;
    const qg = Math.round(p[1] / 6) * 6;
    const qb = Math.round(p[2] / 6) * 6;
    const key = (qr << 16) | (qg << 8) | qb;
    let bucket = colorHistogram.get(key);
    if (!bucket) {
      bucket = { weight: 0, sumR: 0, sumG: 0, sumB: 0 };
      colorHistogram.set(key, bucket);
    }
    bucket.weight += 1;
    bucket.sumR += p[0];
    bucket.sumG += p[1];
    bucket.sumB += p[2];
  }

  // Fallback if all pixels were filtered out on tiny synthetic pattern
  if (colorHistogram.size === 0) {
    for (let i = 0; i < pixels.length; i++) {
      const p = pixels[i];
      const qr = Math.round(p[0] / 6) * 6;
      const qg = Math.round(p[1] / 6) * 6;
      const qb = Math.round(p[2] / 6) * 6;
      const key = (qr << 16) | (qg << 8) | qb;
      let bucket = colorHistogram.get(key);
      if (!bucket) {
        bucket = { weight: 0, sumR: 0, sumG: 0, sumB: 0 };
        colorHistogram.set(key, bucket);
      }
      bucket.weight += 1;
      bucket.sumR += p[0];
      bucket.sumG += p[1];
      bucket.sumB += p[2];
    }
  }

  const minValidWeight = pixels.length >= 2500 ? Math.max(2, Math.floor(pixels.length * 0.0008)) : 1;
  let samples = Array.from(colorHistogram.values())
    .filter((b) => b.weight >= minValidWeight)
    .map((b) => {
      const r = b.sumR / b.weight;
      const g = b.sumG / b.weight;
      const bl = b.sumB / b.weight;
      const chroma = Math.max(r, g, bl) - Math.min(r, g, bl);
      return {
        color: [r, g, bl],
        weight: b.weight,
        chroma
      };
    });

  if (samples.length === 0) {
    samples = Array.from(colorHistogram.values()).map((b) => ({
      color: [b.sumR / b.weight, b.sumG / b.weight, b.sumB / b.weight],
      weight: b.weight,
      chroma: 0
    }));
  }

  samples.sort((a, b) => b.weight - a.weight);

  if (samples.length <= targetK && (!seedInit || seedInit.length === 0)) {
    return samples.map((s) => s.color.map((v) => Math.round(v)));
  }

  // 1. 先放入已有存活色心（或占比最高的主色），再结合感知色差 + 有色饱和度加成选出差异鲜明的代表色
  const centroids = Array.isArray(seedInit) && seedInit.length > 0
    ? seedInit.map((c) => c.slice())
    : [samples[0].color.slice()];

  while (centroids.length < targetK) {
    let bestSample = null;
    let bestScore = -1;
    for (let i = 0; i < samples.length; i++) {
      let minDist = Infinity;
      for (let j = 0; j < centroids.length; j++) {
        const d = redmeanDistanceSq(samples[i].color, centroids[j]);
        if (d < minDist) minDist = d;
      }
      // 对有明显色相（如浅粉腮红 chroma~26、天蓝眼睛 chroma~160）赋予更高保护权重，压制灰黑边缘伪影
      const chromaBoost = samples[i].chroma >= 14
        ? 1 + 0.032 * samples[i].chroma
        : 0.75;
      const freqFactor = Math.pow(samples[i].weight, 0.38);
      const score = minDist * freqFactor * chromaBoost;
      if (score > bestScore) {
        bestScore = score;
        bestSample = samples[i];
      }
    }
    if (!bestSample || bestScore <= 0) break;
    centroids.push(bestSample.color.slice());
  }

  const seedCentroids = centroids.map((c) => c.slice());
  const maxDriftSq = 4800; // 防止大面积边缘过渡像素将小五官色心拽偏

  const assignments = new Int32Array(samples.length);
  for (let iter = 0; iter < maxIterations; iter++) {
    let changed = false;
    const sums = centroids.map(() => [0, 0, 0, 0]);

    for (let i = 0; i < samples.length; i++) {
      let bestIdx = 0;
      let bestDist = Infinity;
      for (let j = 0; j < centroids.length; j++) {
        const d = redmeanDistanceSq(samples[i].color, centroids[j]);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = j;
        }
      }
      if (assignments[i] !== bestIdx) {
        assignments[i] = bestIdx;
        changed = true;
      }
      // 仅允许与初始代表色心色差合理的样本参与质心微调，避免抗锯齿边缘污染纯色
      if (redmeanDistanceSq(samples[i].color, seedCentroids[bestIdx]) <= maxDriftSq) {
        const w = samples[i].weight;
        sums[bestIdx][0] += samples[i].color[0] * w;
        sums[bestIdx][1] += samples[i].color[1] * w;
        sums[bestIdx][2] += samples[i].color[2] * w;
        sums[bestIdx][3] += w;
      }
    }

    for (let j = 0; j < centroids.length; j++) {
      if (sums[j][3] > 0) {
        centroids[j][0] = sums[j][0] / sums[j][3];
        centroids[j][1] = sums[j][1] / sums[j][3];
        centroids[j][2] = sums[j][2] / sums[j][3];
      }
    }

    if (!changed) break;
  }

  // Deduplicate rounded centroids
  const unique = [];
  const seen = new Set();
  for (const c of centroids) {
    const rounded = c.map((v) => clamp(Math.round(v), 0, 255));
    const hex = rgbToHex(rounded[0], rounded[1], rounded[2]);
    if (!seen.has(hex)) {
      seen.add(hex);
      unique.push(rounded);
    }
  }
  return unique;
}

/**
 * 轮廓线与小五官特征优先采样：
 * 将工作画布（workW × workH）聚合到针目网格（cols × rows）。
 * 当细描边轮廓线或眼睛/腮红穿过某个针目格但占比不足 50%（如占 24%~45%）时，
 * 赋予特征色高于大面积背景主色的优先权，避免轮廓断成碎片或五官丢失。
 */
function sampleFeaturePreservingGrid(workPixels, workW, workH, cols, rows, paletteRGB) {
  const kCount = paletteRGB.length;
  const workIndices = new Int32Array(workW * workH);
  const globalCounts = new Int32Array(kCount);

  for (let i = 0; i < workPixels.length; i++) {
    const idx = findNearestPaletteIndex(workPixels[i], paletteRGB);
    workIndices[i] = idx;
    globalCounts[idx] += 1;
  }

  const totalWork = Math.max(1, workW * workH);
  let bgIdx = 0;
  for (let k = 1; k < kCount; k++) {
    if (globalCounts[k] > globalCounts[bgIdx]) bgIdx = k;
  }
  const bgGlobalRatio = globalCounts[bgIdx] / totalWork;

  const rawGrid = new Int32Array(cols * rows);
  for (let r = 0; r < rows; r++) {
    const wy0 = (r * workH) / rows;
    const wy1 = ((r + 1) * workH) / rows;
    const iy0 = Math.floor(wy0);
    const iy1 = Math.min(workH, Math.max(iy0 + 1, Math.ceil(wy1)));

    for (let c = 0; c < cols; c++) {
      const wx0 = (c * workW) / cols;
      const wx1 = ((c + 1) * workW) / cols;
      const ix0 = Math.floor(wx0);
      const ix1 = Math.min(workW, Math.max(ix0 + 1, Math.ceil(wx1)));

      const localWeights = new Float64Array(kCount);
      let cellTotalWeight = 0;

      for (let py = iy0; py < iy1; py++) {
        const overlapY = Math.max(0, Math.min(py + 1, wy1) - Math.max(py, wy0));
        if (overlapY <= 0) continue;
        for (let px = ix0; px < ix1; px++) {
          const overlapX = Math.max(0, Math.min(px + 1, wx1) - Math.max(px, wx0));
          if (overlapX <= 0) continue;
          const areaW = overlapX * overlapY;
          const pIdx = workIndices[py * workW + px];
          localWeights[pIdx] += areaW;
          cellTotalWeight += areaW;
        }
      }

      if (cellTotalWeight <= 0) {
        rawGrid[r * cols + c] = bgIdx;
        continue;
      }

      // 若存在压倒性背景主色（占比 > 48%），优先检查格子内是否有足够显著的五官色或轮廓色
      let chosen = -1;
      if (bgGlobalRatio > 0.48) {
        let bestFeatureScore = -1;
        for (let k = 0; k < kCount; k++) {
          if (k === bgIdx) continue;
          const localRatio = localWeights[k] / cellTotalWeight;
          if (localRatio <= 0) continue;
          const gRatio = globalCounts[k] / totalWork;
          // 稀有五官色（如眼睛/腮红，占全图 < 4%）达到 22% 格子面积即激活；轮廓线（占全图 < 45%）达到 30% 即激活
          const minThresh = gRatio < 0.04 ? 0.22 : 0.30;
          if (localRatio >= minThresh) {
            const rarityBoost = gRatio < 0.04 ? 1.35 : 1.0;
            const score = localRatio * rarityBoost;
            if (score > bestFeatureScore) {
              bestFeatureScore = score;
              chosen = k;
            }
          }
        }
      }

      if (chosen < 0) {
        let maxW = -1;
        chosen = bgIdx;
        for (let k = 0; k < kCount; k++) {
          if (localWeights[k] > maxW) {
            maxW = localWeights[k];
            chosen = k;
          }
        }
      }

      rawGrid[r * cols + c] = chosen;
    }
  }

  return rawGrid;
}

function findNearestPaletteIndex(rgb, paletteRGB) {
  let bestIdx = 0;
  let bestDist = Infinity;
  for (let i = 0; i < paletteRGB.length; i++) {
    const d = redmeanDistanceSq(rgb, paletteRGB[i]);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }
  return bestIdx;
}

/**
 * 统计调色板各色用量并按从多到少排序，同时重映射网格索引
 */
function buildSortedPaletteAndGrid(rawGrid, paletteRGB, cols, rows) {
  const counts = new Array(paletteRGB.length).fill(0);
  for (let i = 0; i < rawGrid.length; i++) {
    counts[rawGrid[i]] += 1;
  }

  const order = paletteRGB
    .map((rgb, idx) => ({ rgb, oldIdx: idx, count: counts[idx] }))
    .filter((item) => item.count > 0)
    .sort((a, b) => b.count - a.count);

  const remap = new Map();
  const totalStitches = cols * rows;
  const palette = order.map((item, newIdx) => {
    remap.set(item.oldIdx, newIdx);
    return {
      index: newIdx,
      hex: rgbToHex(item.rgb[0], item.rgb[1], item.rgb[2]),
      rgb: item.rgb,
      symbol: SYMBOLS[newIdx % SYMBOLS.length],
      role: newIdx === 0 ? '主色 (MC)' : `配色 ${newIdx}`,
      count: item.count,
      ratioPercent: Number(((item.count / totalStitches) * 100).toFixed(1))
    };
  });

  const grid = [];
  for (let r = 0; r < rows; r++) {
    const rowArr = [];
    for (let c = 0; c < cols; c++) {
      rowArr.push(remap.get(rawGrid[r * cols + c]) || 0);
    }
    grid.push(rowArr);
  }

  return { palette, grid };
}

/**
 * 保边双边滤波平滑：抹平照片局部阴影、毛发噪点与压缩伪影，同时保持主体大轮廓锐利
 */
function bilateralSmoothGrid(sampled, cols, rows, passes = 2, rangeSigma = 58) {
  let current = sampled.map((p) => [p[0], p[1], p[2]]);
  const radius = 2;
  const spatialDenom = 2 * 1.6 * 1.6;
  const rangeDenom = 2 * rangeSigma * rangeSigma;

  for (let pass = 0; pass < passes; pass++) {
    const next = new Array(rows * cols);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const center = current[r * cols + c];
        let sumR = 0;
        let sumG = 0;
        let sumB = 0;
        let sumW = 0;

        for (let dr = -radius; dr <= radius; dr++) {
          const nr = r + dr;
          if (nr < 0 || nr >= rows) continue;
          for (let dc = -radius; dc <= radius; dc++) {
            const nc = c + dc;
            if (nc < 0 || nc >= cols) continue;
            const neighbor = current[nr * cols + nc];
            const distSpatialSq = dr * dr + dc * dc;
            const distColorSq = redmeanDistanceSq(center, neighbor);
            const w = Math.exp(-distSpatialSq / spatialDenom - distColorSq / rangeDenom);
            sumR += neighbor[0] * w;
            sumG += neighbor[1] * w;
            sumB += neighbor[2] * w;
            sumW += w;
          }
        }

        next[r * cols + c] = sumW > 0
          ? [sumR / sumW, sumG / sumW, sumB / sumW]
          : center.slice();
      }
    }
    current = next;
  }

  return current;
}

/**
 * 四周边框连通背景自动净化：
 * 识别图像外框主导背景色，从边界向内做梯度受限泛洪，将外围杂乱背景统一为干净纯底色，
 * 既防止背景抢占配色名额，又不会误伤主体内部不与边界连通的同色区域。
 */
function unifyBorderBackground(sampled, cols, rows, options = {}) {
  if (cols < 4 || rows < 4) return sampled;
  const borderIndices = [];
  for (let c = 0; c < cols; c++) {
    borderIndices.push(c);
    borderIndices.push((rows - 1) * cols + c);
  }
  for (let r = 1; r < rows - 1; r++) {
    borderIndices.push(r * cols);
    borderIndices.push(r * cols + (cols - 1));
  }

  // 按粗色桶聚合四周边框颜色，寻找主导背景色
  const buckets = new Map();
  for (let i = 0; i < borderIndices.length; i++) {
    const p = sampled[borderIndices[i]];
    const key = ((Math.round(p[0]) >> 4) << 8) | ((Math.round(p[1]) >> 4) << 4) | (Math.round(p[2]) >> 4);
    let b = buckets.get(key);
    if (!b) {
      b = { count: 0, sumR: 0, sumG: 0, sumB: 0 };
      buckets.set(key, b);
    }
    b.count += 1;
    b.sumR += p[0];
    b.sumG += p[1];
    b.sumB += p[2];
  }

  let bestBucket = null;
  for (const b of buckets.values()) {
    if (!bestBucket || b.count > bestBucket.count) bestBucket = b;
  }
  if (!bestBucket) return sampled;

  const seedRGB = [
    bestBucket.sumR / bestBucket.count,
    bestBucket.sumG / bestBucket.count,
    bestBucket.sumB / bestBucket.count
  ];

  const globalTolSq = Number(options.globalTolSq) || 8500;
  const stepTolSq = Number(options.stepTolSq) || 3200;
  // 色度保护锁：防止灰白背景泛洪穿过未闭合线条误吞马卡龙浅粉腮红、浅黄五官等低对比有色特征
  const maxChromaShiftSq = Number(options.maxChromaShiftSq) || 196;

  // 重新统计所有落在容差内的边框点，若不足边框总数的 30%，说明是满幅拼色图，不强行合并背景
  const seeds = [];
  let sumBgR = 0;
  let sumBgG = 0;
  let sumBgB = 0;
  for (let i = 0; i < borderIndices.length; i++) {
    const idx = borderIndices[i];
    const p = sampled[idx];
    if (redmeanDistanceSq(p, seedRGB) <= globalTolSq) {
      seeds.push(idx);
      sumBgR += p[0];
      sumBgG += p[1];
      sumBgB += p[2];
    }
  }

  if (seeds.length < borderIndices.length * 0.3) {
    return sampled;
  }

  const bgRGB = [
    Math.round(sumBgR / seeds.length),
    Math.round(sumBgG / seeds.length),
    Math.round(sumBgB / seeds.length)
  ];

  const visited = new Uint8Array(cols * rows);
  const queue = new Int32Array(cols * rows);
  let head = 0;
  let tail = 0;

  for (let i = 0; i < seeds.length; i++) {
    const idx = seeds[i];
    if (!visited[idx]) {
      visited[idx] = 1;
      queue[tail++] = idx;
    }
  }

  const bgRG = bgRGB[0] - bgRGB[1];
  const bgBG = bgRGB[2] - bgRGB[1];

  const dirs = [-1, 0, 1, 0, 0, -1, 0, 1];
  while (head < tail) {
    const currIdx = queue[head++];
    const currColor = sampled[currIdx];
    const cr = Math.floor(currIdx / cols);
    const cc = currIdx % cols;

    for (let d = 0; d < 8; d += 2) {
      const nr = cr + dirs[d];
      const nc = cc + dirs[d + 1];
      if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
      const nIdx = nr * cols + nc;
      if (visited[nIdx]) continue;

      const nextColor = sampled[nIdx];
      const dRG = (nextColor[0] - nextColor[1]) - bgRG;
      const dBG = (nextColor[2] - nextColor[1]) - bgBG;
      const chromaShiftSq = dRG * dRG + dBG * dBG;

      if (
        chromaShiftSq <= maxChromaShiftSq &&
        redmeanDistanceSq(nextColor, bgRGB) <= globalTolSq &&
        redmeanDistanceSq(nextColor, currColor) <= stepTolSq
      ) {
        visited[nIdx] = 1;
        queue[tail++] = nIdx;
      }
    }
  }

  const result = sampled.map((p, idx) => (visited[idx] ? bgRGB.slice() : p.slice()));
  return result;
}

/**
 * 8-连通碎块吞并（保护斜向轮廓线不断开，同时保护眼睛/腮红等稀有五官特征）：
 * 将面积小于 minRegionSize 针的非特征细碎孤岛归并入接触最多的相邻色块
 */
function mergeSmallRegions(rawGrid, cols, rows, minRegionSize = 3) {
  if (minRegionSize <= 1) return Int32Array.from(rawGrid);
  const work = Int32Array.from(rawGrid);
  const total = cols * rows;

  for (let pass = 0; pass < 2; pass++) {
    const colorTotals = new Map();
    for (let i = 0; i < total; i++) {
      colorTotals.set(work[i], (colorTotals.get(work[i]) || 0) + 1);
    }

    const visited = new Uint8Array(total);
    let changed = false;

    for (let start = 0; start < total; start++) {
      if (visited[start]) continue;
      const targetColor = work[start];
      const component = [start];
      const neighborFreq = new Map();
      visited[start] = 1;

      for (let i = 0; i < component.length; i++) {
        const idx = component[i];
        const r = Math.floor(idx / cols);
        const c = idx % cols;

        // 8-连通搜索同色组件（确保 45° 斜描边完整连通），4-邻域统计贴边邻居权重
        for (let dr = -1; dr <= 1; dr++) {
          const nr = r + dr;
          if (nr < 0 || nr >= rows) continue;
          for (let dc = -1; dc <= 1; dc++) {
            if (dr === 0 && dc === 0) continue;
            const nc = c + dc;
            if (nc < 0 || nc >= cols) continue;
            const nIdx = nr * cols + nc;
            const nColor = work[nIdx];
            if (nColor === targetColor) {
              if (!visited[nIdx]) {
                visited[nIdx] = 1;
                component.push(nIdx);
              }
            } else if (dr === 0 || dc === 0) {
              neighborFreq.set(nColor, (neighborFreq.get(nColor) || 0) + 2);
            } else {
              neighborFreq.set(nColor, (neighborFreq.get(nColor) || 0) + 1);
            }
          }
        }
      }

      // 稀有五官色（如眼睛/小鼻子，占全图 <= 3.5%）若已有 >= 2 针（或极小特征），予以保护不吞并
      const totalOfColor = colorTotals.get(targetColor) || 0;
      const isRareFeature = total >= 100 && totalOfColor > 0 && totalOfColor <= total * 0.035 && component.length >= 2;

      if (!isRareFeature && component.length < minRegionSize && neighborFreq.size > 0) {
        let bestNeighbor = targetColor;
        let bestCount = -1;
        for (const [colorIdx, cnt] of neighborFreq.entries()) {
          if (cnt > bestCount) {
            bestCount = cnt;
            bestNeighbor = colorIdx;
          }
        }
        if (bestNeighbor !== targetColor) {
          for (let i = 0; i < component.length; i++) {
            work[component[i]] = bestNeighbor;
          }
          changed = true;
        }
      }
    }

    if (!changed) break;
  }

  return work;
}

/**
 * 行向单针锯齿毛刺顺滑（带斜线与竖线保护）：
 * 若某格在横向呈 A - B - A 单针跳色，且上下行的正对及对角位置均无 B（即既非竖线也非斜轮廓线），则归并为 A。
 */
function smoothRowSpikes(rawGrid, cols, rows) {
  const out = Int32Array.from(rawGrid);
  if (cols < 3) return out;

  for (let r = 0; r < rows; r++) {
    for (let c = 1; c < cols - 1; c++) {
      const idx = r * cols + c;
      const cur = rawGrid[idx];
      const left = rawGrid[idx - 1];
      const right = rawGrid[idx + 1];
      if (left === right && cur !== left) {
        let hasVerticalOrDiagLink = false;
        for (const dr of [-1, 1]) {
          const nr = r + dr;
          if (nr < 0 || nr >= rows) continue;
          for (let dc = -1; dc <= 1; dc++) {
            const nc = c + dc;
            if (nc >= 0 && nc < cols && rawGrid[nr * cols + nc] === cur) {
              hasVerticalOrDiagLink = true;
              break;
            }
          }
          if (hasVerticalOrDiagLink) break;
        }
        if (!hasVerticalOrDiagLink) {
          out[idx] = left;
        }
      }
    }
  }
  return out;
}

/**
 * 双色剪影版画量化（Otsu 自适应阈值）：
 * 适合任意复杂实拍照片，一键提取高对比双色提花轮廓
 */
function quantizeSilhouette(sampled, cols, rows) {
  const total = cols * rows;
  const lumas = new Uint8Array(total);
  const hist = new Int32Array(256);

  for (let i = 0; i < total; i++) {
    const p = sampled[i];
    const y = clamp(Math.round(0.299 * p[0] + 0.587 * p[1] + 0.114 * p[2]), 0, 255);
    lumas[i] = y;
    hist[y] += 1;
  }

  let sumAll = 0;
  for (let t = 0; t < 256; t++) sumAll += t * hist[t];

  let sumB = 0;
  let wB = 0;
  let maxVar = -1;
  let threshold = 128;

  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sumAll - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > maxVar) {
      maxVar = between;
      threshold = t;
    }
  }

  const rawGrid = new Int32Array(total);
  let darkSum = [0, 0, 0, 0];
  let lightSum = [0, 0, 0, 0];

  for (let i = 0; i < total; i++) {
    const isDark = lumas[i] <= threshold;
    rawGrid[i] = isDark ? 1 : 0;
    const p = sampled[i];
    if (isDark) {
      darkSum[0] += p[0];
      darkSum[1] += p[1];
      darkSum[2] += p[2];
      darkSum[3] += 1;
    } else {
      lightSum[0] += p[0];
      lightSum[1] += p[1];
      lightSum[2] += p[2];
      lightSum[3] += 1;
    }
  }

  const lightRGB = lightSum[3] > 0
    ? [
        Math.round(lightSum[0] / lightSum[3] * 0.35 + 247 * 0.65),
        Math.round(lightSum[1] / lightSum[3] * 0.35 + 244 * 0.65),
        Math.round(lightSum[2] / lightSum[3] * 0.35 + 238 * 0.65)
      ]
    : [247, 244, 238];

  const darkRGB = darkSum[3] > 0
    ? [
        Math.round(darkSum[0] / darkSum[3] * 0.55 + 43 * 0.45),
        Math.round(darkSum[1] / darkSum[3] * 0.55 + 65 * 0.45),
        Math.round(darkSum[2] / darkSum[3] * 0.55 + 89 * 0.45)
      ]
    : [43, 65, 89];

  return {
    paletteRGB: [lightRGB, darkRGB],
    rawGrid
  };
}

/**
 * 清理完全孤立的 1×1 杂点（8邻域内无同色且多数邻格一致时，同化为周围主色）
 */
function despeckleRawGrid(rawGrid, cols, rows) {
  const cleaned = Int32Array.from(rawGrid);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const center = rawGrid[r * cols + c];
      let sameCount = 0;
      let validCount = 0;
      const neighborCounts = new Map();

      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (dr === 0 && dc === 0) continue;
          const nr = r + dr;
          const nc = c + dc;
          if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
          validCount += 1;
          const nv = rawGrid[nr * cols + nc];
          if (nv === center) {
            sameCount += 1;
          } else {
            neighborCounts.set(nv, (neighborCounts.get(nv) || 0) + 1);
          }
        }
      }

      if (sameCount === 0 && validCount >= 3) {
        let bestColor = center;
        let bestCount = 0;
        for (const [colorIdx, cnt] of neighborCounts.entries()) {
          if (cnt > bestCount) {
            bestCount = cnt;
            bestColor = colorIdx;
          }
        }
        if (bestCount >= Math.ceil(validCount * 0.6)) {
          cleaned[r * cols + c] = bestColor;
        }
      }
    }
  }
  return cleaned;
}

/**
 * 检查提花长浮线：同一行出现多种颜色且单色连续超过 maxFloat 针时，提示背面压线
 */
function analyzeColorworkFloats(grid, cols, rows, knittingMode = 'round', maxFloat = 5) {
  const warnings = [];
  let maxObservedSpan = 0;

  for (let rowNum = 1; rowNum <= rows; rowNum++) {
    const r = rows - rowNum;
    const row = grid[r];
    const uniqueColors = new Set(row);
    if (uniqueColors.size <= 1) continue;

    // 片织偶数行（反面）从左往右，其余从右往左
    const leftToRight = knittingMode === 'flat' && rowNum % 2 === 0;
    let currentColor = null;
    let runLen = 0;
    let rowMaxSpan = 0;

    for (let step = 0; step < cols; step++) {
      const c = leftToRight ? step : cols - 1 - step;
      const colorIdx = row[c];
      if (colorIdx === currentColor) {
        runLen += 1;
      } else {
        if (runLen > rowMaxSpan) rowMaxSpan = runLen;
        currentColor = colorIdx;
        runLen = 1;
      }
    }
    if (runLen > rowMaxSpan) rowMaxSpan = runLen;
    if (rowMaxSpan > maxObservedSpan) maxObservedSpan = rowMaxSpan;

    if (rowMaxSpan > maxFloat) {
      warnings.push({ rowNumber: rowNum, maxSpan: rowMaxSpan });
    }
  }

  return {
    threshold: maxFloat,
    maxObservedSpan,
    warningRowCount: warnings.length,
    sampleRows: warnings.slice(0, 6)
  };
}

/**
 * 主入口：将图像 RGBA 数据转换为完整棒针提花图解数据结构
 */
function generateColorworkChart(rgba, imgWidth, imgHeight, options = {}) {
  if (!rgba || !imgWidth || !imgHeight) {
    throw new Error('缺少有效的图像像素数据');
  }

  const dims = computeTargetDimensions({
    imgWidth,
    imgHeight,
    sizeMode: options.sizeMode || 'stitches',
    targetCols: options.targetCols,
    targetRows: options.targetRows,
    targetWidthCm: options.targetWidthCm,
    targetHeightCm: options.targetHeightCm,
    gauge: options.gauge
  });

  const simplifyMode = ['clean', 'bold', 'silhouette', 'detail'].includes(options.simplifyMode)
    ? options.simplifyMode
    : 'detail';
  const cleanBackground = Boolean(options.cleanBackground);
  const quantizeMode = options.quantizeMode === 'dither' ? 'dither' : 'crisp';
  const knittingMode = options.knittingMode === 'flat' ? 'flat' : 'round';
  const maxFloatWarning = clamp(Number(options.maxFloatWarning) || 5, 3, 12);
  const despeckle = options.despeckle !== false;

  // 在适中工作分辨率（~180px）上执行平滑与背景净化，避免直接在低分辨率针目格上模糊吞掉线条与五官
  const maxWorkDim = Math.max(dims.cols, dims.rows, 180);
  const workBuf = buildWorkingBuffer(
    rgba,
    imgWidth,
    imgHeight,
    maxWorkDim,
    simplifyMode === 'detail' && quantizeMode === 'dither' ? 'dither' : 'clean'
  );
  let workPixels = workBuf.pixels;
  const { workW, workH } = workBuf;

  // 1. 工作层轻度保边双边平滑（抚平实拍毛发噪点，收紧 rangeSigma 防止浅粉腮红被周围纯白冲淡）
  if (simplifyMode === 'clean') {
    workPixels = bilateralSmoothGrid(workPixels, workW, workH, 1, 32);
  } else if (simplifyMode === 'bold') {
    workPixels = bilateralSmoothGrid(workPixels, workW, workH, 2, 58);
  } else if (simplifyMode === 'silhouette') {
    workPixels = bilateralSmoothGrid(workPixels, workW, workH, 1, 48);
  }

  // 2. 工作层四周边框连通背景自动净化（若原图已是透明底贴纸则背景天然纯净，无需泛洪以防穿过断线轮廓）
  if (cleanBackground && !workBuf.hasTransparentBg) {
    workPixels = unifyBorderBackground(
      workPixels,
      workW,
      workH,
      simplifyMode === 'bold'
        ? { globalTolSq: 12500, stepTolSq: 4600, maxChromaShiftSq: 289 }
        : { globalTolSq: 8800, stepTolSq: 3200, maxChromaShiftSq: 196 }
    );
  }

  let paletteRGB;
  let finalRawGrid;

  if (simplifyMode === 'silhouette') {
    // 3a. 双色剪影版画模式：先将工作层采样到针目格再提取 Otsu 剪影
    const cellSampled = sampleGridRGB(
      Uint8ClampedArray.from(
        workPixels.flatMap((p) => [Math.round(p[0]), Math.round(p[1]), Math.round(p[2]), 255])
      ),
      workW,
      workH,
      dims.cols,
      dims.rows,
      'photo'
    );
    const sil = quantizeSilhouette(cellSampled, dims.cols, dims.rows);
    paletteRGB = sil.paletteRGB;
    let g = mergeSmallRegions(sil.rawGrid, dims.cols, dims.rows, 3);
    g = smoothRowSpikes(g, dims.cols, dims.rows);
    finalRawGrid = despeckle ? despeckleRawGrid(g, dims.cols, dims.rows) : g;
  } else {
    // 3b. 多色聚类模式：在工作层提取高辨识度调色板，再通过轮廓/五官优先采样聚合到针目网格
    const requestedK = clamp(Math.round(options.colorCount) || 4, 2, 8);
    const hasFixedPalette = Array.isArray(options.fixedPalette) && options.fixedPalette.length >= 2;
    if (hasFixedPalette) {
      paletteRGB = options.fixedPalette.slice(0, 8).map(hexToRgb);
    } else {
      paletteRGB = quantizeColorsKMeans(workPixels, requestedK, 16, workW, workH);
    }

    const runSamplingAndClean = (pal) => {
      let rg;
      if (simplifyMode === 'detail' && quantizeMode === 'dither') {
        const cellSampled = sampleGridRGB(rgba, imgWidth, imgHeight, dims.cols, dims.rows, 'photo');
        rg = new Int32Array(dims.cols * dims.rows);
        const work = cellSampled.map((p) => p.slice());
        const strength = 0.7;
        for (let r = 0; r < dims.rows; r++) {
          const serpentine = r % 2 === 1;
          for (let step = 0; step < dims.cols; step++) {
            const c = serpentine ? dims.cols - 1 - step : step;
            const idx = r * dims.cols + c;
            const oldPixel = work[idx];
            const pIdx = findNearestPaletteIndex(oldPixel, pal);
            rg[idx] = pIdx;
            const newPixel = pal[pIdx];
            const errR = (oldPixel[0] - newPixel[0]) * strength;
            const errG = (oldPixel[1] - newPixel[1]) * strength;
            const errB = (oldPixel[2] - newPixel[2]) * strength;
            const dir = serpentine ? -1 : 1;

            const diffuse = (nr, nc, weight) => {
              if (nr < 0 || nr >= dims.rows || nc < 0 || nc >= dims.cols) return;
              const nIdx = nr * dims.cols + nc;
              work[nIdx][0] = clamp(work[nIdx][0] + errR * weight, 0, 255);
              work[nIdx][1] = clamp(work[nIdx][1] + errG * weight, 0, 255);
              work[nIdx][2] = clamp(work[nIdx][2] + errB * weight, 0, 255);
            };
            diffuse(r, c + dir, 7 / 16);
            diffuse(r + 1, c - dir, 3 / 16);
            diffuse(r + 1, c, 5 / 16);
            diffuse(r + 1, c + dir, 1 / 16);
          }
        }
      } else {
        rg = sampleFeaturePreservingGrid(workPixels, workW, workH, dims.cols, dims.rows, pal);
      }

      if (simplifyMode === 'bold') {
        let g = mergeSmallRegions(rg, dims.cols, dims.rows, 5);
        g = smoothRowSpikes(g, dims.cols, dims.rows);
        return despeckle ? despeckleRawGrid(g, dims.cols, dims.rows) : g;
      }
      if (simplifyMode === 'clean') {
        let g = mergeSmallRegions(rg, dims.cols, dims.rows, 3);
        g = smoothRowSpikes(g, dims.cols, dims.rows);
        return g;
      }
      return despeckle ? despeckleRawGrid(rg, dims.cols, dims.rows) : rg;
    };

    finalRawGrid = runSamplingAndClean(paletteRGB);

    // 4. 零针废色心自动补位：若边缘伪影色心在网格中 0 针被淘汰导致颜色数不足，自动挖掘漏掉的次显著色（如浅粉腮红）补齐重采
    if (!hasFixedPalette && paletteRGB.length >= requestedK) {
      const usedSet = new Set(finalRawGrid);
      if (usedSet.size < requestedK) {
        const aliveSeeds = paletteRGB.filter((_, idx) => usedSet.has(idx));
        if (aliveSeeds.length > 0 && aliveSeeds.length < requestedK) {
          // 过滤掉已淘汰的边缘伪影附近像素，重新补选真正成片的次显著颜色
          const deadCentroids = paletteRGB.filter((_, idx) => !usedSet.has(idx));
          const filteredWork = workPixels.filter((p) => (
            deadCentroids.every((dc) => redmeanDistanceSq(p, dc) > 1600)
          ));
          if (filteredWork.length >= 100) {
            paletteRGB = quantizeColorsKMeans(filteredWork, requestedK, 12, 0, 0, aliveSeeds);
            finalRawGrid = runSamplingAndClean(paletteRGB);
          }
        }
      }
    }
  }

  const { palette, grid } = buildSortedPaletteAndGrid(finalRawGrid, paletteRGB, dims.cols, dims.rows);
  const floatReport = analyzeColorworkFloats(grid, dims.cols, dims.rows, knittingMode, maxFloatWarning);

  return {
    type: 'colorwork',
    cols: dims.cols,
    rows: dims.rows,
    widthCm: dims.widthCm,
    heightCm: dims.heightCm,
    gauge: dims.gauge,
    stitchAspect: dims.stitchAspect,
    knittingMode,
    simplifyMode,
    cleanBackground,
    quantizeMode,
    despeckle,
    palette,
    grid,
    floatReport
  };
}

/**
 * 重新统计现有网格的调色板计数与浮线报告（用于手动点改单元格后）
 */
function recomputeColorworkStats(payload, knittingMode = 'round', maxFloatWarning = 5) {
  const { cols, rows, grid, palette } = payload;
  const counts = new Array(palette.length).fill(0);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const idx = grid[r][c];
      if (idx >= 0 && idx < counts.length) counts[idx] += 1;
    }
  }
  const total = Math.max(1, cols * rows);
  const updatedPalette = palette.map((item, idx) => ({
    ...item,
    count: counts[idx],
    ratioPercent: Number(((counts[idx] / total) * 100).toFixed(1))
  }));
  const floatReport = analyzeColorworkFloats(grid, cols, rows, knittingMode, maxFloatWarning);
  return {
    ...payload,
    palette: updatedPalette,
    floatReport
  };
}

/**
 * 生成提花单行的分段读图口诀（按真实编织阅读方向合并连续同色针数）
 */
function describeColorworkRow(chart, rowNumber) {
  if (!chart || !chart.grid || rowNumber < 1 || rowNumber > chart.rows) {
    return { rowNumber, dirHint: '', text: '' };
  }
  const r = chart.rows - rowNumber;
  const row = chart.grid[r] || [];
  const leftToRight = chart.knittingMode === 'flat' && rowNumber % 2 === 0;
  const runs = [];

  for (let step = 0; step < chart.cols; step++) {
    const c = leftToRight ? step : chart.cols - 1 - step;
    const colorIdx = row[c] || 0;
    if (runs.length > 0 && runs[runs.length - 1].colorIdx === colorIdx) {
      runs[runs.length - 1].count += 1;
    } else {
      runs.push({ colorIdx, count: 1 });
    }
  }

  const palette = chart.palette || [];
  const text = runs
    .map((run) => {
      const swatch = palette[run.colorIdx] || {};
      const label = swatch.role || `色${run.colorIdx + 1}`;
      return `${label}${swatch.symbol ? `(${swatch.symbol})` : ''}×${run.count}`;
    })
    .join('，');

  return {
    rowNumber,
    dirHint: leftToRight ? '反面·从左往右' : '正面·从右往左',
    text
  };
}

module.exports = {
  SYMBOLS,
  computeTargetDimensions,
  sampleGridRGB,
  bilateralSmoothGrid,
  unifyBorderBackground,
  mergeSmallRegions,
  smoothRowSpikes,
  quantizeSilhouette,
  quantizeColorsKMeans,
  despeckleRawGrid,
  analyzeColorworkFloats,
  generateColorworkChart,
  recomputeColorworkStats,
  describeColorworkRow,
  hexToRgb,
  rgbToHex
};
