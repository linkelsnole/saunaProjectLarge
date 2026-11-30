import {applyPhysicalSchedules, readPhysicalSchedules, savePhysicalSlot, type PhysicalSlot, type PhysicalSnapshot, type RegisterChange} from './physicalSchedule';

export interface ScheduleBackup { savedAt?: number; slots?: PhysicalSlot[] }

function comparable(slot: PhysicalSlot) {
  return slot.values.map((word, i) => i === 1 && word != null ? word & 1 : word);
}

export function prepareRestore(saved: PhysicalSlot[], snapshot: PhysicalSnapshot) {
  if (!saved.length || snapshot.reportedSlots !== 20 || snapshot.slots.length !== 20 ||
      new Set(saved.map(s => s.slotId)).size !== saved.length) throw new Error('Неполная карта расписаний');
  return saved.map(slot => {
    const current = snapshot.slots.find(s => s.slotId === slot.slotId);
    if (!current || slot.slotId < 3 || slot.slotId > 20 || slot.baseAddress !== current.baseAddress ||
        ![3,4].includes(slot.values[0] ?? -1) ||
        [slot,current].some(s => s.values.length !== 18 || s.values.some(v => v == null))) {
      throw new Error('Невозможно проверить слот ' + slot.slotId);
    }
    const before = comparable(current), after = comparable(slot);
    const changes: RegisterChange[] = [];
    const floatChanged = before[10] !== after[10] || before[11] !== after[11];
    after.forEach((value,offset) => {
      if (before[offset] !== value || (floatChanged && (offset === 10 || offset === 11))) {
        changes.push({offset, expected: before[offset]!, value: value!});
      }
    });
    if (changes.length && (before[0] !== 0 || current.values[1] !== 0 || before[8] !== 0)) {
      throw new Error('Слот ' + slot.slotId + ' уже занят. Проверьте его настройки.');
    }
    return {slot,changes};
  });
}

export async function restoreSchedules(saved: PhysicalSlot[]) {
  const plan = prepareRestore(saved, await readPhysicalSchedules());
  for (const {slot,changes} of plan) {
    if (!changes.length) continue;
    const result = await savePhysicalSlot(slot.slotId,changes,false);
    if (!result.verified) throw new Error('Контроллер не подтвердил запись слота ' + slot.slotId);
  }
  const verify = async () => {
    if (prepareRestore(saved,await readPhysicalSchedules()).some(s => s.changes.length)) {
      throw new Error('Контрольное чтение обнаружило расхождение');
    }
  };
  await verify();
  await applyPhysicalSchedules();
  await verify();
}
