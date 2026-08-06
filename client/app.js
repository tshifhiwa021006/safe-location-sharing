const out = (s)=>{document.getElementById('out').textContent = typeof s === 'string' ? s : JSON.stringify(s, null, 2)};

async function getBatteryLevel(){
  if (!navigator.getBattery) return null;
  try{ const b = await navigator.getBattery(); return Math.round(b.level*100); }catch(e){return null}
}

async function buildPayload(options){
  return new Promise((resolve, reject)=>{
    if (!navigator.geolocation) return reject(new Error('Geolocation API not available'));

    navigator.geolocation.getCurrentPosition(async (position)=>{
      const coords = position.coords;
      const payload = {
        timestamp: new Date(position.timestamp).toISOString(),
        latitude: coords.latitude,
        longitude: coords.longitude,
        accuracy: coords.accuracy
      };

      if (options.shareDevice){
        payload.device = {
          userAgent: navigator.userAgent || null,
          platform: navigator.platform || null,
          language: navigator.language || null,
          hardwareConcurrency: navigator.hardwareConcurrency || null,
          deviceMemory: navigator.deviceMemory || null
        };
      }

      if (options.shareBattery){
        try{ payload.battery = await getBatteryLevel(); }catch(e){ payload.battery = null }
      }

      resolve(payload);
    }, (err)=> reject(err), { enableHighAccuracy: true, timeout: 20000 });
  });
}

async function sendPayload(url, payload){
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  if (!res.ok) throw new Error('Server responded with ' + res.status);
  return res.json().catch(()=>({ok:true}));
}

document.getElementById('shareBtn').addEventListener('click', async ()=>{
  const endpoint = document.getElementById('endpoint').value.trim();
  const shareDevice = document.getElementById('shareDevice').checked;
  const shareBattery = document.getElementById('shareBattery').checked;

  if (!endpoint) return out('Please set a server endpoint to POST to.');

  out('Requesting location permission...');
  try{
    const payload = await buildPayload({ shareDevice, shareBattery });
    out({ status: 'permission_granted', payloadPreview: payload });

    out('Sending payload to ' + endpoint + ' ...');
    const resp = await sendPayload(endpoint, payload);
    out({ status: 'sent', serverResponse: resp });
  }catch(err){
    out({ error: err.message || String(err) });
  }
});
