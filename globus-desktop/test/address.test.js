const test = require('node:test');
const assert = require('node:assert');
const { resolve } = require('../src/address');

test('manzil satri', () => {
  assert.equal(resolve('kun.uz'), 'https://kun.uz');
  assert.equal(resolve('https://x.uz/a'), 'https://x.uz/a');
  assert.equal(resolve('ingliz tili testlari'), 'https://www.google.com/search?q=ingliz%20tili%20testlari');
  assert.match(resolve('javascript:alert(1)'), /^https:\/\/www\.google\.com\/search/);
  assert.match(resolve('file:///etc/hosts'), /^https:\/\/www\.google\.com\/search/);
  assert.equal(resolve('   '), null);
});
