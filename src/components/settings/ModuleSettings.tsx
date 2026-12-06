import { useState } from 'react';
import { primary, input } from './accountControls';
import { controllerRequest } from './controllerRequest';

interface Register {
  moduleName: string;
  regName: string;
  regNum: number;
  regValue: number;
  savedRegValue: number;
}
function isRegister(value: Register) {
  return value && typeof value.moduleName === 'string' && typeof value.regName === 'string'
    && [value.regNum, value.regValue, value.savedRegValue].every(n => Number.isInteger(n) && n >= -2147483648 && n <= 2147483647);
}
function report(result: { errors?: string[] }) {
  if (!Array.isArray(result?.errors)) throw new Error('Сервер вернул неизвестный формат результата.');
  if (result.errors.length) throw new Error(result.errors.join('\n'));
}
async function readRegisters(): Promise<Register[]> {
  const pair = await controllerRequest('settings');
  report(pair?.o1);
  if (!Array.isArray(pair.o2) || !pair.o2.length || !pair.o2.every(isRegister)) throw new Error('Сервер вернул неполный список уставок.');
  return pair.o2;
}
export function ModuleSettings() {
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [message,setMessage] = useState('');
  async function run(load: boolean) {
    if (busy) return;
    setBusy(true); setMessage('');
    try {
      const current = await readRegisters();
      if (load && file) {
        if (file.size > 2000000) throw new Error('Файл слишком большой.');
        const snapshot = JSON.parse(await file.text());
        const key = (r: Register) => JSON.stringify([r.moduleName,r.regNum,r.regName]);
        const keys = new Set(current.map(key));
        if (snapshot.installation !== location.origin || snapshot.format !== 1 || !Array.isArray(snapshot.registers)
          || snapshot.registers.length !== current.length || !snapshot.registers.every((r: Register) => isRegister(r) && keys.delete(key(r))) || keys.size)
          throw new Error('Файл не соответствует этой установке или её карте регистров.');
        if (!window.confirm('Загрузить ' + current.length + ' уставок из файла «' + file.name + '» в эту установку?')) return;
        report(await controllerRequest('settings','POST',snapshot.registers));
        setMessage('Сервер принял уставки.');
      } else {
        const url = URL.createObjectURL(new Blob([JSON.stringify({ format:1, installation:location.origin, registers:current }, null, 2)], {type:'application/json'}));
        const link = document.createElement('a');
        link.href = url; link.download = 'уставки-' + location.host.replace(/:/g,'-') + '-' + new Date().toISOString().slice(0,10) + '.json';
        link.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        setMessage('Выгружено уставок — ' + current.length);
      }
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Операция не выполнена'); }
    finally { setBusy(false); }
  }
  return <section className="account-card grid gap-4">
    <h3 className="account-heading">Уставки установки</h3>
    <div><button className={primary} disabled={busy} onClick={() => void run(false)}>Скачать уставки</button></div>
    <label className="account-label">Восстановление из файла<input className={input} type="file" accept=".json,application/json" disabled={busy}
      onChange={e => { setFile(e.target.files?.[0] ?? null); setMessage(''); }}/></label>
    <div><button className={primary} disabled={!file || busy} onClick={() => void run(true)}>Загрузить уставки</button></div>
    <p role="status">{busy ? 'Обмен с сервером…' : message}</p>
  </section>;
}
