// @vitest-environment jsdom
import {act} from 'react';
import {createRoot} from 'react-dom/client';
import {it,expect,vi} from 'vitest';
import {AccountDialog} from './AccountDialog';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
const who = vi.hoisted(()=>({username:'operator',role:'ROLE_USER',logout:vi.fn()}));
vi.mock('@/contexts/AuthContext',()=>({useAuth:()=>who}));
vi.mock('react-i18next',()=>({useTranslation:()=>({t:(key:string)=>key})}));
vi.mock('@/api/authApi',()=>({fetchWithAuth:async (path:string)=>Response.json(path.endsWith('/users')?[]:{fullName:'Test',phone:'123',email:'test@example.org'})}));
it.each([['reader','ROLE_READONLY'],['operator','ROLE_USER'],['admin','ROLE_ADMIN']])('opens the account for %s',async(username,role)=>{
  HTMLElement.prototype.scrollTo=vi.fn();
  who.username=username; who.role=role;
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true);
  const div=document.createElement('div');document.body.append(div);
  const root=createRoot(div);const client=new QueryClient();
  try {
    await act(async()=>root.render(<QueryClientProvider client={client}><AccountDialog open onOpenChange={()=>{}}/></QueryClientProvider>));
    expect(document.querySelector<HTMLInputElement>('[name=fullName]')?.value).toBe('Test');
    expect(Boolean(document.querySelector('[name=currentPassword]'))).toBe(true);
    const tabs=Array.from(document.querySelectorAll('nav button'));
    expect(tabs.map(b=>b.textContent)).toEqual(role!=='ROLE_ADMIN'?[]:['account.general','account.mail','account.users','Уставки']);
    if(role==='ROLE_ADMIN'){
      await act(async()=>(tabs[2] as HTMLElement).click());
      expect(document.body.textContent).toContain('users.add');
    }
  } finally {await act(async()=>root.unmount());div.remove();client.clear();vi.unstubAllGlobals();}
});
