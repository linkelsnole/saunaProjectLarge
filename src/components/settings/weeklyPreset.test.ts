import {beforeEach,expect,it,vi} from 'vitest';
import {createWeeklySchedules,planIntervals} from './weeklyPreset';
import {applyPhysicalSchedules,readPhysicalSchedules,savePhysicalSlot} from './physicalSchedule';
vi.mock('./physicalSchedule',()=>({readPhysicalSchedules:vi.fn(),savePhysicalSlot:vi.fn(),applyPhysicalSchedules:vi.fn()}));
const blank=()=>({reportedSlots:20,readAt:0,slots:Array.from({length:20},(_,i)=>({slotId:i+1,baseAddress:8192+32*i,values:Array<number|null>(18).fill(0)}))});
beforeEach(()=>vi.resetAllMocks());
it('writes six disabled intervals, verifies, then applies once',async()=>{
  const snap=blank();
  snap.slots[1].values[1]=3;
  vi.mocked(readPhysicalSchedules).mockResolvedValue(snap);
  vi.mocked(savePhysicalSlot).mockImplementation(async(id,changes,apply)=>{
    expect(apply).toBe(false);
    const slot=snap.slots[id-1];
    changes.forEach(c=>{slot.values[c.offset]=c.value;});
    return {slot,verified:true};
  });
  await createWeeklySchedules();
  expect(vi.mocked(savePhysicalSlot).mock.calls.map(c=>c[0])).toEqual([3,4,5,6,7,8]);
  expect(snap.slots.slice(2,8).map(s=>[s.values[2],s.values[5]!>>8,s.values[6]!>>8])).toEqual([[31,8,12],[31,14,18],[32,10,13],[32,15,19],[64,10,13],[64,15,18]]);
  expect(applyPhysicalSchedules).toHaveBeenCalledTimes(1);
  expect(readPhysicalSchedules).toHaveBeenCalledTimes(3);
});
it('rejects occupied slots and incomplete data',()=>{
  const snap=blank();
  snap.slots[2].values[1]=1;
  expect(()=>planIntervals(snap)).toThrow();
  snap.slots[2].values[1]=null;
  expect(()=>planIntervals(snap)).toThrow();
});
it('stops at first unverified write',async()=>{
  const snap=blank();
  vi.mocked(readPhysicalSchedules).mockResolvedValue(snap);
  vi.mocked(savePhysicalSlot).mockResolvedValue({slot:snap.slots[2],verified:false});
  await expect(createWeeklySchedules()).rejects.toThrow();
  expect(savePhysicalSlot).toHaveBeenCalledTimes(1);
  expect(applyPhysicalSchedules).not.toHaveBeenCalled();
});
