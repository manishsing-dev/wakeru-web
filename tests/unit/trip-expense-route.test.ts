import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

const source = readFileSync('src/app/api/v1/trips/[id]/expenses/route.ts', 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
});

function submit(body: string, forwarded: Request[]): Promise<Response> {
  const route = {} as {
    POST(req: Request, context: { params: Promise<{ id: string }> }): Promise<Response>;
  };
  runInNewContext(outputText, {
    exports: route, Request, Response, Headers,
    require: (name: string) => {
      assert.equal(name, '@/server/wakeruApiClient');
      return {
        proxyToWakeru(req: Request, path: string) {
          assert.equal(path, '/expenses');
          forwarded.push(req);
          return new Response(null, { status: 201 });
        },
      };
    },
  });
  return route.POST(new Request('https://example.test/api/v1/trips/a/expenses', {
    method: 'POST', body,
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'expense-1' },
  }), { params: Promise.resolve({ id: 'a' }) });
}

test('trip expense route rejects conflicting or invalid bodies before forwarding', async () => {
  const forwarded: Request[] = [];
  for (const body of ['{"tripId":"b"}', '{"tripId":null}', '[]', 'null', '{', '']) {
    const response = await submit(body, forwarded);
    assert.equal(response.status, 400);
    assert.equal((await response.json()).success, false);
  }
  assert.equal(forwarded.length, 0);
});

test('trip expense route binds omitted or matching IDs and preserves the retry key', async () => {
  for (const body of ['{"amount":12}', '{"amount":12,"tripId":"a"}']) {
    const forwarded: Request[] = [];
    assert.equal((await submit(body, forwarded)).status, 201);
    assert.equal(forwarded.length, 1);
    assert.deepEqual(await forwarded[0].json(), { tripId: 'a', amount: 12 });
    assert.equal(forwarded[0].headers.get('Idempotency-Key'), 'expense-1');
  }
});
