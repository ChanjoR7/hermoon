import {start,sample} from './lib4.mjs';import {writeFileSync} from 'node:fs';const O=process.env.O,pos={},W=(p,n)=>p.waitForTimeout(n);
const MIC=()=>{class R{start(){}stop(){}abort(){}}window.SpeechRecognition=window.webkitSpeechRecognition=R;};
const job=async(name,opt,fn)=>{const A=await start({w:402,h:874,...opt});const{p}=A;await p.addInitScript(MIC);await p.reload();const S=async(k,m={})=>{await p.screenshot({path:`${O}/${k}.png`});pos[k]={};for(const[n,l]of Object.entries(m)){const b=await l.first().boundingBox({timeout:1500}).catch(()=>null);pos[k][n]=b&&[b.x,b.y,b.width,b.height].map(Math.round)}};try{await fn(p,A.go,S)}catch(e){console.log('PROBLEM',name,e.message.split('\n')[0])}await A.b.close()};
const B=(p,n)=>p.getByRole('button',{name:n});
await Promise.all([
job('today',{seed:sample({since:19})},async(p,go,S)=>{await go('/');await W(p,9500);await S('today')}),
job('mood',{seed:sample({since:19})},async(p,go,S)=>{await go('/check-in');await W(p,1800);await S('mood0');const pos2={};
 for(const n of ['Happy','Calm','Sad','Anxious','Lonely','Energetic']){const b=await B(p,n).boundingBox();pos2[n]=[b.x,b.y,b.width,b.height].map(Math.round)}pos.moods=pos2;
 console.log((await B(p,'Happy').evaluate(e=>e.outerHTML)).slice(0,700));
 await p.evaluate(()=>{for(const n of ['Happy','Calm','Sad','Anxious','Lonely','Energetic']){const b=[...document.querySelectorAll('main button')].find(x=>x.getAttribute('aria-label')===n||x.textContent.trim()===n);const g=b?.querySelector('svg');if(g){g.id='fl-'+n}}});
 for(const n of ['Happy','Calm','Sad','Anxious','Lonely','Energetic']){const h=await p.evaluate(n=>document.getElementById('fl-'+n)?.outerHTML,n);if(h)writeFileSync(`${O}/fl-${n}.svg`,h)}
 await B(p,'Happy').click();await W(p,1800);await S('mood')}),
job('cal',{seed:sample({since:19})},async(p,go,S)=>{await go('/calendar');await W(p,1500);await S('calendar',{next:p.getByText('Next period')});await go('/insights');await W(p,2200);await S('charts',{doctor:B(p,/Doctor/),usual:p.getByText('day cycle')})}),
job('period',{seed:sample({since:2})},async(p,go,S)=>{await go('/');await W(p,4500);await B(p,'Update period').click();const x=p.locator('dialog[open]').last();await W(p,1600);await p.evaluate(()=>document.activeElement.blur());await S('period',{flow:B(x,/^Very light/)})}),
job('fore',{seed:sample({since:24})},async(p,go,S)=>{await go('/');await W(p,4500);await p.getByText(/Period in about/).first().click();await W(p,2200);const x=p.locator('dialog[open]').last();await S('forecast',{a:x.locator('li').nth(0),e:x.locator('li').nth(4)})}),
job('breathe',{seed:sample({since:19,todayMood:{mood:{selected:['sad'],details:{rating:2}}}}),theme:'dark'},async(p,go,S)=>{await go('/');await W(p,4500);await p.getByLabel('Talk to Lutéa').click();await W(p,7000);await S('low');await p.getByRole('button',{name:'Breathe with me'}).dispatchEvent('click');await W(p,2600);await S('breathe')}),
]);
writeFileSync(`${O}/pos.json`,JSON.stringify(pos));console.log(JSON.stringify(pos));
