const fail = code => ({ok:false,code});

// All numeric fields of the supported snapshots are safe integers. A fractional
// source such as 19.0000000000000001 can otherwise round to a canonical wallet.
function exactInteger(token) {
  if (!Number.isSafeInteger(Number(token))) return false;
  const [mantissa,exponent = '0'] = token.toLowerCase().split('e');
  const [whole,fraction = ''] = mantissa.split('.');
  const digits = whole.replace('-','') + fraction;
  return /^0+$/.test(digits) || fraction.length - Number(exponent) <= digits.match(/0*$/)[0].length;
}

// JSON.parse validates syntax but accepts repeated member names. Inspect tokens
// in the validated input so escaped names and nested objects are checked too.
export function parseSnapshot(raw,{allowFractions=false}={}) {
  if (typeof raw !== 'string') return fail('invalidJSON');
  let value;
  try { value = JSON.parse(raw); } catch { return fail('invalidJSON'); }
  const objects = [];
  for (const [token,colon] of raw.matchAll(/"(?:\\.|[^"\\])*"(\s*:)?|[{}]|-?\d[\d.eE+\-]*/g)) {
    if (token === '{') objects.push(new Set());
    else if (token === '}') objects.pop();
    else if (colon) {
      const key = JSON.parse(token.slice(0,-colon.length));
      const keys = objects.at(-1);
      if (keys.has(key)) return fail('duplicateMember');
      keys.add(key);
    } else if (token[0] !== '"' && !exactInteger(token)) {
      // Command ledgers may also contain canonical serialized fractional values.
      const number = Number(token);
      if (!allowFractions || !Number.isFinite(number) || Number.isInteger(number) ||
          JSON.stringify(number) !== token) return fail('inexactNumber');
    }
  }
  return {ok:true,value};
}
