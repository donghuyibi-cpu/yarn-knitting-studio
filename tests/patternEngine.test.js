const test = require('node:test');
const assert = require('node:assert/strict');
const { MOTIFS, PRESET_COMBOS } = require('../miniprogram/utils/stitchLibrary');
const {
  validateMotifRow,
  generatePatternChart
} = require('../miniprogram/utils/patternEngine');

test('every built-in motif strictly conserves stitch counts on every row', () => {
  for (const motif of MOTIFS) {
    assert.equal(motif.rows.length, motif.height, `${motif.id} height mismatch`);
    motif.rows.forEach((row, idx) => {
      assert.equal(row.length, motif.width, `${motif.id} row ${idx + 1} width mismatch`);
      const check = validateMotifRow(row);
      assert.equal(
        check.valid,
        true,
        `${motif.id} row ${idx + 1} failed stitch conservation: consumed=${check.consumed}, produced=${check.produced}, err=${check.error}`
      );
    });
  }
});

test('all preset combos generate balanced grids with exact requested dimensions', () => {
  for (const preset of PRESET_COMBOS) {
    const chart = generatePatternChart({
      ...preset,
      knittingMode: 'flat'
    });
    assert.equal(chart.cols, preset.totalStitches);
    assert.equal(chart.rows, preset.totalRows);
    assert.equal(chart.grid.length, preset.totalRows);
    chart.grid.forEach((row) => assert.equal(row.length, preset.totalStitches));
    assert.equal(chart.warnings.length, 0, `${preset.id} unexpected warnings: ${chart.warnings.join('; ')}`);
    assert.equal(chart.rowInstructions.length, preset.totalRows);
    if (preset.layoutMode === 'center') {
      assert.equal(chart.leftPad, chart.rightPad, `${preset.id} should have symmetric padding`);
    }
  }
});

test('patternEngine generates symmetric center layout and wrong-side instructions', () => {
  const chart = generatePatternChart({
    totalStitches: 26,
    totalRows: 12,
    layoutMode: 'center',
    knittingMode: 'flat',
    selvedgeStitches: 1,
    gapStitches: 2,
    paddingStitch: 'P',
    bottomBorderRows: 2,
    bottomBorderMotifId: 'rib_1x1',
    items: [
      { motifId: 'cable_4_left', repeat: 1 },
      { motifId: 'cable_4_right', repeat: 1 }
    ]
  });

  // 1 selvedge + 6 + 2 gap + 6 + 1 selvedge = 16 -> 10 remaining -> leftPad 5, rightPad 5
  assert.equal(chart.leftPad, 5);
  assert.equal(chart.rightPad, 5);
  assert.equal(chart.warnings.length, 0);

  // Row 1 is bottom-most row in grid[totalRows - 1]
  // Row 2 is wrong side in flat knitting
  assert.equal(chart.rowInstructions[0].side, 'RS');
  assert.equal(chart.rowInstructions[1].side, 'WS');
  assert.match(chart.rowInstructions[1].dirHint, /反面/);
});

test('patternEngine tiles repeat mode and warns gracefully when pattern exceeds totalStitches', () => {
  const tiled = generatePatternChart({
    totalStitches: 28,
    totalRows: 8,
    layoutMode: 'repeat',
    knittingMode: 'round',
    gapStitches: 1,
    items: [{ motifId: 'lace_diamond', repeat: 1 }]
  });
  // 28 stitches with 7-st motif + 1 gap -> fits 3 repeats (7+1+7+1+7 = 23)
  assert.equal(tiled.repeatCount, 3);
  assert.equal(tiled.warnings.length, 0);

  const narrow = generatePatternChart({
    totalStitches: 12,
    totalRows: 8,
    layoutMode: 'center',
    knittingMode: 'flat',
    selvedgeStitches: 1,
    items: [{ motifId: 'lace_leaf', repeat: 1 }, { motifId: 'cable_6', repeat: 1 }]
  });
  assert.equal(narrow.cols, 12);
  assert.ok(narrow.warnings.length > 0);
  narrow.grid.forEach((row) => assert.equal(row.length, 12));
});
