// Basic Express server setup for Splitwise clone
const express = require('express');
const cors = require('cors');
const { Pool } = require('pg');
const path = require('path');

const app = express();
const PORT = 3001;

app.use(cors());
app.use(express.json());

// PostgreSQL DB setup
const PG_CONN = process.env.PG_CONN || 'postgres://splitwiseuser:splitwisepass@localhost:5432/splitwise';
const pool = new Pool({ connectionString: PG_CONN });

// Create tables if not exist
(async () => {
  await pool.query(`CREATE TABLE IF NOT EXISTS expenses (
    id SERIAL PRIMARY KEY,
    description TEXT,
    amount REAL,
    paid_by TEXT,
    shared_with TEXT,
    option TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  )`);
  await pool.query(`CREATE TABLE IF NOT EXISTS settlements (
    id SERIAL PRIMARY KEY,
    from_user TEXT,
    to_user TEXT,
    amount REAL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  )`);
})();

// API endpoints
app.get('/', (req, res) => {
  res.send('Splitwise backend running');
});

// Add a new expense (with strict Splitwise logic)
app.post('/expenses', async (req, res) => {
  const { description, amount, paid_by, shared_with, option } = req.body;
  // Only allow the four valid options
  const allowed = [
    { paid_by: 'You', shared_with: 'You,Wife', option: 'you_paid_split' },
    { paid_by: 'You', shared_with: 'Wife', option: 'you_owed_full' },
    { paid_by: 'Wife', shared_with: 'You,Wife', option: 'wife_paid_split' },
    { paid_by: 'Wife', shared_with: 'You', option: 'wife_owed_full' }
  ];
  const isValid = allowed.some(
    o => o.paid_by === paid_by && o.shared_with === shared_with && o.option === option
  );
  if (!isValid) {
    return res.status(400).json({ error: 'Invalid expense option.' });
  }
  try {
    const result = await pool.query(
      `INSERT INTO expenses (description, amount, paid_by, shared_with, option) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [description, amount, paid_by, shared_with, option]
    );
    res.json({ id: result.rows[0].id });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// List all expenses
app.get('/expenses', async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM expenses ORDER BY created_at DESC');
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Get balances for both users
app.get('/balances', async (req, res) => {
  try {
    const expensesResult = await pool.query('SELECT paid_by, amount, shared_with, option FROM expenses');
    const settlementsResult = await pool.query('SELECT from_user, to_user, amount FROM settlements');
    const expenses = expensesResult.rows;
    const settlements = settlementsResult.rows;
    let users = {};
    expenses.forEach(e => {
      if (e.option === 'you_paid_split') {
        if (!users['You']) users['You'] = 0;
        if (!users['Wife']) users['Wife'] = 0;
        users['You'] += Number(e.amount) / 2;
        users['Wife'] -= Number(e.amount) / 2;
      } else if (e.option === 'you_owed_full') {
        if (!users['You']) users['You'] = 0;
        if (!users['Wife']) users['Wife'] = 0;
        users['You'] += Number(e.amount);
        users['Wife'] -= Number(e.amount);
      } else if (e.option === 'wife_paid_split') {
        if (!users['You']) users['You'] = 0;
        if (!users['Wife']) users['Wife'] = 0;
        users['You'] -= Number(e.amount) / 2;
        users['Wife'] += Number(e.amount) / 2;
      } else if (e.option === 'wife_owed_full') {
        if (!users['You']) users['You'] = 0;
        if (!users['Wife']) users['Wife'] = 0;
        users['You'] -= Number(e.amount);
        users['Wife'] += Number(e.amount);
      }
    });
    settlements.forEach(s => {
      if (!users[s.from_user]) users[s.from_user] = 0;
      if (!users[s.to_user]) users[s.to_user] = 0;
      users[s.from_user] += Number(s.amount);
      users[s.to_user] -= Number(s.amount);
    });
    res.json(users);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Add a settlement
app.post('/settlements', async (req, res) => {
  const { from_user, to_user, amount } = req.body;
  try {
    const result = await pool.query(
      'INSERT INTO settlements (from_user, to_user, amount) VALUES ($1, $2, $3) RETURNING id',
      [from_user, to_user, amount]
    );
    res.json({ id: result.rows[0].id });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// List all settlements
app.get('/settlements', async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM settlements ORDER BY created_at DESC');
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Add summary endpoint
app.get('/summary', async (req, res) => {
  try {
    const expensesResult = await pool.query('SELECT paid_by, amount, shared_with, option FROM expenses');
    const settlementsResult = await pool.query('SELECT from_user, to_user, amount FROM settlements');
    const expenses = expensesResult.rows;
    const settlements = settlementsResult.rows;
    let users = {};
    expenses.forEach(e => {
      if (e.option === 'you_owed_full') {
        if (!users['Wife']) users['Wife'] = 0;
        if (!users['You']) users['You'] = 0;
        users['Wife'] -= Number(e.amount);
        users['You'] += Number(e.amount);
      } else if (e.option === 'wife_owed_full') {
        if (!users['You']) users['You'] = 0;
        if (!users['Wife']) users['Wife'] = 0;
        users['You'] -= Number(e.amount);
        users['Wife'] += Number(e.amount);
      } else {
        const split = e.shared_with.split(',');
        const share = e.amount / split.length;
        split.forEach(user => {
          user = user.trim();
          if (!users[user]) users[user] = 0;
          users[user] -= share;
        });
        if (!users[e.paid_by]) users[e.paid_by] = 0;
        users[e.paid_by] += e.amount;
      }
    });
    settlements.forEach(s => {
      if (!users[s.from_user]) users[s.from_user] = 0;
      if (!users[s.to_user]) users[s.to_user] = 0;
      users[s.from_user] += Number(s.amount);
      users[s.to_user] -= Number(s.amount);
    });
    const entries = Object.entries(users);
    if (entries.length < 2) return res.json({ summary: 'No data yet.' });
    const [user1, bal1] = entries[0];
    const [user2, bal2] = entries[1];
    let summary;
    if (Math.abs(bal1) < 0.01 && Math.abs(bal2) < 0.01) {
      summary = 'All settled!';
    } else if (bal1 > 0) {
      summary = `${user2} owes ${user1} ${Math.abs(bal1).toFixed(2)}`;
    } else if (bal2 > 0) {
      summary = `${user1} owes ${user2} ${Math.abs(bal2).toFixed(2)}`;
    } else {
      summary = 'No data yet.';
    }
    res.json({ summary, balances: users });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// For automated tests: allow deleting all expenses and settlements
app.delete('/expenses', async (req, res) => {
  try {
    await pool.query('DELETE FROM expenses');
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});
app.delete('/settlements', async (req, res) => {
  try {
    await pool.query('DELETE FROM settlements');
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`Backend server running on http://localhost:${PORT}`);
});
