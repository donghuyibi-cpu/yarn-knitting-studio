/**
 * 棒针基础符号库与可组合经典花样单元库
 *
 * 约定：
 * - 符号均按「从正面看的效果」（日系/国标通用棒针符号）定义。
 * - motif.rows[0] 为第 1 行（底部起织行），motif.rows[height - 1] 为最顶行。
 * - 跨多格麻花使用 '<CABLE_CODE>:<index>' 表示，例如 'C4F:0'..'C4F:3'。
 */

const STITCH_DEFS = {
  K: {
    code: 'K',
    name: '下针（正针）',
    enName: 'Knit',
    symbol: '|',
    consumed: 1,
    produced: 1,
    wsInstruction: '上针（反针）',
    rsInstruction: '下针'
  },
  P: {
    code: 'P',
    name: '上针（反针）',
    enName: 'Purl',
    symbol: '—',
    consumed: 1,
    produced: 1,
    wsInstruction: '下针（正针）',
    rsInstruction: '上针'
  },
  YO: {
    code: 'YO',
    name: '空加针（挂线）',
    enName: 'Yarn Over',
    symbol: '○',
    consumed: 0,
    produced: 1,
    wsInstruction: '空加针',
    rsInstruction: '空加针'
  },
  K2TOG: {
    code: 'K2TOG',
    name: '右上二并一',
    enName: 'Knit 2 Together',
    symbol: '╱',
    consumed: 2,
    produced: 1,
    wsInstruction: '反面对应右上二并一（上针二并一）',
    rsInstruction: '右上二并一'
  },
  SSK: {
    code: 'SSK',
    name: '左上二并一',
    enName: 'Slip Slip Knit',
    symbol: '╲',
    consumed: 2,
    produced: 1,
    wsInstruction: '反面对应左上二并一（扭上针二并一）',
    rsInstruction: '左上二并一'
  },
  SK2P: {
    code: 'SK2P',
    name: '中上三并一',
    enName: 'Centered Double Decrease',
    symbol: '△',
    consumed: 3,
    produced: 1,
    wsInstruction: '反面对应中上三并一',
    rsInstruction: '中上三并一'
  },
  SL: {
    code: 'SL',
    name: '滑针（挑下不织）',
    enName: 'Slip Stitch',
    symbol: 'V',
    consumed: 1,
    produced: 1,
    wsInstruction: '滑针（线在面）',
    rsInstruction: '滑针（线在背）'
  },
  C2F: {
    code: 'C2F',
    name: '左上2针小扭花',
    enName: '2-st Left Twist',
    symbol: '交叉2',
    span: 2,
    consumed: 2,
    produced: 2,
    direction: 'left',
    wsInstruction: '反面扭花',
    rsInstruction: '2针左上交叉'
  },
  C2B: {
    code: 'C2B',
    name: '右上2针小扭花',
    enName: '2-st Right Twist',
    symbol: '交叉2',
    span: 2,
    consumed: 2,
    produced: 2,
    direction: 'right',
    wsInstruction: '反面扭花',
    rsInstruction: '2针右上交叉'
  },
  C4F: {
    code: 'C4F',
    name: '左上4针麻花',
    enName: '4-st Left Cable',
    symbol: '麻花4左',
    span: 4,
    consumed: 4,
    produced: 4,
    direction: 'left',
    wsInstruction: '反面4针左上交叉',
    rsInstruction: '4针左上麻花（前2针挑麻花针放前，织后2下针再织麻花针2下针）'
  },
  C4B: {
    code: 'C4B',
    name: '右上4针麻花',
    enName: '4-st Right Cable',
    symbol: '麻花4右',
    span: 4,
    consumed: 4,
    produced: 4,
    direction: 'right',
    wsInstruction: '反面4针右上交叉',
    rsInstruction: '4针右上麻花（前2针挑麻花针放后，织后2下针再织麻花针2下针）'
  },
  C6F: {
    code: 'C6F',
    name: '左上6针麻花',
    enName: '6-st Left Cable',
    symbol: '麻花6左',
    span: 6,
    consumed: 6,
    produced: 6,
    direction: 'left',
    wsInstruction: '反面6针左上交叉',
    rsInstruction: '6针左上麻花（3+3交叉，麻花针放前）'
  },
  C6B: {
    code: 'C6B',
    name: '右上6针麻花',
    enName: '6-st Right Cable',
    symbol: '麻花6右',
    span: 6,
    consumed: 6,
    produced: 6,
    direction: 'right',
    wsInstruction: '反面6针右上交叉',
    rsInstruction: '6针右上麻花（3+3交叉，麻花针放后）'
  }
};

function parseStitchToken(token) {
  if (!token) return { baseCode: 'K', cableIndex: -1 };
  const str = String(token);
  const sep = str.indexOf(':');
  if (sep === -1) {
    return { baseCode: str, cableIndex: -1 };
  }
  return {
    baseCode: str.slice(0, sep),
    cableIndex: Number(str.slice(sep + 1))
  };
}

function getStitchDef(token) {
  const { baseCode } = parseStitchToken(token);
  return STITCH_DEFS[baseCode] || STITCH_DEFS.K;
}

const MOTIF_CATEGORIES = [
  { id: 'all', label: '全部花样' },
  { id: 'texture', label: '肌理/罗纹' },
  { id: 'cable', label: '麻花/绞花' },
  { id: 'lace', label: '镂空/蕾丝' }
];

const MOTIFS = [
  {
    id: 'rib_1x1',
    name: '1×1 单罗纹',
    category: 'texture',
    width: 2,
    height: 2,
    desc: '经典高弹罗纹，适合袖口、领口与围巾',
    rows: [
      ['K', 'P'],
      ['K', 'P']
    ]
  },
  {
    id: 'rib_2x2',
    name: '2×2 双罗纹',
    category: 'texture',
    width: 4,
    height: 2,
    desc: '立体条纹弹性边，毛衣底边最常用',
    rows: [
      ['K', 'K', 'P', 'P'],
      ['K', 'K', 'P', 'P']
    ]
  },
  {
    id: 'seed',
    name: '单桂花针',
    category: 'texture',
    width: 2,
    height: 2,
    desc: '正反交替颗粒感，不易卷边',
    rows: [
      ['K', 'P'],
      ['P', 'K']
    ]
  },
  {
    id: 'moss',
    name: '双桂花针',
    category: 'texture',
    width: 2,
    height: 4,
    desc: '两行错位交替，肌理比单桂花更明显',
    rows: [
      ['K', 'P'],
      ['K', 'P'],
      ['P', 'K'],
      ['P', 'K']
    ]
  },
  {
    id: 'garter',
    name: '搓板针（起伏针）',
    category: 'texture',
    width: 1,
    height: 2,
    desc: '一棱一棱横向凹凸，新手最易上手',
    rows: [['K'], ['P']]
  },
  {
    id: 'waffle',
    name: '华夫格花样',
    category: 'texture',
    width: 3,
    height: 4,
    desc: '立体方格凹槽，厚实保暖适合毯子和毛衣',
    rows: [
      ['K', 'P', 'P'],
      ['K', 'P', 'P'],
      ['K', 'K', 'K'],
      ['P', 'P', 'P']
    ]
  },
  {
    id: 'twist_2',
    name: '2针小扭花',
    category: 'cable',
    width: 4,
    height: 4,
    desc: '含两侧各1针反针衬底，纤细精致的麻花竖条',
    rows: [
      ['P', 'K', 'K', 'P'],
      ['P', 'C2F:0', 'C2F:1', 'P'],
      ['P', 'K', 'K', 'P'],
      ['P', 'K', 'K', 'P']
    ]
  },
  {
    id: 'cable_4_left',
    name: '4针经典麻花（左）',
    category: 'cable',
    width: 6,
    height: 6,
    desc: '含两侧各1针反针衬底，每6行左扭一次',
    rows: [
      ['P', 'K', 'K', 'K', 'K', 'P'],
      ['P', 'K', 'K', 'K', 'K', 'P'],
      ['P', 'C4F:0', 'C4F:1', 'C4F:2', 'C4F:3', 'P'],
      ['P', 'K', 'K', 'K', 'K', 'P'],
      ['P', 'K', 'K', 'K', 'K', 'P'],
      ['P', 'K', 'K', 'K', 'K', 'P']
    ]
  },
  {
    id: 'cable_4_right',
    name: '4针经典麻花（右）',
    category: 'cable',
    width: 6,
    height: 6,
    desc: '含两侧各1针反针衬底，可与左麻花做对称排布',
    rows: [
      ['P', 'K', 'K', 'K', 'K', 'P'],
      ['P', 'K', 'K', 'K', 'K', 'P'],
      ['P', 'C4B:0', 'C4B:1', 'C4B:2', 'C4B:3', 'P'],
      ['P', 'K', 'K', 'K', 'K', 'P'],
      ['P', 'K', 'K', 'K', 'K', 'P'],
      ['P', 'K', 'K', 'K', 'K', 'P']
    ]
  },
  {
    id: 'cable_6',
    name: '6针复古大麻花',
    category: 'cable',
    width: 8,
    height: 8,
    desc: '含两侧各1针反针衬底，立体感十足的经典粗麻花',
    rows: [
      ['P', 'K', 'K', 'K', 'K', 'K', 'K', 'P'],
      ['P', 'K', 'K', 'K', 'K', 'K', 'K', 'P'],
      ['P', 'C6F:0', 'C6F:1', 'C6F:2', 'C6F:3', 'C6F:4', 'C6F:5', 'P'],
      ['P', 'K', 'K', 'K', 'K', 'K', 'K', 'P'],
      ['P', 'K', 'K', 'K', 'K', 'K', 'K', 'P'],
      ['P', 'K', 'K', 'K', 'K', 'K', 'K', 'P'],
      ['P', 'K', 'K', 'K', 'K', 'K', 'K', 'P'],
      ['P', 'K', 'K', 'K', 'K', 'K', 'K', 'P']
    ]
  },
  {
    id: 'cable_double_8',
    name: '对称蝴蝶结麻花',
    category: 'cable',
    width: 10,
    height: 8,
    desc: '8针双股一开一合组成波浪/XO纹理，两侧带反针衬底',
    rows: [
      ['P', 'K', 'K', 'K', 'K', 'K', 'K', 'K', 'K', 'P'],
      ['P', 'K', 'K', 'K', 'K', 'K', 'K', 'K', 'K', 'P'],
      ['P', 'C4B:0', 'C4B:1', 'C4B:2', 'C4B:3', 'C4F:0', 'C4F:1', 'C4F:2', 'C4F:3', 'P'],
      ['P', 'K', 'K', 'K', 'K', 'K', 'K', 'K', 'K', 'P'],
      ['P', 'K', 'K', 'K', 'K', 'K', 'K', 'K', 'K', 'P'],
      ['P', 'K', 'K', 'K', 'K', 'K', 'K', 'K', 'K', 'P'],
      ['P', 'C4F:0', 'C4F:1', 'C4F:2', 'C4F:3', 'C4B:0', 'C4B:1', 'C4B:2', 'C4B:3', 'P'],
      ['P', 'K', 'K', 'K', 'K', 'K', 'K', 'K', 'K', 'P']
    ]
  },
  {
    id: 'lace_eyelet',
    name: '斜行狗牙镂空',
    category: 'lace',
    width: 4,
    height: 4,
    desc: '错位孔洞透气花纹，适合春夏开衫或轻薄披肩',
    rows: [
      ['YO', 'K2TOG', 'K', 'K'],
      ['K', 'K', 'K', 'K'],
      ['K', 'K', 'YO', 'K2TOG'],
      ['K', 'K', 'K', 'K']
    ]
  },
  {
    id: 'lace_diamond',
    name: '菱形网眼镂空',
    category: 'lace',
    width: 7,
    height: 8,
    desc: '经典对称菱形镂空单元，居中或平铺都很优雅',
    rows: [
      ['K', 'K', 'K', 'K', 'K', 'K', 'K'],
      ['K', 'K', 'K', 'K', 'K', 'K', 'K'],
      ['K', 'K', 'YO', 'SK2P', 'YO', 'K', 'K'],
      ['K', 'K', 'K', 'K', 'K', 'K', 'K'],
      ['K', 'YO', 'SSK', 'K', 'K2TOG', 'YO', 'K'],
      ['K', 'K', 'K', 'K', 'K', 'K', 'K'],
      ['K', 'K', 'YO', 'SK2P', 'YO', 'K', 'K'],
      ['K', 'K', 'K', 'K', 'K', 'K', 'K']
    ]
  },
  {
    id: 'lace_leaf',
    name: '浪漫树叶镂空',
    category: 'lace',
    width: 9,
    height: 10,
    desc: '9针优雅叶脉镂空，两侧配反针衬底更立体',
    rows: [
      ['P', 'P', 'P', 'K', 'K', 'K', 'P', 'P', 'P'],
      ['P', 'P', 'P', 'K', 'K', 'K', 'P', 'P', 'P'],
      ['P', 'P', 'SSK', 'YO', 'K', 'YO', 'K2TOG', 'P', 'P'],
      ['P', 'P', 'K', 'K', 'K', 'K', 'K', 'P', 'P'],
      ['P', 'SSK', 'K', 'YO', 'K', 'YO', 'K', 'K2TOG', 'P'],
      ['P', 'K', 'K', 'K', 'K', 'K', 'K', 'K', 'P'],
      ['P', 'YO', 'K2TOG', 'K', 'K', 'K', 'SSK', 'YO', 'P'],
      ['P', 'P', 'K', 'K', 'K', 'K', 'K', 'P', 'P'],
      ['P', 'P', 'YO', 'K2TOG', 'K', 'SSK', 'YO', 'P', 'P'],
      ['P', 'P', 'P', 'K', 'K', 'K', 'P', 'P', 'P']
    ]
  },
  {
    id: 'lace_feather',
    name: '波浪羽毛花（孔雀尾）',
    category: 'lace',
    width: 11,
    height: 4,
    desc: '经典浪花涟漪结构，适合围巾、披肩下摆',
    rows: [
      ['K', 'K', 'K', 'K', 'K', 'K', 'K', 'K', 'K', 'K', 'K'],
      ['K', 'K', 'K', 'K', 'K', 'K', 'K', 'K', 'K', 'K', 'K'],
      ['K2TOG', 'K2TOG', 'YO', 'K', 'YO', 'K', 'YO', 'K', 'YO', 'SSK', 'SSK'],
      ['P', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'P']
    ]
  }
];

const MOTIF_MAP = Object.fromEntries(MOTIFS.map((m) => [m.id, m]));

const PRESET_COMBOS = [
  {
    id: 'aran_classic',
    name: '对称麻花 + 树叶镂空',
    desc: '毛衣前片黄金组合：双桂花打底，左右麻花护航中央树叶',
    layoutMode: 'center',
    totalStitches: 37,
    totalRows: 24,
    selvedgeStitches: 1,
    gapStitches: 2,
    gapStitch: 'P',
    paddingStitch: 'moss',
    bottomBorderRows: 4,
    bottomBorderMotifId: 'rib_1x1',
    items: [
      { motifId: 'cable_4_left', repeat: 1 },
      { motifId: 'lace_leaf', repeat: 1 },
      { motifId: 'cable_4_right', repeat: 1 }
    ]
  },
  {
    id: 'scarf_cable',
    name: '双麻花蝴蝶结围巾',
    desc: '中间蝴蝶结大麻花，两侧对称小麻花与桂花防卷边',
    layoutMode: 'center',
    totalStitches: 34,
    totalRows: 24,
    selvedgeStitches: 1,
    gapStitches: 2,
    gapStitch: 'P',
    paddingStitch: 'seed',
    bottomBorderRows: 4,
    bottomBorderMotifId: 'garter',
    items: [
      { motifId: 'cable_4_left', repeat: 1 },
      { motifId: 'cable_double_8', repeat: 1 },
      { motifId: 'cable_4_right', repeat: 1 }
    ]
  },
  {
    id: 'lace_tile',
    name: '菱形镂空满幅平铺',
    desc: '按总针数自动循环排满菱形网眼花样',
    layoutMode: 'repeat',
    totalStitches: 32,
    totalRows: 24,
    selvedgeStitches: 1,
    gapStitches: 1,
    gapStitch: 'P',
    paddingStitch: 'P',
    bottomBorderRows: 4,
    bottomBorderMotifId: 'rib_2x2',
    items: [{ motifId: 'lace_diamond', repeat: 1 }]
  }
];

module.exports = {
  STITCH_DEFS,
  MOTIF_CATEGORIES,
  MOTIFS,
  MOTIF_MAP,
  PRESET_COMBOS,
  parseStitchToken,
  getStitchDef
};
