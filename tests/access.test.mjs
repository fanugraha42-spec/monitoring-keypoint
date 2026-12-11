import {test} from 'node:test';
import assert from 'node:assert/strict';
import handler from '../api/config.js';

test('server reports configuration, denies other networks and never exposes the secret',async()=>{
  Object.assign(process.env,{SUPABASE_URL:'https://project.supabase.co',SUPABASE_SECRET_KEY:'sb_secret_example',DCC_ALLOWED_IPS:'203.0.113.10'});
  async function call(url,ip,method='GET',origin){
    const response={setHeader(){},status(code){this.code=code;return this;},json(value){return [this.code,value];}};
    return handler({url,method,headers:{'x-vercel-forwarded-for':ip,host:'monitoring.example',origin}},response);
  }
  assert.deepEqual(await call('/api/config','203.0.113.10'),[200,{configured:true,allowed:true}]);
  assert.equal((await call('/api/config?resource=keypoints','203.0.113.11'))[0],403);
  assert.equal((await call('/api/config?resource=incidents','203.0.113.10','POST','https://unrelated.example'))[0],403);
  assert.equal((await call('/api/config?resource=operators','203.0.113.10'))[0],405);
});
