const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {spawn}=require('node:child_process');
test('archiving hides a song without losing its records, and restoring brings it back',async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'concert-archive-'));
  for(const name of ['server.js','music-search.js','music-labels.js'])fs.copyFileSync(path.join(__dirname,name),path.join(dir,name));
  fs.mkdirSync(path.join(dir,'public'));fs.copyFileSync(path.join(__dirname,'public/discovery.js'),path.join(dir,'public/discovery.js'));
  fs.symlinkSync(path.join(__dirname,'node_modules'),path.join(dir,'node_modules'),'dir');
  fs.writeFileSync(path.join(dir,'members.json'),JSON.stringify({members:[{name:'Tester'}]}));
  const song={id:'s1',title:'Old',artist:'A',link:'',slots:{vocal:1,guitar:1,bass:0,drum:0,keyboard:0},
    members:{vocal:['Tester'],guitar:[],bass:[],drum:[],keyboard:[]},
    comments:[{id:'c1',author:'Tester',text:'keep me',reactions:{'👍':['Tester']}}],createdBy:'Tester',createdAt:'2026-01-01T00:00:00Z'};
  fs.writeFileSync(path.join(dir,'data.json'),JSON.stringify({songs:[song]}));
  const child=spawn(process.execPath,['server.js'],{cwd:dir,env:{...process.env,PORT:'13932',ACCESS_CODE:'test-only'},stdio:['ignore','pipe','pipe']});
  try{
    await new Promise((resolve,reject)=>{child.stdout.once('data',resolve);child.once('error',reject);child.once('exit',code=>reject(Error('server exit '+code)));});
    const req=async(method,url,body,auth=true)=>{const r=await fetch('http://localhost:13932'+url,{method,headers:{'content-type':'application/json',...(auth?{'x-access-code':'test-only'}:{})},body:body&&JSON.stringify(body)});return {status:r.status,body:await r.json()};};
    assert.equal((await req('POST','/api/songs/s1/archive',{name:'Tester'},false)).status,401);
    assert.equal((await req('POST','/api/songs/missing/archive',{name:'Tester'})).status,404);
    assert.equal((await req('POST','/api/songs/s1/archive',{})).status,400);
    const archived=await req('POST','/api/songs/s1/archive',{name:'tester'});
    assert.equal(archived.status,200);
    assert.ok(Date.parse(archived.body.archivedAt));assert.equal(archived.body.archivedBy,'Tester');
    assert.equal((await req('POST','/api/songs/s1/archive',{name:'Tester'})).status,409);
    const onDisk=JSON.parse(fs.readFileSync(path.join(dir,'data.json'))).songs[0];
    assert.deepEqual(onDisk.members,song.members);assert.deepEqual(onDisk.comments,song.comments);assert.ok(onDisk.archivedAt);
    const mcp=await fetch('http://localhost:13932/mcp',{method:'POST',headers:{'content-type':'application/json','x-access-code':'test-only'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'list_songs'}})}).then(r=>r.json());
    assert.equal(JSON.parse(mcp.result.content[0].text).songs[0].archived,true);
    const restored=await req('DELETE','/api/songs/s1/archive');
    assert.equal(restored.status,200);assert.equal('archivedAt' in restored.body,false);assert.equal('archivedBy' in restored.body,false);
    assert.equal((await req('DELETE','/api/songs/s1/archive')).status,409);
    const after=JSON.parse(fs.readFileSync(path.join(dir,'data.json'))).songs[0];
    assert.deepEqual(after,song);
  }finally{child.kill();await new Promise(r=>child.exitCode!==null?r():child.once('exit',r));fs.rmSync(dir,{recursive:true,force:true});}
});
