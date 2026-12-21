import test from 'node:test';
import assert from 'node:assert/strict';
import { streamChat } from '../src/main/llm.js';

function sseResponse(lines) {
  const encoder = new TextEncoder();
  return new Response(
    new ReadableStream({
      start(controller) {
        for (const line of lines) controller.enqueue(encoder.encode(line));
        controller.close();
      }
    }),
    { status: 200, headers: { 'content-type': 'text/event-stream' } }
  );
}

test('流式调用读取 usage 并在请求里带上 include_usage', async () => {
  const original = globalThis.fetch;
  let sentBody = null;
  globalThis.fetch = async (url, init) => {
    sentBody = JSON.parse(init.body);
    return sseResponse([
      'data: {"choices":[{"delta":{"content":"你好"}}]}\n\n',
      'data: {"choices":[],"usage":{"prompt_tokens":120,"completion_tokens":8,"total_tokens":128}}\n\n',
      'data: [DONE]\n\n'
    ]);
  };
  try {
    const deltas = [];
    const result = await streamChat({
      baseURL: 'http://127.0.0.1:1/v1',
      apiKey: 'k',
      model: 'm',
      messages: [{ role: 'user', content: '在吗' }],
      onDelta: (text) => deltas.push(text)
    });
    assert.equal(result.text, '你好');
    assert.deepEqual(result.usage, { promptTokens: 120, completionTokens: 8, totalTokens: 128 });
    assert.deepEqual(sentBody.stream_options, { include_usage: true });
    assert.deepEqual(deltas, ['你好']);
  } finally {
    globalThis.fetch = original;
  }
});

test('接口不认识 stream_options 时退回普通流式', async () => {
  const original = globalThis.fetch;
  const bodies = [];
  globalThis.fetch = async (url, init) => {
    bodies.push(JSON.parse(init.body));
    if (bodies.length === 1) {
      return new Response('bad request', { status: 400 });
    }
    return sseResponse(['data: {"choices":[{"delta":{"content":"好"}}]}\n\n', 'data: [DONE]\n\n']);
  };
  try {
    const result = await streamChat({
      baseURL: 'http://127.0.0.1:1/v1',
      apiKey: 'k',
      model: 'm',
      messages: []
    });
    assert.equal(bodies.length, 2);
    assert.ok(bodies[0].stream_options);
    assert.equal(bodies[1].stream_options, undefined);
    assert.equal(result.text, '好');
    assert.equal(result.usage, null);
  } finally {
    globalThis.fetch = original;
  }
});
