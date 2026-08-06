const express = require('express');
const fs = require('fs');
const path = require('path');
const helmet = require('helmet');
const cors = require('cors');

const DATA_DIR = path.join(__dirname, 'data');
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR);
const FILE = path.join(DATA_DIR, 'locations.ndjson');

const app = express();
app.use(helmet());
app.use(cors());
app.use(express.json({ limit: '100kb' }));

app.post('/locations', (req, res) => {
  // Basic validation
  const b = req.body || {};
  if (typeof b.latitude !== 'number' || typeof b.longitude !== 'number') {
    return res.status(400).json({ error: 'latitude and longitude required (numbers).' });
  }

  const record = Object.assign({ receivedAt: new Date().toISOString() }, b);
  // Append as ndjson (one JSON object per line)
  fs.appendFile(FILE, JSON.stringify(record) + '\n', (err) => {
    if (err) {
      console.error('Failed to write', err);
      return res.status(500).json({ error: 'failed to persist' });
    }
    res.json({ ok: true });
  });
});

// Simple health
app.get('/health', (req, res)=>res.json({ ok: true }));

const PORT = process.env.PORT || 3000;
app.listen(PORT, ()=>console.log('server listening on', PORT));
