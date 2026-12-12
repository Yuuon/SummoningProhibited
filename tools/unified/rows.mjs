export const inputPins = {
  ledger: '499ecb6f052621d314c815f33862d41a131226449f92e90fd39bf05ad1ff9469',
  outline: 'fa10308fb074c27c0a7c84513ab0bdf367568821dfe79c66ac8392753bfa44e8',
  pilot: '46cb4d753816e240dc0e5fdec6acbd1e646cfa9fc70df4a7cdf1075d94aa0b49',
};
export const origins = {
  system:'6ff64d4838c5b2954a65d71eef71e1dbb2810fb4',
  four:'71cd95211f10e05d7725660d3e37dc71246f0e75',
  two:'2c8f19f93c604f56bf0d7e86a1ba54ac1ef319e3',
  passage:'3fad497d7a6445faa4d835661a6e734b5835e9d3',
};
const familyRows={
  'royal-mandate':[4,5,7,8,9,10,11,12],war:[4,5,7,9,10],outsider:[4,5,6,8,9,10,11,12],triumph:[4,5,6,7,8,9,10,11,12],
  despair:[4,5,6,7,8,9,10,11,12],reform:[6,8,9,10,11,12],uprising:[4,5,6,7,8,9,10,11,12],lost:[4,5,6,7,8,9,10,11,12],desire:[4,5,6,7,8,9,10,11,12],
  cult:[4,5,6,7,8,9,10,11,12],fall:[4,5,6,7,8,9,10,11,12],trend:[4,5,6,7,8,9,10,11,12],pursuit:[4,5,6,7,8,9,10,11,12],
};
const aliases={
  'royal-mandate.r04':'royal-mandate-justice-comparison',
  'royal-mandate.r05':'royal-mandate-r05-exploration',
  'war.r05':'expedition-r05-comparison',
  'war.r04':'war-r04-field-passage-comparison',
  'war.r07':'war-r07-granary-choice',
  'reform.r08':'reform-r08-offline-comparison',
  'trend.r11':'trend-r11-publication-comparison',
  'triumph.r10':'triumph-r10-field-passage-comparison',
  'uprising.r10':'uprising-r10-field-passage-comparison',
  'pursuit.r10':'pursuit-r10-field-passage-comparison',
};
export const rowToCase = new Map(Object.entries(familyRows).flatMap(([family,numbers])=>numbers.map(n=>{
  const row=family+'.r'+String(n).padStart(2,'0');
  return [row,aliases[row]??row.replace('.','-')+'-comparison'];
})));
