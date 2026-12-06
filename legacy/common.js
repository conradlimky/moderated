/* Shared by Home (shell.html) and the Grade Predictor; build.py puts it in both. The Module Planner
   has the same lettering in src/lib/found.tsx and the same year rule in shared/host.ts. */
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function hash(s){let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);}return h>>>0;}
/* cut-paper letters: each character gets its own font, paper and tilt, fixed by the text and salt */
const FONTS=["'Archivo Black'","'DM Serif Display'","'Rubik Mono One'","'Bowlby One'","'IBM Plex Mono'"];
function found(str,salt='',scr=['w','o','k','n','w','k']){
  return [...String(str)].map((ch,i)=>{
    if(ch===' ')return '<span style="display:inline-block;width:.28em"></span>';
    if(ch==='.')return '<span class="fl dot">.</span>';
    const h=hash(salt+'|'+i+'|'+ch);
    const f=FONTS[h%FONTS.length],sc=scr[(h>>>4)%scr.length],rot=(((h>>>8)%11)-5)*0.4,dy=(((h>>>12)%3)-1)*0.6;
    const c=[(h>>>14)%6,(h>>>17)%7,(h>>>20)%6,(h>>>23)%7];
    const clip=sc==='n'?'':`clip-path:polygon(${c[0]}% 0,100% ${c[1]}%,${100-c[2]}% 100%,0 ${100-c[3]}%);`;
    return `<span class="fl ${sc}" style="font-family:${f};${f.includes('Plex')?'font-weight:600;':''}transform:rotate(${rot}deg) translateY(${dy}px);${clip}">${esc(ch)}</span>`;
  }).join('');
}
/* the academic year a date falls in starts in August: "2026-2027" from August 2026 */
const ayStart=(d=new Date())=>d.getMonth()+1>=8?d.getFullYear():d.getFullYear()-1;
const ayShort=ay=>`AY${ay.slice(2,4)}/${ay.slice(7,9)}`;
