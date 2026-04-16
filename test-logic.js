const fetch = require('node-fetch');

const BASE = 'http://localhost:3001';

async function resetDB() {
  await fetch(BASE + '/expenses', { method: 'DELETE' });
  await fetch(BASE + '/settlements', { method: 'DELETE' });
}

async function postExpense(body) {
  const res = await fetch(BASE + '/expenses', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  return res.json();
}

async function postSettlement(body) {
  const res = await fetch(BASE + '/settlements', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  return res.json();
}

async function getSummary() {
  const res = await fetch(BASE + '/summary');
  return res.json();
}

async function runTests() {
  // 1. You paid, split equally
  await resetDB();
  await postExpense({ description: 'Test1', amount: 100, paid_by: 'You', shared_with: 'You,Wife', option: 'you_paid_split' });
  let summary = await getSummary();
  console.log('Test 1:', summary.summary === 'Wife owes You 50.00' ? 'PASS' : 'FAIL', summary.summary, summary.balances);

  // 2. You are owed full
  await resetDB();
  await postExpense({ description: 'Test2', amount: 100, paid_by: 'You', shared_with: 'Wife', option: 'you_owed_full' });
  summary = await getSummary();
  console.log('Test 2:', summary.summary === 'Wife owes You 100.00' ? 'PASS' : 'FAIL', summary.summary, summary.balances);

  // 3. Wife paid, split equally
  await resetDB();
  await postExpense({ description: 'Test3', amount: 100, paid_by: 'Wife', shared_with: 'You,Wife', option: 'wife_paid_split' });
  summary = await getSummary();
  console.log('Test 3:', summary.summary === 'You owes Wife 50.00' ? 'PASS' : 'FAIL', summary.summary, summary.balances);

  // 4. Wife is owed full
  await resetDB();
  await postExpense({ description: 'Test4', amount: 100, paid_by: 'Wife', shared_with: 'You', option: 'wife_owed_full' });
  summary = await getSummary();
  console.log('Test 4:', summary.summary === 'You owes Wife 100.00' ? 'PASS' : 'FAIL', summary.summary, summary.balances);

  // 5. Split + settlement
  await resetDB();
  await postExpense({ description: 'Test5', amount: 100, paid_by: 'You', shared_with: 'You,Wife', option: 'you_paid_split' });
  await postSettlement({ from_user: 'Wife', to_user: 'You', amount: 50 });
  summary = await getSummary();
  console.log('Test 5:', summary.summary === 'All settled!' ? 'PASS' : 'FAIL', summary.summary, summary.balances);

  // 6. Owed full + settlement
  await resetDB();
  await postExpense({ description: 'Test6', amount: 100, paid_by: 'You', shared_with: 'Wife', option: 'you_owed_full' });
  await postSettlement({ from_user: 'Wife', to_user: 'You', amount: 100 });
  summary = await getSummary();
  console.log('Test 6:', summary.summary === 'All settled!' ? 'PASS' : 'FAIL', summary.summary, summary.balances);
}

runTests();
