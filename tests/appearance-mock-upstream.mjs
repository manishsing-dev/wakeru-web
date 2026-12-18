import { createServer } from 'node:http';
const expenseCalls = new Map();
const server = createServer((req, res) => {
  res.setHeader('content-type', 'application/json');
  if (req.url === '/api/v1/expenses' && req.method === 'POST') {
    const key = req.headers['idempotency-key'];
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      const calls = (expenseCalls.get(key) || 0) + 1;
      expenseCalls.set(key, calls);
      res.end(JSON.stringify({success:true, data:{calls, key, tripId:JSON.parse(body).tripId}}));
    });
    return;
  }
  if (req.url?.includes('/auth/me')) {
    const token = req.headers.authorization || '';
    if (!token.includes('qa_')) { res.statusCode = 401; res.end(JSON.stringify({ success: false })); return; }
    const role = token.includes('qa_admin') ? 'admin' : 'user';
    res.end(JSON.stringify({ success: true, data: { user: { id: 'usr_qa', _id: 'usr_qa', role, roles: [role], name: 'QA Traveler', email: 'qa@example.test' } } }));
  } else res.end(JSON.stringify({ success: true, data: {} }));
});
server.listen(Number(process.env.WAKERU_MOCK_PORT || 3117), '127.0.0.1');
