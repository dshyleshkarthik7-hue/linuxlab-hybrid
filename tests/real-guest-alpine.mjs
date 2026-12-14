import { strict as assert } from 'node:assert';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
const { chromium } = createRequire(import.meta.url)('playwright');
const port = Number(process.env.REAL_GUEST_PORT || 4174), internalPort = Number(process.env.REAL_GUEST_INTERNAL_PORT || port + 2), baseURL = process.env.REAL_GUEST_BASE_URL || `http://127.0.0.1:${port}`;
const bootTimeoutMs = Number(process.env.REAL_GUEST_BOOT_TIMEOUT_MS || 90_000), testTimeoutMs = Number(process.env.REAL_GUEST_TEST_TIMEOUT_MS || 180_000), isoTimeoutMs = Number(process.env.REAL_GUEST_ISO_FETCH_TIMEOUT_MS || 60_000), proxyTimeoutMs = Number(process.env.REAL_GUEST_PROXY_TIMEOUT_MS || 30_000), browserTimeoutMs = Number(process.env.REAL_GUEST_BROWSER_LAUNCH_TIMEOUT_MS || 15_000), pageTimeoutMs = Number(process.env.REAL_GUEST_PAGE_LOAD_TIMEOUT_MS || 30_000);
const isoURL = 'https://github.com/dshyleshkarthik7-hue/linuxlab-hybrid/releases/download/V2.00/alpine-virt-3.24.1-x86.iso', isoSha256 = '9895695d27eabc1e2782598ff0190f7966df8317cc2afe2a6d25360e148a4209';
const firmwareAssets = [
  ['seabios.bin', 'https://github.com/dshyleshkarthik7-hue/linuxlab-hybrid/releases/download/v86-firmware-1/seabios.bin', 131072, '73e3f359102e3a9982c35fce98eb7cd08f18303ac7f1ba6ebfbe6cdc1c244d98'],
  ['vgabios.bin', 'https://github.com/dshyleshkarthik7-hue/linuxlab-hybrid/releases/download/v86-firmware-1/vgabios.bin', 36352, 'a4bc0d80cc3ca028c73dafa8fee396b8d054ce87ebd8abfbd31b06b437607880'],
];
const releaseApiBase = 'https://api.github.com/repos/dshyleshkarthik7-hue/linuxlab-hybrid/releases/tags/';
function githubHeaders(api=false) { const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN; return token ? { authorization: `Bearer ${token}`, accept: api ? 'application/vnd.github+json' : 'application/octet-stream', 'user-agent': 'linuxlab-real-guest-test' } : { accept: api ? 'application/vnd.github+json' : 'application/octet-stream', 'user-agent': 'linuxlab-real-guest-test' }; }
async function fetchReleaseAsset(tag, name, url, signal) { const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN; if (!token) { const response = await fetch(url, { redirect: 'follow', cache: 'no-store', signal, headers: githubHeaders() }); if (!response.ok) throw new Error(`Release asset ${name} download failed (${response.status}). Set GITHUB_TOKEN for private release assets.`); return Buffer.from(await response.arrayBuffer()); }
  const meta = await fetch(`${releaseApiBase}${encodeURIComponent(tag)}`, { signal, headers: githubHeaders(true) }); if (!meta.ok) throw new Error(`GitHub release metadata request for ${tag} failed (${meta.status})`); const release = await meta.json(); const asset = release.assets?.find(a => a.name === name); if (!asset?.id) throw new Error(`Release asset ${name} was not found in ${tag}`);
  const response = await fetch(`https://api.github.com/repos/dshyleshkarthik7-hue/linuxlab-hybrid/releases/assets/${asset.id}`, { redirect: 'follow', cache: 'no-store', signal, headers: githubHeaders() }); if (!response.ok) throw new Error(`Release asset ${name} API download failed (${response.status})`); return Buffer.from(await response.arrayBuffer()); }
async function verifyFirmwareAssets() { const { signal, cancel } = timeoutSignal(30_000, 'firmware verification'); try { for (const [name, url, size, sha256] of firmwareAssets) { const bytes = await fetchReleaseAsset('v86-firmware-1', name, url, signal); if (bytes.length !== size) throw new Error(`Firmware ${name} has ${bytes.length} bytes; expected ${size}.`); const actual = createHash('sha256').update(bytes).digest('hex'); if (actual !== sha256) throw new Error(`Firmware ${name} failed SHA-256 verification (expected ${sha256}, got ${actual}).`); } console.log('v86 firmware release assets verified: size + SHA-256'); } finally { cancel(); } }
await verifyFirmwareAssets();
let vite, proxy, browser, context, verifiedIso, verifiedFirmware; const started = Date.now(); const log = (s, m) => console.log(`[real-guest][+${Date.now() - started}ms][${s}] ${m}`);
function killGroup(child, signal='SIGTERM') { if (!child?.pid) return; try { process.platform === 'win32' ? child.kill(signal) : process.kill(-child.pid, signal); } catch { try { child.kill(signal); } catch {} } }
async function stopGroup(child) { if (!child?.pid) return; killGroup(child); await Promise.race([new Promise(r=>child.once('exit',r)), sleep(2000)]); if (child.exitCode === null) killGroup(child,'SIGKILL'); }
function timeoutSignal(ms,label) { const c=new AbortController(); const t=setTimeout(()=>c.abort(new Error(`${label} timeout after ${ms}ms`)),ms); t.unref?.(); return {signal:c.signal,cancel:()=>clearTimeout(t)}; }
async function waitFor(url,ms=30000) { const {signal,cancel}=timeoutSignal(ms,`wait for ${url}`); try { while(!signal.aborted){ try { const r=await fetch(url,{signal:AbortSignal.any([signal,AbortSignal.timeout(3000)])}); if(r.ok)return; } catch {} await sleep(200); } throw signal.reason; } finally {cancel();} }
function parseRange(value,length) { if(!value)return null; const m=/^bytes=(\d+)-(\d*)$/i.exec(value.trim()); if(!m)return null; const start=Number(m[1]), end=m[2]===''?length-1:Number(m[2]); if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<0||start>=length||end<start)return null; return {start,end:Math.min(end,length-1)}; }
async function fetchIso() { log('iso',`fetching Alpine Virt 3.24.1; deadline=${isoTimeoutMs}ms`); const {signal,cancel}=timeoutSignal(isoTimeoutMs,'ISO fetch'); try { const iso=await fetchReleaseAsset('V2.00','alpine-virt-3.24.1-x86.iso',isoURL,signal); if(!iso.length)throw new Error('Alpine Virt ISO is empty'); const actual=createHash('sha256').update(iso).digest('hex'); if(actual!==isoSha256)throw new Error(`Alpine Virt ISO failed SHA-256 integrity verification (expected ${isoSha256}, got ${actual})`); log('iso',`loaded and verified ${iso.length} bytes; sha256=${actual}`); return iso; } finally {cancel();} }
async function fetchFirmware() { const {signal,cancel}=timeoutSignal(30_000,'firmware proxy preload'); try { const result=new Map(); for(const [name,url,size,sha256] of firmwareAssets){ const bytes=await fetchReleaseAsset('v86-firmware-1',name,url,signal); if(bytes.length!==size)throw new Error(`Firmware ${name} has ${bytes.length} bytes; expected ${size}`); const actual=createHash('sha256').update(bytes).digest('hex'); if(actual!==sha256)throw new Error(`Firmware ${name} SHA-256 mismatch`); result.set(name,bytes); } return result; } finally {cancel();} }
async function startServers() { if(process.env.REAL_GUEST_BASE_URL)return; const bin=resolve('node_modules','.bin',process.platform==='win32'?'vite.cmd':'vite'); log('server',`starting Vite preview on ${internalPort}`); vite=spawn(bin,['preview','--host','127.0.0.1','--port',String(internalPort),'--strictPort'],{detached:process.platform!=='win32',stdio:['ignore','pipe','pipe']}); vite.stdout.on('data',d=>process.stdout.write(`[vite] ${d}`)); vite.stderr.on('data',d=>process.stderr.write(`[vite] ${d}`)); await waitFor(`http://127.0.0.1:${internalPort}`); log('server','Vite preview ready'); const iso=await fetchIso(); verifiedIso=iso; verifiedFirmware=await fetchFirmware(); proxy=createServer(async(req,res)=>{ const {signal,cancel}=timeoutSignal(proxyTimeoutMs,'CI proxy'); try { const u=new URL(req.url||'/',baseURL); if(u.pathname==='/seabios.bin'||u.pathname==='/vgabios.bin'){ if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405,{allow:'GET, HEAD'});res.end('Method not allowed');return;} const name=u.pathname.slice(1); const body=verifiedFirmware?.get(name); if(!body){res.writeHead(404,{'cache-control':'no-store','content-type':'text/plain'});res.end('Unknown firmware');return;} res.writeHead(200,{'content-type':'application/octet-stream','content-length':body.length,'cache-control':'public, max-age=31536000, immutable','x-linuxlab-sha256':firmwareAssets.find(([assetName])=>assetName===name)?.[3]||'','x-content-verified':'sha256'}); if(req.method==='HEAD')res.end();else res.end(body);return; }  const upstream=await fetch(`http://127.0.0.1:${internalPort}${u.pathname}${u.search}`,{method:req.method,headers:req.headers,body:req.method==='GET'||req.method==='HEAD'?undefined:req,redirect:'manual',signal}); res.statusCode=upstream.status; for(const h of ['content-type','content-length','cache-control','etag','last-modified','location']){const v=upstream.headers.get(h);if(v)res.setHeader(h,v);} if(!upstream.body||req.method==='HEAD'){res.end();return;} const reader=upstream.body.getReader(); while(true){const next=await Promise.race([reader.read(),new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}))]);if(next.done)break;if(!res.write(Buffer.from(next.value)))await new Promise((resolve,reject)=>{const d=()=>{cleanup();resolve();},a=()=>{cleanup();reject(signal.reason)},cleanup=()=>{res.off('drain',d);signal.removeEventListener('abort',a)};res.once('drain',d);signal.addEventListener('abort',a,{once:true});});}res.end(); } catch(e){try{res.destroy();}catch{} console.error(`[real-guest][proxy] ${e instanceof Error?e.message:String(e)}`);} finally{cancel();} }); await new Promise((resolve,reject)=>{proxy.once('error',reject);proxy.listen(port,'127.0.0.1',resolve)}); log('proxy',`ready on ${port}; deadline=${proxyTimeoutMs}ms`); }
const deadline=setTimeout(()=>{console.error(`guest boot timeout: real guest isolation gate exceeded ${testTimeoutMs}ms`);void stopGroup(vite);try{proxy?.close()}catch{};process.exit(124)},testTimeoutMs);deadline.unref();
try { await startServers(); log('browser',`launching Chromium; deadline=${browserTimeoutMs}ms`); let chromiumUnavailable=false; try { browser=await chromium.launch({headless:true,timeout:browserTimeoutMs}); } catch(e) { const message=e instanceof Error?e.message:String(e); chromiumUnavailable=/executable|browser|chromium|launch/i.test(message); if(!(process.env.REAL_GUEST_SKIP==='1'&&process.env.REAL_GUEST_CHROMIUM_UNAVAILABLE==='1'&&chromiumUnavailable))throw e; console.log(`REAL_GUEST_SKIP=1 accepted only after Chromium launch failure: ${message}`); } if(!chromiumUnavailable) { if(process.env.REAL_GUEST_SKIP==='1')throw new Error('REAL_GUEST_SKIP=1 is only valid after Chromium launch proves unavailable'); log('browser','Chromium launched'); context=await browser.newContext();
  const page=await context.newPage();
  // The real-guest gate must be deterministic: do not depend on the separately deployed
  // Cloudflare worker, whose rollout can legitimately race this CI job. Serve the exact
  // verified ISO through the browser request path while the worker contract/deploy tests
  // validate the production worker independently.
  await page.route('https://linuxterminal-iso.dshyleshkarthik7.workers.dev/**', async route => {
    const request = route.request();
    const requestURL = new URL(request.url());
    const firmwareName = requestURL.searchParams.get('firmware');
    if (firmwareName) {
      const body = verifiedFirmware?.get(firmwareName);
      if (!body) return route.fulfill({ status: 404, body: 'Unknown firmware' });
      return route.fulfill({
        status: 200,
        headers: {
          'content-type': 'application/octet-stream',
          'content-length': String(body.length),
          'cache-control': 'no-store',
          'x-linuxlab-sha256': firmwareAssets.find(([name]) => name === firmwareName)?.[3] || '',
          // Cross-origin browser fetches cannot read integrity metadata unless the
          // response explicitly exposes this custom header, just like the worker.
          'access-control-allow-origin': request.headers()['origin'] || 'null',
          'access-control-expose-headers': 'Content-Length, X-LinuxLab-SHA256, X-LinuxLab-Artifact-Size',
        },
        body,
      });
    }
    const image = requestURL.searchParams.get('image');
    if (image !== 'virt') return route.fulfill({ status: 404, body: 'Unknown image' });
    const startText = requestURL.searchParams.get('chunkStart');
    const endText = requestURL.searchParams.get('chunkEnd');
    const range = request.headers()['range'] || '';
    const match = /^bytes=(\d+)-(\d*)$/i.exec(range);
    const start = startText === null ? Number(match?.[1]) : Number(startText);
    const end = endText === null ? (match?.[2] === '' ? verifiedIso.length - 1 : Number(match?.[2])) : Number(endText);
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end < start || start >= verifiedIso.length || end >= verifiedIso.length) {
      return route.fulfill({ status: 416, headers: { 'content-range': `bytes */${verifiedIso.length}` }, body: 'Invalid chunk' });
    }
    const body = verifiedIso.subarray(start, end + 1);
    return route.fulfill({
      status: 206,
      headers: {
        'content-type': 'application/octet-stream',
        'content-length': String(body.length),
        'accept-ranges': 'bytes',
        'content-range': `bytes ${start}-${end}/${verifiedIso.length}`,
        'x-linuxlab-sha256': isoSha256,
        'x-linuxlab-artifact-size': String(verifiedIso.length),
        'x-linuxlab-worker-protocol': '4',
        'x-linuxlab-chunk-start': String(start),
        'x-linuxlab-chunk-end': String(end),
        'x-linuxlab-chunk-total': String(verifiedIso.length),
        'cache-control': 'no-store',
        // The browser still enforces CORS for Playwright route.fulfill responses.
        // Expose the range-integrity headers consumed by verified-iso-fetch.
        'access-control-allow-origin': request.headers()['origin'] || 'null',
        'access-control-expose-headers': 'Content-Range, X-LinuxLab-SHA256, X-LinuxLab-Artifact-Size, X-LinuxLab-Worker-Protocol, X-LinuxLab-Chunk-Start, X-LinuxLab-Chunk-End, X-LinuxLab-Chunk-Total',
      },
      body,
    });
  });
  page.on('pageerror',e=>console.error(`[browser pageerror] ${e.message}`)); page.on('console',m=>{if(m.type()==='error'||m.type()==='warning')console.error(`[browser ${m.type()}] ${m.text()}`)}); const pageURL=`${baseURL.replace(/\/$/,'')}/index-v86.html?profile=virt`; log('page',`loading ${pageURL}; deadline=${pageTimeoutMs}ms`); await page.goto(pageURL,{waitUntil:'domcontentloaded',timeout:pageTimeoutMs}); log('page','DOM loaded'); await page.waitForSelector('#v86-status',{state:'attached',timeout:10000}); log('vm',`waiting for Alpine Virt VGA readiness; deadline=${bootTimeoutMs}ms`); await page.evaluate(async timeout => { const terminal=window.linuxLabVM; if(!terminal || typeof terminal.waitForGuestReady!=='function') throw new Error('LinuxLab VM readiness helper is unavailable'); await terminal.waitForGuestReady(timeout); }, bootTimeoutMs); const state=await page.locator('#v86-health').getAttribute('data-state'), status=await page.locator('#v86-status').textContent(), terminal=await page.locator('#v86-terminal-container').innerText().catch(()=> ''); if(state!=='ready')throw new Error(`guest boot timeout: Alpine Virt ended in ${state||'unknown'} state (status=${status||'(empty)'})`); const runtime=await page.evaluate(()=>({page:location.pathname,profile:new URLSearchParams(location.search).get('profile'),v86:typeof window.V86==='function',network:document.querySelector('#v86-health')?.getAttribute('data-network'),integrity:document.querySelector('#v86-health')?.getAttribute('data-integrity')})); assert.equal(runtime.page,'/index-v86.html');assert.equal(runtime.profile,'virt');assert.equal(runtime.v86,true);assert.equal(runtime.network,'disabled');assert.equal(runtime.integrity,'verified');assert.match(terminal,/Alpine|login|localhost|Welcome/i);assert.doesNotMatch(terminal,/Linux 4|Buildroot/i);assert.doesNotMatch(status||'',/Linux 4|Buildroot/i);log('guest','Alpine Virt 3.24.1 ready; integrity, network isolation, and guest identity checks passed');console.log('Real guest isolation gate passed: Alpine Virt 3.24.1, verified ISO, Chromium, readiness, and network isolation.'); } } catch(e){console.error(e instanceof Error?e.message:String(e));process.exitCode=1} finally {clearTimeout(deadline);await context?.close().catch(()=>{});await browser?.close().catch(()=>{});try{proxy?.close()}catch{};await stopGroup(vite);}
