import assert from 'node:assert/strict';
import test from 'node:test';
import { parseVoiceReview } from './voice-review';

test('从口述点评中提取评分和人均，保留评价原话', () => {
  assert.deepEqual(parseVoiceReview('我给这家店打四点五分，人均八十，牛肉面很香。'), {
    rating: 4.5,
    avgPrice: 80,
    content: '牛肉面很香。',
  });
  assert.deepEqual(parseVoiceReview('人均消费 89.5 元，我给 4 颗星，评价是：咖啡不错！下次再来。'), {
    rating: 4,
    avgPrice: 89.5,
    content: '咖啡不错！下次再来。',
  });
  assert.deepEqual(parseVoiceReview('打4.2分，评价是很不错'), { rating: 4.2, content: '很不错' });
  assert.deepEqual(parseVoiceReview('四星半，服务很周到'), { rating: 4.5, content: '服务很周到' });
  assert.deepEqual(parseVoiceReview('这家给 0 分'), { rating: 0, content: '' });
  assert.deepEqual(parseVoiceReview('这次我给四点五分吧，评价是牛肉面很好吃'), {
    rating: 4.5,
    content: '牛肉面很好吃',
  });
  assert.deepEqual(parseVoiceReview('我想打四星，评语是服务不错'), { rating: 4, content: '服务不错' });
});

test('识别没有停顿或标点的连续口述', () => {
  assert.deepEqual(parseVoiceReview('我给这家店打四点五分人均八十牛肉面很香'), {
    rating: 4.5,
    avgPrice: 80,
    content: '牛肉面很香',
  });
  assert.deepEqual(parseVoiceReview('我打四分甜品不错人均三十九点九'), {
    rating: 4,
    avgPrice: 39.9,
    content: '甜品不错',
  });
  assert.deepEqual(parseVoiceReview('打4.5分人均80汤很鲜'), {
    rating: 4.5,
    avgPrice: 80,
    content: '汤很鲜',
  });
});

test('评分可以在句中或句末，没听到的字段不补默认值', () => {
  assert.deepEqual(parseVoiceReview('面很筋道，人均一百零二块，汤也鲜，我打四分半。'), {
    rating: 4.5,
    avgPrice: 102,
    content: '面很筋道，汤也鲜。',
  });
  assert.deepEqual(parseVoiceReview('地方很小，评分 3.8'), { rating: 3.8, content: '地方很小' });
  assert.deepEqual(parseVoiceReview('人均一百二，烤鸭不错'), { avgPrice: 120, content: '烤鸭不错' });
  assert.deepEqual(parseVoiceReview('五分人均两百五十元味道很好'), {
    rating: 5,
    avgPrice: 250,
    content: '味道很好',
  });
});

test('保留普通数字、时间、程度、人均份数和模糊价格', () => {
  assert.deepEqual(parseVoiceReview('我打四分，三分肥七分瘦的叉烧很香'), {
    content: '三分肥七分瘦的叉烧很香',
    rating: 4,
  });
  for (const content of [
    '等了四分钟，牛排五分熟，十分好吃。',
    '四分钟上菜，五星级酒店的服务！',
    '一分价钱一分货，人均一杯。',
    '人均两道菜也没吃饱',
    '三分糖就够甜了，人均 80 元到 100 元。',
    '服务员打了 4 分钟电话。',
    '下午四点五十到店，人均100多元。',
    '人均八十到一百，2个菜就够了。',
  ]) {
    assert.deepEqual(parseVoiceReview(content), { content });
  }
});

test('超出表单范围或精度的数字留在原文中，不从中截取有效数字', () => {
  for (const content of [
    '我打 10 分，人均1000001元。',
    '打五点五分，人均负五十。',
    '打4.55分，不够好。',
    '我给-1分。',
  ]) {
    assert.deepEqual(parseVoiceReview(content), { content });
  }
});
