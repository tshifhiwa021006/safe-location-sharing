const express = require('express');
const fs = require('fs');
const path = require('path');
const helmet = require('helmet');
const cors = require('cors');
const crypto = require('crypto');

const DATA_DIR = path.join(__dirname, 'data');
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR);
const LOCATIONS_FILE = path.join(DATA_DIR, 'locations.ndjson');
const DEVICES_FILE = path.join(DATA_DIR, 'devices.ndjson');
const LOGIN_LOG_FILE = path.join(DATA_DIR, 'login_logout.ndjson');

const app = express();
app.use(helmet());
app.use(cors());
app.use(express.json({ limit: '100kb' }));

// Helper: Generate device fingerprint from user agent and platform
function generateDeviceFingerprint(userAgent, platform) {
  const combined = `${userAgent}|${platform}`;
  return crypto.createHash('sha256').update(combined).digest('hex').substring(0, 16);
}

// Helper: Extract device info from request
function extractDeviceInfo(req) {
  const userAgent = req.get('user-agent') || '';
  const platform = req.get('x-platform') || 'unknown';
  
  return {
    userAgent,
    platform,
    ip: req.ip || req.connection.remoteAddress,
    timestamp: new Date().toISOString()
  };
}

// POST /locations - Main endpoint for location sharing WITH device tracking
app.post('/locations', (req, res) => {
  const b = req.body || {};
  
  // Validate location data
  if (typeof b.latitude !== 'number' || typeof b.longitude !== 'number') {
    return res.status(400).json({ error: 'latitude and longitude required (numbers).' });
  }

  // Extract device info from request
  const deviceInfo = extractDeviceInfo(req);
  const deviceFingerprint = generateDeviceFingerprint(deviceInfo.userAgent, deviceInfo.platform);
  
  // Merge location data with device tracking
  const record = Object.assign(
    {
      receivedAt: new Date().toISOString(),
      deviceId: deviceFingerprint,
      device: deviceInfo
    },
    b
  );

  // Append location record
  fs.appendFile(LOCATIONS_FILE, JSON.stringify(record) + '\n', (err) => {
    if (err) {
      console.error('Failed to write location', err);
      return res.status(500).json({ error: 'failed to persist location' });
    }

    // Log device access
    const deviceAccessLog = {
      deviceId: deviceFingerprint,
      deviceInfo: deviceInfo,
      action: 'location_shared',
      timestamp: new Date().toISOString()
    };
    
    fs.appendFile(DEVICES_FILE, JSON.stringify(deviceAccessLog) + '\n', (err) => {
      if (err) {
        console.error('Failed to log device access', err);
      }
      res.json({ ok: true, deviceId: deviceFingerprint });
    });
  });
});

// POST /login - Track employee login with device identification
app.post('/login', (req, res) => {
  const { employeeId, username, department } = req.body || {};
  
  if (!employeeId || !username) {
    return res.status(400).json({ error: 'employeeId and username required' });
  }

  // Extract device info
  const deviceInfo = extractDeviceInfo(req);
  const deviceFingerprint = generateDeviceFingerprint(deviceInfo.userAgent, deviceInfo.platform);
  
  // Create login record
  const loginRecord = {
    event: 'LOGIN',
    employeeId,
    username,
    department: department || 'unknown',
    deviceId: deviceFingerprint,
    device: {
      userAgent: deviceInfo.userAgent,
      platform: deviceInfo.platform,
      ip: deviceInfo.ip
    },
    timestamp: new Date().toISOString(),
    sessionStart: new Date().toISOString()
  };

  // Log to login/logout file
  fs.appendFile(LOGIN_LOG_FILE, JSON.stringify(loginRecord) + '\n', (err) => {
    if (err) {
      console.error('Failed to log login', err);
      return res.status(500).json({ error: 'failed to record login' });
    }

    // Also log to devices file
    const deviceAccessLog = {
      deviceId: deviceFingerprint,
      deviceInfo: deviceInfo,
      action: 'employee_login',
      employeeId,
      username,
      timestamp: loginRecord.timestamp
    };
    
    fs.appendFile(DEVICES_FILE, JSON.stringify(deviceAccessLog) + '\n', (err) => {
      if (err) console.error('Failed to log device access', err);
    });

    res.json({ 
      ok: true, 
      deviceId: deviceFingerprint,
      message: `Employee ${username} logged in from device ${deviceFingerprint}`
    });
  });
});

// POST /logout - Track employee logout with device identification
app.post('/logout', (req, res) => {
  const { employeeId, username, sessionStart } = req.body || {};
  
  if (!employeeId || !username) {
    return res.status(400).json({ error: 'employeeId and username required' });
  }

  // Extract device info
  const deviceInfo = extractDeviceInfo(req);
  const deviceFingerprint = generateDeviceFingerprint(deviceInfo.userAgent, deviceInfo.platform);
  
  // Create logout record
  const logoutRecord = {
    event: 'LOGOUT',
    employeeId,
    username,
    deviceId: deviceFingerprint,
    device: {
      userAgent: deviceInfo.userAgent,
      platform: deviceInfo.platform,
      ip: deviceInfo.ip
    },
    timestamp: new Date().toISOString(),
    sessionEnd: new Date().toISOString(),
    sessionDuration: sessionStart ? new Date(new Date().toISOString() - new Date(sessionStart)).getTime() / 1000 : null
  };

  // Log to login/logout file
  fs.appendFile(LOGIN_LOG_FILE, JSON.stringify(logoutRecord) + '\n', (err) => {
    if (err) {
      console.error('Failed to log logout', err);
      return res.status(500).json({ error: 'failed to record logout' });
    }

    // Also log to devices file
    const deviceAccessLog = {
      deviceId: deviceFingerprint,
      deviceInfo: deviceInfo,
      action: 'employee_logout',
      employeeId,
      username,
      timestamp: logoutRecord.timestamp
    };
    
    fs.appendFile(DEVICES_FILE, JSON.stringify(deviceAccessLog) + '\n', (err) => {
      if (err) console.error('Failed to log device access', err);
    });

    res.json({ 
      ok: true, 
      deviceId: deviceFingerprint,
      message: `Employee ${username} logged out from device ${deviceFingerprint}`
    });
  });
});

// GET /devices - View all tracked devices
app.get('/devices', (req, res) => {
  if (!fs.existsSync(DEVICES_FILE)) {
    return res.json({ devices: [] });
  }

  fs.readFile(DEVICES_FILE, 'utf8', (err, data) => {
    if (err) {
      return res.status(500).json({ error: 'Failed to read device log' });
    }

    const lines = data.trim().split('\n').filter(line => line.length > 0);
    const devices = {};
    
    // Aggregate device data
    lines.forEach(line => {
      try {
        const entry = JSON.parse(line);
        const id = entry.deviceId;
        if (!devices[id]) {
          devices[id] = {
            deviceId: id,
            userAgent: entry.deviceInfo.userAgent,
            platform: entry.deviceInfo.platform,
            ip: entry.deviceInfo.ip,
            firstSeen: entry.timestamp,
            lastSeen: entry.timestamp,
            accessCount: 0,
            loginCount: 0,
            logoutCount: 0,
            employees: new Set(),
            recentActivity: []
          };
        }
        devices[id].lastSeen = entry.timestamp;
        devices[id].accessCount += 1;
        
        if (entry.action === 'employee_login') {
          devices[id].loginCount += 1;
          devices[id].employees.add(entry.employeeId);
        }
        if (entry.action === 'employee_logout') {
          devices[id].logoutCount += 1;
        }
        
        devices[id].recentActivity.push({
          action: entry.action,
          employeeId: entry.employeeId || 'N/A',
          timestamp: entry.timestamp
        });
      } catch (e) {
        console.error('Failed to parse device log entry', e);
      }
    });

    const result = Object.values(devices)
      .map(d => ({
        ...d,
        employees: Array.from(d.employees),
        recentActivity: d.recentActivity.slice(-20)
      }))
      .sort((a, b) => new Date(b.lastSeen) - new Date(a.lastSeen));

    res.json({ devices: result });
  });
});

// GET /devices/:deviceId - View details for a specific device
app.get('/devices/:deviceId', (req, res) => {
  const targetId = req.params.deviceId;
  
  if (!fs.existsSync(DEVICES_FILE)) {
    return res.status(404).json({ error: 'Device not found' });
  }

  fs.readFile(DEVICES_FILE, 'utf8', (err, data) => {
    if (err) {
      return res.status(500).json({ error: 'Failed to read device log' });
    }

    const lines = data.trim().split('\n').filter(line => line.length > 0);
    const deviceLogs = [];
    
    lines.forEach(line => {
      try {
        const entry = JSON.parse(line);
        if (entry.deviceId === targetId) {
          deviceLogs.push(entry);
        }
      } catch (e) {
        console.error('Failed to parse device log entry', e);
      }
    });

    if (deviceLogs.length === 0) {
      return res.status(404).json({ error: 'Device not found' });
    }

    res.json({
      deviceId: targetId,
      userAgent: deviceLogs[0].deviceInfo.userAgent,
      platform: deviceLogs[0].deviceInfo.platform,
      ip: deviceLogs[0].deviceInfo.ip,
      accessLog: deviceLogs.map(entry => ({
        action: entry.action,
        employeeId: entry.employeeId || 'N/A',
        username: entry.username || 'N/A',
        timestamp: entry.timestamp
      }))
    });
  });
});

// GET /employees/:employeeId - View all login/logout activity for an employee
app.get('/employees/:employeeId', (req, res) => {
  const targetEmployee = req.params.employeeId;
  
  if (!fs.existsSync(LOGIN_LOG_FILE)) {
    return res.status(404).json({ error: 'Employee not found' });
  }

  fs.readFile(LOGIN_LOG_FILE, 'utf8', (err, data) => {
    if (err) {
      return res.status(500).json({ error: 'Failed to read login log' });
    }

    const lines = data.trim().split('\n').filter(line => line.length > 0);
    const employeeLogs = [];
    
    lines.forEach(line => {
      try {
        const entry = JSON.parse(line);
        if (entry.employeeId === targetEmployee) {
          employeeLogs.push(entry);
        }
      } catch (e) {
        console.error('Failed to parse log entry', e);
      }
    });

    if (employeeLogs.length === 0) {
      return res.status(404).json({ error: 'Employee not found' });
    }

    res.json({
      employeeId: targetEmployee,
      username: employeeLogs[0].username,
      department: employeeLogs[0].department,
      activity: employeeLogs.map(entry => ({
        event: entry.event,
        deviceId: entry.deviceId,
        deviceInfo: entry.device,
        timestamp: entry.timestamp,
        sessionDuration: entry.sessionDuration || null
      }))
    });
  });
});

// GET /login-logout-report - View all login/logout events
app.get('/login-logout-report', (req, res) => {
  if (!fs.existsSync(LOGIN_LOG_FILE)) {
    return res.json({ events: [] });
  }

  fs.readFile(LOGIN_LOG_FILE, 'utf8', (err, data) => {
    if (err) {
      return res.status(500).json({ error: 'Failed to read login log' });
    }

    const lines = data.trim().split('\n').filter(line => line.length > 0);
    const events = [];
    
    lines.forEach(line => {
      try {
        const entry = JSON.parse(line);
        events.push({
          event: entry.event,
          employeeId: entry.employeeId,
          username: entry.username,
          department: entry.department,
          deviceId: entry.deviceId,
          ip: entry.device.ip,
          timestamp: entry.timestamp,
          sessionDuration: entry.sessionDuration || null
        });
      } catch (e) {
        console.error('Failed to parse log entry', e);
      }
    });

    res.json({ 
      events: events.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp)),
      totalEvents: events.length
    });
  });
});

// Simple health check
app.get('/health', (req, res) => res.json({ ok: true }));

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log('server listening on', PORT));
