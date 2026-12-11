import {test} from 'node:test';
import assert from 'node:assert/strict';
import handler from '../api/config.js';

test('public setup without IP configuration and with restricted operations',async()=>{
  Object.assign(process.env,{SUPABASE_URL:'https://project.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_example'});
  async function call(url,method='GET',origin){
    const response={setHeader(){},status(code){this.code=code;return this;},json(value){return [this.code,value];}};
    return handler({url,method,headers:{host:'monitoring.example',origin}},response);
  }
  assert.deepEqual(await call('/api/config'),[200,{configured:true}]);
  assert.equal((await call('/api/config?resource=incidents','POST','https://unrelated.example'))[0],403);
  assert.equal((await call('/api/config?resource=operators'))[0],405);
  assert.equal((await call('/api/config?resource=incidents','DELETE'))[0],405);
});
