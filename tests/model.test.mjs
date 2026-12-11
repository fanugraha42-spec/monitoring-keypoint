import {test} from 'node:test';
import assert from 'node:assert/strict';
import {localInput,nextDate,csv,bySearch} from '../public/model.js';
test('tanggal WIT berganti pada pukul 15 UTC',()=>{
  assert.equal(localInput(new Date('2027-01-02T15:02:00Z')),'2027-01-03T00:02');
  assert.equal(nextDate('2027-12-31'),'2028-01-01');
});
test('CSV menyamarkan formula dan mengapit kutip',()=>{
  assert.equal(csv('=1+1'),"\"'=1+1\"");
  assert.equal(csv('dua "kutip"'),'"dua ""kutip"""');
});
test('pencarian mencocokkan nama atau feeder',()=>{
  assert(bySearch({name:'LBS CONTOH',ulp:'ULP A',feeder:'PENYULANG B'},'penyulang b'));
});
