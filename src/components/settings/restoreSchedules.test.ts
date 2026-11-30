import {describe,expect,it} from 'vitest';
import {prepareRestore} from './restoreSchedules';
const blank = () => ({reportedSlots:20,readAt:0,slots:Array.from({length:20},(_,i)=>({slotId:i+1,baseAddress:8192+32*i,values:Array<number|null>(18).fill(0)}))});
describe('schedule recovery',()=>{
  it('only plans missing slots and writes float words together',()=>{
    const live=blank();
    const saved=blank().slots[2];
    saved.values[0]=3; saved.values[11]=17000;
    expect(prepareRestore([saved],live)[0].changes.map(c=>c.offset)).toEqual([0,10,11]);
    live.slots[2]=saved;
    expect(prepareRestore([saved],live)[0].changes).toEqual([]);
  });
  it('rejects UserSet, occupied slots and unread registers before writing',()=>{
    const live=blank(), saved=blank().slots[2];
    saved.values[0]=3;
    expect(()=>prepareRestore([{...saved,slotId:2}],live)).toThrow();
    live.slots[2].values[1]=2;
    expect(()=>prepareRestore([saved],live)).toThrow();
    live.slots[2].values[1]=null;
    expect(()=>prepareRestore([saved],live)).toThrow();
  });
});
