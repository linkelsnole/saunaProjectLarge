import {applyPhysicalSchedules, readPhysicalSchedules, savePhysicalSlot, type PhysicalSnapshot} from './physicalSchedule';

const intervals = [
  [1,31,8,12], [1,31,14,18], [2,32,10,13],
  [2,32,15,19], [3,64,10,13], [3,64,15,18],
] as const;

export function planIntervals(snapshot: PhysicalSnapshot) {
  const {slots,reportedSlots}=snapshot;
  if (slots.length !== reportedSlots || slots.length < 8 ||
      slots.some((s,i)=>s.slotId !== i+1 || [0,1,2,5,6,8].some(o=>s.values[o]==null))) {
    throw new Error('Карта слотов неполная. Обновите данные контроллера.');
  }
  if (slots.slice(2).some(s=>s.values[0]!==0 || s.values[8]!==0 || s.values[1]!==0)) {
    throw new Error('В карте уже есть настройки. Проверьте слоты перед ручной записью.');
  }
  return intervals.map(([group,days,start,end],i)=>{
    const slot=slots[i+2];
    const fields=[[0,3],[2,days],[5,start<<8],[6,end<<8],[8,group]];
    return {id:slot.slotId,fields,changes:fields.filter(([offset,value])=>slot.values[offset]!==value)
      .map(([offset,value])=>({offset,value,expected:slot.values[offset]!}))};
  });
}

export async function createWeeklySchedules() {
  const plan=planIntervals(await readPhysicalSchedules());
  for (const {id,changes} of plan) {
    const result=await savePhysicalSlot(id,changes,false);
    if (!result.verified) throw new Error('Проверьте запись слота '+id+'. Пересчёт не отправлен.');
  }
  const verify=async()=>{
    const snapshot=await readPhysicalSchedules();
    for (const {id,fields} of plan) {
      const slot=snapshot.slots.find(s=>s.slotId===id);
      if (!slot || slot.values[1]!==0 || fields.some(([o,v])=>slot.values[o]!==v))
        throw new Error('Контрольное чтение: проверьте слот '+id);
    }
  };
  await verify();
  await applyPhysicalSchedules();
  await verify();
}
