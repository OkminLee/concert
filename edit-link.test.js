const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {spawn}=require('node:child_process');
test('editing a song rejects a non-http link without changing anything, and an empty link still clears it',async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'concert-edit-link-'));
  for(const name of ['server.js','music-search.js','music-labels.js'])fs.copyFileSync(path.join(__dirname,name),path.join(dir,name));
  fs.mkdirSync(path.join(dir,'public'));fs.copyFileSync(path.join(__dirname,'public/discovery.js'),path.join(dir,'public/discovery.js'));
  fs.symlinkSync(path.join(__dirname,'node_modules'),path.join(dir,'node_modules'),'dir');
  const link='https://www.youtube.com/watch?v=aaaaaaaaaaa';
  const song={id:'s1',title:'Old',artist:'A',link,slots:{vocal:1,guitar:1,bass:0,drum:0,keyboard:0},
    members:{vocal:[],guitar:[],bass:[],drum:[],keyboard:[]},comments:[],createdBy:'Tester',createdAt:'2026-01-01T00:00:00Z'};
  fs.writeFileSync(path.join(dir,'data.json'),JSON.stringify({songs:[song]}));
  const child=spawn(process.execPath,['server.js'],{cwd:dir,env:{...process.env,PORT:'13933',ACCESS_CODE:'test-only'},stdio:['ignore','pipe','pipe']});
  try{
    await new Promise((resolve,reject)=>{child.stdout.once('data',resolve);child.once('error',reject);child.once('exit',code=>reject(Error('server exit '+code)));});
    const req=async(method,url,body)=>{const r=await fetch('http://localhost:13933'+url,{method,headers:{'content-type':'application/json','x-access-code':'test-only'},body:body&&JSON.stringify(body)});return {status:r.status,body:await r.json()};};
    const current=async()=>(await req('GET','/api/songs')).body.songs[0];
    for(const bad of ['ftp://example.com/a','javascript:alert(1)','www.youtube.com/watch?v=aaaaaaaaaaa',null,42]){
      const r=await req('PATCH','/api/songs/s1',{title:'New',artist:'B',link:bad});
      assert.equal(r.status,400,String(bad));
      assert.equal(r.body.error,'곡 링크는 http(s) 주소여야 해요');
      assert.deepEqual(await current(),song,'a rejected edit must not change any field');
    }
    const kept=await req('PATCH','/api/songs/s1',{title:'New'});
    assert.equal(kept.status,200);assert.equal(kept.body.link,link);
    const changed=await req('PATCH','/api/songs/s1',{link:' https://youtu.be/bbbbbbbbbbb '});
    assert.equal(changed.status,200);assert.equal(changed.body.link,'https://youtu.be/bbbbbbbbbbb');
    const cleared=await req('PATCH','/api/songs/s1',{link:'  '});
    assert.equal(cleared.status,200);assert.equal(cleared.body.link,'');
  }finally{child.kill();await new Promise(r=>child.exitCode!==null?r():child.once('exit',r));fs.rmSync(dir,{recursive:true,force:true});}
});
