interface VoiceReview {
  rating?: number;
  avgPrice?: number;
  content: string;
}

function readNumber(spoken: string): number {
  const digits = spoken
    .replace(/\s/g, '')
    .replace(/〇/g, '零')
    .replace(/两/g, '二')
    .replace(/[零一二三四五六七八九]/g, (char) => String('零一二三四五六七八九'.indexOf(char)))
    .replace('点', '.');

  if (/^\d+(?:\.\d+)?$/.test(digits)) return Number(digits);
  const [whole, fraction] = digits.split('.');
  if (fraction) return Number(readNumber(whole) + '.' + fraction);

  // 「一百二」是 120，「一百零二」是 102。
  const hundreds = /^([1-9])百(0?)([1-9]?)$/.exec(digits);
  if (hundreds) return Number(hundreds[1]) * 100 + Number(hundreds[3]) * (hundreds[2] ? 1 : 10);

  const tens = /^(?:([1-9])百)?([1-9]?)十([1-9]?)$/.exec(digits);
  if (tens) return Number(tens[1] ?? 0) * 100 + Number(tens[2] || 1) * 10 + Number(tens[3]);
  return NaN;
}

// 没有「我给」「打」等提示词时，只在句首或停顿后识别带单位的评分。
const scoreStart =
  /(?:((?:这次|这家店?|整体|总体)?(?:我想?)?(?:给(?:这家店?|这个店|它)?打?|打分?|评分[是为]?|评)(?:了个?|个)?[：:]?)|(^|[，,。！？!?；;、\s]))/;
const scoreValue =
  /\s*([零〇一二两三四五0-5](?:\s*[点.]\s*[零〇一二两三四五六七八九0-9])?)(?:\s*(分|[颗个]?星)(\s*半)?)?吧?/;
const score = new RegExp(scoreStart.source + scoreValue.source, 'g');

const priceStart = /人均(?:消费|花费|价格)?(?:大概|大约|是|为|约|在)?[：:]?/;
const priceValue =
  /\s*([零〇一二两三四五六七八九十百\d]+(?:[点.][零〇一二两三四五六七八九\d]+)?)(?:\s*(元|块钱?))?(?:左右)?/;
const price = new RegExp(priceStart.source + priceValue.source, 'g');

export function parseVoiceReview(transcript: string): VoiceReview {
  const text = transcript.trim();
  const review: VoiceReview = { content: text };
  review.content = text
    .replace(score, (match, prefix, pause, number, unit, half, offset) => {
      const after = text.slice(offset + match.length);
      if (!unit && (!/打|评分|我给/.test(prefix) || !/^\s*($|[，,。！？!?；;、])/.test(after))) return match;
      if (unit === '分' && /^\s*(?:多?钟|价钱|[熟之钱])/.test(after)) return match;
      if (unit === '分' && !prefix && /^\s*[甜糖辣饱肥瘦冰]/.test(after)) return match;
      if (unit?.endsWith('星') && /^\s*级/.test(after)) return match;
      const rating = readNumber(number) + (half ? 0.5 : 0);
      if (rating > 5 || (half && /[点.]/.test(number))) return match;
      review.rating = rating;
      return pause ?? '';
    })
    .replace(price, (match, number, currency, offset, input) => {
      const after = input.slice(offset + match.length);
      if (/^\s*[-千万元块多到至~～]/.test(after)) return match;
      if (!currency && /^\s*[个份碗杯瓶盘道]/.test(after)) return match;
      const amount = readNumber(number);
      if (!Number.isFinite(amount) || amount > 1_000_000) return match;
      review.avgPrice = amount;
      return '';
    });

  if (review.rating !== undefined || review.avgPrice !== undefined) {
    review.content = review.content
      .replace(/^[，,。！？!?；;、\s]+/, '')
      .replace(/[，,；;、\s]+(?=$|[，,。！？!?；;、])/g, '')
      .replace(/。{2,}/g, '。')
      .trim();
  }
  review.content = review.content.replace(
    /^(?:我的)?(?:评价|点评|评语)(?:内容)?(?:[是为][：:]?|[：:，,])\s*/,
    '',
  );
  return review;
}
