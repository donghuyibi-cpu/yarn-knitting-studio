/**
 * 参数化棒针符号花样排布引擎
 *
 * 根据用户选定的花样组合与参数（总针数、总行数、编织方式、对称/循环模式、边针、间隔、底边等），
 * 自动计算排针方案、校验加减针平衡、生成完整网格（grid[0] 为顶行）及逐行文字编织说明。
 */

const {
  STITCH_DEFS,
  MOTIF_MAP,
  parseStitchToken,
  getStitchDef
} = require('./stitchLibrary');

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

/**
 * 校验单行花样针法序列的针数守恒（消耗针数 vs 产出针数）
 */
function validateMotifRow(rowTokens) {
  let consumed = 0;
  let produced = 0;
  let i = 0;
  while (i < rowTokens.length) {
    const token = rowTokens[i];
    const { baseCode, cableIndex } = parseStitchToken(token);
    const def = STITCH_DEFS[baseCode] || STITCH_DEFS.K;

    if (cableIndex >= 0 && def.span && def.span > 1) {
      // 验证连续麻花切片完整
      const span = def.span;
      let validSpan = true;
      for (let k = 0; k < span; k++) {
        if (rowTokens[i + k] !== `${baseCode}:${k}`) {
          validSpan = false;
          break;
        }
      }
      if (!validSpan) {
        return { valid: false, consumed, produced, error: `麻花 ${baseCode} 切片不完整` };
      }
      consumed += def.consumed;
      produced += def.produced;
      i += span;
    } else {
      consumed += def.consumed;
      produced += def.produced;
      i += 1;
    }
  }
  return {
    valid: consumed === rowTokens.length && produced === rowTokens.length,
    consumed,
    produced
  };
}

/**
 * 构建选定花样组合的一套基础块序列（含花样间间隔）
 */
function expandComboUnit(items, gapStitches, gapStitch) {
  const blocks = [];
  const validItems = (items || []).filter((item) => item && MOTIF_MAP[item.motifId]);

  validItems.forEach((item) => {
    const repeat = clamp(Number(item.repeat) || 1, 1, 10);
    for (let r = 0; r < repeat; r++) {
      blocks.push({ type: 'motif', motif: MOTIF_MAP[item.motifId] });
    }
  });

  if (blocks.length === 0) {
    return { segments: [], unitWidth: 0 };
  }

  const segments = [];
  const safeGap = clamp(Number(gapStitches) || 0, 0, 12);
  const gapCode = STITCH_DEFS[gapStitch] ? gapStitch : 'P';

  blocks.forEach((blk, idx) => {
    if (idx > 0 && safeGap > 0) {
      segments.push({ type: 'fill', width: safeGap, code: gapCode, label: '间隔针' });
    }
    segments.push({ type: 'motif', width: blk.motif.width, motif: blk.motif });
  });

  const unitWidth = segments.reduce((acc, s) => acc + s.width, 0);
  return { segments, unitWidth };
}

function getFillToken(fillSpec, rowNumFromBottom, colIndex) {
  if (fillSpec === 'moss' || fillSpec === 'seed' || fillSpec === 'rib_1x1' || fillSpec === 'rib_2x2' || fillSpec === 'garter') {
    const motif = MOTIF_MAP[fillSpec];
    const r = (rowNumFromBottom - 1) % motif.height;
    const c = colIndex % motif.width;
    return motif.rows[r][c];
  }
  return STITCH_DEFS[fillSpec] ? fillSpec : 'P';
}

/**
 * 将一段横向切片布局展开为特定行号（1-based 从底往上）的完整针法数组
 */
function renderRowFromSegments(segments, rowNumFromBottom, leftPad, rightPad, selvedge, paddingStyle) {
  const row = [];

  for (let i = 0; i < selvedge; i++) {
    row.push('K');
  }
  for (let i = 0; i < leftPad; i++) {
    row.push(getFillToken(paddingStyle, rowNumFromBottom, i));
  }

  for (const seg of segments) {
    if (seg.type === 'fill') {
      for (let i = 0; i < seg.width; i++) {
        row.push(seg.code);
      }
    } else if (seg.type === 'motif') {
      const m = seg.motif;
      const motifRowIdx = (rowNumFromBottom - 1) % m.height;
      const motifRow = m.rows[motifRowIdx];
      for (let i = 0; i < motifRow.length; i++) {
        row.push(motifRow[i]);
      }
    }
  }

  for (let i = 0; i < rightPad; i++) {
    row.push(getFillToken(paddingStyle, rowNumFromBottom, i));
  }
  for (let i = 0; i < selvedge; i++) {
    row.push('K');
  }

  return row;
}

/**
 * 生成单行的简明中文文字编织说明（支持片织反面自动转换与RLE连续合并）
 */
function describeRowTokens(rowTokens, rowNumber, knittingMode) {
  const isWrongSide = knittingMode === 'flat' && rowNumber % 2 === 0;
  const ordered = [];

  if (isWrongSide) {
    // 片织偶数行：从左往右织，需保留多格麻花整体顺序
    let i = 0;
    while (i < rowTokens.length) {
      const token = rowTokens[i];
      const { baseCode, cableIndex } = parseStitchToken(token);
      const def = getStitchDef(token);
      if (cableIndex === 0 && def.span > 1) {
        ordered.push({ code: baseCode, def });
        i += def.span;
      } else {
        ordered.push({ code: baseCode, def });
        i += 1;
      }
    }
  } else {
    // 正面行 / 圈织：从右往左读图
    let i = rowTokens.length - 1;
    while (i >= 0) {
      const token = rowTokens[i];
      const { baseCode, cableIndex } = parseStitchToken(token);
      const def = getStitchDef(token);
      if (cableIndex >= 0 && def.span > 1) {
        ordered.push({ code: baseCode, def });
        i -= cableIndex + 1;
      } else {
        ordered.push({ code: baseCode, def });
        i -= 1;
      }
    }
  }

  // 合并相邻相同的针法说明
  const parts = [];
  for (const item of ordered) {
    const label = isWrongSide ? item.def.wsInstruction : item.def.rsInstruction;
    if (parts.length > 0 && parts[parts.length - 1].label === label) {
      parts[parts.length - 1].count += 1;
    } else {
      parts.push({ label, count: 1 });
    }
  }

  const text = parts
    .map((p) => (p.count > 1 ? `${p.count}${p.label}` : p.label))
    .join('，');

  const dirHint = isWrongSide ? '反面·从左往右' : '正面·从右往左';
  return {
    rowNumber,
    side: isWrongSide ? 'WS' : 'RS',
    dirHint,
    text
  };
}

/**
 * 主入口：根据参数自动排布生成棒针符号花样图解
 */
function generatePatternChart(options = {}) {
  const totalStitches = clamp(Math.round(Number(options.totalStitches) || 36), 6, 140);
  const totalRows = clamp(Math.round(Number(options.totalRows) || 24), 4, 180);
  const knittingMode = options.knittingMode === 'round' ? 'round' : 'flat';
  const layoutMode = options.layoutMode === 'repeat' ? 'repeat' : 'center';
  const selvedgeStitches = knittingMode === 'round'
    ? 0
    : clamp(Math.round(Number(options.selvedgeStitches ?? 1)), 0, 4);
  const gapStitches = clamp(Math.round(Number(options.gapStitches ?? 2)), 0, 12);
  const gapStitch = options.gapStitch === 'K' ? 'K' : 'P';
  const paddingStitch = options.paddingStitch || 'P';
  const bottomBorderRows = clamp(Math.round(Number(options.bottomBorderRows) || 0), 0, Math.floor(totalRows / 2));
  const bottomBorderMotifId = options.bottomBorderMotifId || 'rib_1x1';
  const gauge = {
    stitches: clamp(Number(options.gauge && options.gauge.stitches) || 20, 4, 80),
    rows: clamp(Number(options.gauge && options.gauge.rows) || 26, 4, 100)
  };

  const items = Array.isArray(options.items) && options.items.length > 0
    ? options.items
    : [{ motifId: 'cable_4_left', repeat: 1 }];

  const { segments: baseSegments, unitWidth } = expandComboUnit(items, gapStitches, gapStitch);
  if (unitWidth === 0) {
    throw new Error('请至少选择一个有效花样模块');
  }

  const innerAvailable = totalStitches - selvedgeStitches * 2;
  if (innerAvailable < 1) {
    throw new Error('总针数太小，无法容纳边针');
  }

  const warnings = [];
  let activeSegments = [];
  let repeatCount = 1;

  if (layoutMode === 'repeat') {
    if (unitWidth > innerAvailable) {
      warnings.push(`所选花样组合单组需 ${unitWidth} 针，已超出可用内针数 ${innerAvailable} 针，已自动降级为裁剪适配（建议适当增加总针数）`);
    }
    const unitWithGap = unitWidth + gapStitches;
    repeatCount = Math.max(1, Math.floor((innerAvailable + gapStitches) / unitWithGap));
    for (let r = 0; r < repeatCount; r++) {
      if (r > 0 && gapStitches > 0) {
        activeSegments.push({ type: 'fill', width: gapStitches, code: gapStitch, label: '循环间隔' });
      }
      activeSegments.push(...baseSegments);
    }
  } else {
    activeSegments = baseSegments.slice();
  }

  let patternUsedWidth = activeSegments.reduce((acc, s) => acc + s.width, 0);

  // 若仍然超过可用针数，逐个裁剪末尾花样块或截断并给出清晰提示
  if (patternUsedWidth > innerAvailable) {
    if (layoutMode === 'center') {
      warnings.push(`花样组合共需 ${patternUsedWidth} 针，超出可用内针数 ${innerAvailable} 针，已从外围裁剪适配，建议将总针数设为至少 ${patternUsedWidth + selvedgeStitches * 2} 针`);
    }
  }

  const remaining = innerAvailable - patternUsedWidth;
  const leftPad = remaining > 0 ? Math.floor(remaining / 2) : 0;
  const rightPad = remaining > 0 ? remaining - leftPad : 0;

  // 构建 1..totalRows（底部到顶部）的每行数据，再反转为 grid[0] = 顶行
  const bottomUpRows = [];
  const rowInstructions = [];
  const usedSymbolSet = new Set();

  for (let rowNum = 1; rowNum <= totalRows; rowNum++) {
    let rowTokens;
    if (rowNum <= bottomBorderRows) {
      // 底边区域（如 1x1 罗纹 / 搓板针）
      rowTokens = [];
      for (let c = 0; c < totalStitches; c++) {
        if (c < selvedgeStitches || c >= totalStitches - selvedgeStitches) {
          rowTokens.push('K');
        } else {
          rowTokens.push(getFillToken(bottomBorderMotifId, rowNum, c - selvedgeStitches));
        }
      }
    } else {
      const bodyRowNum = rowNum - bottomBorderRows;
      let rawRow = renderRowFromSegments(
        activeSegments,
        bodyRowNum,
        leftPad,
        rightPad,
        selvedgeStitches,
        paddingStitch
      );

      // 若超宽，居中裁剪保证总针数严格等于 totalStitches（尽量不切断麻花切片）
      if (rawRow.length > totalStitches) {
        const excess = rawRow.length - totalStitches;
        const cutLeft = Math.floor(excess / 2);
        rawRow = rawRow.slice(cutLeft, cutLeft + totalStitches);
        // 清理边缘可能被截断的麻花残片
        for (let c = 0; c < rawRow.length; c++) {
          const { baseCode, cableIndex } = parseStitchToken(rawRow[c]);
          const def = STITCH_DEFS[baseCode];
          if (cableIndex >= 0 && def && def.span) {
            const start = c - cableIndex;
            const end = start + def.span - 1;
            if (start < 0 || end >= rawRow.length) {
              rawRow[c] = 'K';
            }
          }
        }
      }
      rowTokens = rawRow;
    }

    const rowCheck = validateMotifRow(rowTokens);
    if (!rowCheck.valid) {
      warnings.push(`第 ${rowNum} 行存在针数不平衡（消耗 ${rowCheck.consumed} / 产出 ${rowCheck.produced}）`);
    }

    rowTokens.forEach((t) => usedSymbolSet.add(parseStitchToken(t).baseCode));
    bottomUpRows.push(rowTokens);
    rowInstructions.push(describeRowTokens(rowTokens, rowNum, knittingMode));
  }

  // 翻转为顶行在 index 0
  const grid = bottomUpRows.slice().reverse();

  // 生成排版结构摘要
  const layoutParts = [];
  if (selvedgeStitches > 0) layoutParts.push(`左边针 ${selvedgeStitches}`);
  if (leftPad > 0) layoutParts.push(`左缓冲 ${leftPad}`);
  if (layoutMode === 'repeat') {
    layoutParts.push(`花样循环 ×${repeatCount}（每组 ${unitWidth} 针）`);
  } else {
    const names = items
      .filter((it) => MOTIF_MAP[it.motifId])
      .map((it) => `${MOTIF_MAP[it.motifId].name}${(it.repeat || 1) > 1 ? `×${it.repeat}` : ''}`)
      .join(' + ');
    layoutParts.push(`[${names}]（共 ${Math.min(patternUsedWidth, innerAvailable)} 针）`);
  }
  if (rightPad > 0) layoutParts.push(`右缓冲 ${rightPad}`);
  if (selvedgeStitches > 0) layoutParts.push(`右边针 ${selvedgeStitches}`);

  const legend = Array.from(usedSymbolSet)
    .map((code) => STITCH_DEFS[code])
    .filter(Boolean);

  return {
    type: 'pattern',
    cols: totalStitches,
    rows: totalRows,
    widthCm: Number(((totalStitches / gauge.stitches) * 10).toFixed(1)),
    heightCm: Number(((totalRows / gauge.rows) * 10).toFixed(1)),
    gauge,
    stitchAspect: gauge.rows / gauge.stitches,
    knittingMode,
    layoutMode,
    selvedgeStitches,
    gapStitches,
    gapStitch,
    paddingStitch,
    bottomBorderRows,
    bottomBorderMotifId,
    repeatCount,
    leftPad,
    rightPad,
    layoutSummary: `总 ${totalStitches} 针 = ${layoutParts.join(' + ')}`,
    recommendedMinStitches: unitWidth + selvedgeStitches * 2,
    warnings: Array.from(new Set(warnings)),
    legend,
    grid,
    rowInstructions
  };
}

module.exports = {
  validateMotifRow,
  expandComboUnit,
  describeRowTokens,
  generatePatternChart
};
