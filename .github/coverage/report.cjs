
const os=require('node:os');
const A=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path'), cp=require('node:child_process'), http=require('node:http');
const ts=require('typescript'), {createInstrumenter}=require('istanbul-lib-instrument'), C=require('istanbul-lib-coverage'), {chromium}=require('playwright');
(async()=>{
process.chdir(path.resolve(__dirname,'../..'));
const head=cp.execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
const qa=fs.mkdtempSync(path.join(os.tmpdir(),'bytewell-report-'));
try {
const stage=path.join(qa,'instrumented'), report=path.join(qa,'server.json'), nodeReport=path.join(qa,'model.json');
fs.mkdirSync(stage,{recursive:true});
const sourceFiles=['src/app.ts','src/basic.ts','src/examples.ts','scripts/server.mjs'], layouts={};
const put=(filename,body)=>{const dest=path.join(stage,filename);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,body);};
const add=(filename, body)=>{const i=createInstrumenter({parserPlugins:filename.endsWith('.ts')?['typescript']:[],esModules:true,coverageVariable:'__bytewellCoverage__'});const s=i.instrumentSync(body,filename);layouts[filename]=i.lastFileCoverage();return s;};
for(const filename of sourceFiles){
 let body=add(filename,fs.readFileSync(filename,'utf8'));
 if(filename.endsWith('.ts')){
  const compiled=ts.transpileModule(body,{fileName:filename,compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,strict:true},reportDiagnostics:true});
  A.deepEqual(compiled.diagnostics,[]);
  body=compiled.outputText;
 }
 put(filename.replace(/\.ts$/,'.js'),body);
}
for(const file of ['package.json','index.html','styles.css','favicon.svg','app.json','LICENSE','tests/basic.test.mjs','tests/browser.html','tests/browser.js','tests/responsive.html'])put(file,fs.readFileSync(file));
const merge=C.createCoverageMap({});
const combine=raw=>{for(const [filename,value] of Object.entries(raw)){A.ok(sourceFiles.includes(filename));for(const k of ['statementMap','fnMap','branchMap'])A.deepEqual(JSON.parse(JSON.stringify(value[k])),JSON.parse(JSON.stringify(layouts[filename][k])));}merge.merge(raw);};
put('coverage-model.cjs','process.on("exit", () => require("node:fs").writeFileSync('+JSON.stringify(nodeReport)+', JSON.stringify(globalThis.__bytewellCoverage__)));');
const modelLog=cp.execFileSync(process.execPath,['--require','./coverage-model.cjs','./tests/basic.test.mjs'],{cwd:stage,encoding:'utf8'});
const passed=Number(/ pass (\d+)\b/.exec(modelLog)?.[1]); A.ok(passed>=37,'Expected all model regressions to execute'); fs.writeFileSync(path.join(qa,'instrumented-model-results.txt'),modelLog);
combine(JSON.parse(fs.readFileSync(nodeReport,'utf8')));
put('coverage-server.cjs',[
 'const fs=require("node:fs"), http=require("node:http");',
 'const listen=http.Server.prototype.listen;',
 'http.Server.prototype.listen=function (port,host,callback) { this.once("listening",()=>process.send({port:this.address().port,requested:[port,host]})); return listen.call(this,0,"127.0.0.1",callback); };',
 'process.on("message", message=>{',
 ' if(message==="coverage") { fs.writeFileSync('+JSON.stringify(report)+',JSON.stringify(globalThis.__bytewellCoverage__)); process.send({saved:true}); }',
 '});'
].join('\n'));
const fork=args=>cp.fork('scripts/server.mjs',args,{cwd:stage,execArgv:['--require','./coverage-server.cjs'],stdio:['ignore','pipe','pipe','ipc']});
let server=fork(['--port','0','--host','127.0.0.1']);
let browser, errors=[];
const serverMessage=predicate=>new Promise((resolve,reject)=>{
 const timeout=setTimeout(()=>{clean();reject(new Error('No server receipt'));},8000);
 const message=m=>{if(predicate(m)){clean();resolve(m);}};
 const fail=code=>{clean();reject(new Error('Server exited '+code));};
 const clean=()=>{clearTimeout(timeout);server.removeListener('message',message);server.removeListener('exit',fail);};
 server.on('message',message);server.on('exit',fail);
});
try{
const {port,requested}=await serverMessage(m=>m.port); A.deepEqual(requested,[0,'127.0.0.1']);
const url='http://127.0.0.1:'+port;
const root=await fetch(url+'/'); A.equal(root.status,200);A.match(root.headers.get('content-type'),/text\/html/);
const manifest=await fetch(url+'/app.json');A.equal(manifest.status,200);A.match(manifest.headers.get('content-type'),/application\/json/);
const notFound=await fetch(url+'/not-a-bytewell-file');A.equal(notFound.status,404);A.match(await notFound.text(),/Not found/);
const other=await fetch(url+'/LICENSE');A.equal(other.status,200);A.equal(other.headers.get('content-type'),'application/octet-stream');A.match(await other.text(),/MIT License/);
browser=await chromium.launch({args:['--mute-audio']});
const page=await browser.newPage({viewport:{width:1200,height:930}});
page.on('pageerror',e=>errors.push(e.message));
await page.route('**/*',route=>route.request().url().startsWith(url+'/')?route.continue():route.abort());
await page.addInitScript(()=>{
 window.addEventListener('pagehide',()=>{
  if(location.pathname==='/index.html'&&window.__bytewellCoverage__){
   const saved=JSON.parse(sessionStorage.getItem('bytewell-coverage')||'[]');
   saved.push(window.__bytewellCoverage__);
   sessionStorage.setItem('bytewell-coverage',JSON.stringify(saved));
  }
 });
});
A.equal((await page.goto(url+'/tests/browser.html')).status(),200);
await page.waitForFunction(()=>document.querySelector('#summary').textContent.includes('regression complete'),{},{timeout:35000});
const summary=await page.locator('#summary').innerText();
const browserChecks=await page.locator('#results li').allTextContents();
A.match(summary,/\d+ passed, 0 failed/,browserChecks.filter(x=>x.startsWith('FAIL')).join('\n'));
const stored=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('bytewell-coverage')||'[]'));
A.ok(stored.length>=1,'The pre-reload app coverage must be retained');
for(const item of stored)combine(item);
const frame=page.frames().find(f=>f.url()===url+'/index.html');
A.ok(frame);
combine(await frame.evaluate(()=>window.__bytewellCoverage__));
await page.close();
const mobile=await browser.newPage({viewport:{width:390,height:850}});
mobile.on('pageerror',e=>errors.push(e.message));
await mobile.goto(url+'/index.html');
const mobileLayout=await mobile.evaluate(()=>({scroll:document.documentElement.scrollWidth,wide:innerWidth,editor:document.querySelector('#editor').getBoundingClientRect().width}));
A.ok(mobileLayout.editor>0&&mobileLayout.scroll<=mobileLayout.wide+1);
combine(await mobile.evaluate(()=>window.__bytewellCoverage__));
A.deepEqual(errors,[]);
const got=serverMessage(m=>m.saved);server.send('coverage');await got;
combine(JSON.parse(fs.readFileSync(report,'utf8')));
const closed=new Promise(resolve=>server.once('exit',resolve));server.kill();await closed;
server=fork([]);
const defaults=await serverMessage(m=>m.port);
A.deepEqual(defaults.requested,[4173,'127.0.0.1']);
const defaultReport=serverMessage(m=>m.saved);server.send('coverage');await defaultReport;
combine(JSON.parse(fs.readFileSync(report,'utf8')));
A.deepEqual(merge.files().sort(),sourceFiles.sort());
const full=merge.getCoverageSummary().toJSON(), files={};
for(const name of sourceFiles){const f=merge.fileCoverageFor(name);files[name]=f.toSummary().toJSON();}
A.ok(files['scripts/server.mjs'].branches.covered>0&&files['src/app.ts'].lines.covered>0);
if(process.argv[2])fs.writeFileSync(path.resolve(process.argv[2]),JSON.stringify(merge.toJSON()));
console.log(JSON.stringify({head,browser:browser.version(),scope:'full authored app, interpreter, examples, and local HTTP server; generated JS, test harnesses and packaging commands excluded',metrics:full,files,nodeTests:passed,browserChecks,serverChecks:['actual loopback startup with explicit and default address options', 'root directory index and manifest MIME', '404 response', 'mobile viewport no horizontal overflow']},null,2));
}finally{await browser?.close();server.kill();}
} finally { fs.rmSync(qa,{recursive:true,force:true}); }
})().catch(e=>{console.error(e);process.exitCode=1;});
