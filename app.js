(() => {
  'use strict';
  const $ = (selector, root=document) => root.querySelector(selector);
  const $$ = (selector, root=document) => [...root.querySelectorAll(selector)];
  const main = $('#main'), store = window.ArchiveStore, data=window.JOURNAL;
  const stages = {
    morning: {name:'晨间深挖', short:'早晨', english:'Morning', info:'留出 15–30 分钟，写下你的愿景与反愿景。', tag:'愿景与反愿景', symbol:'sunrise'},
    daytime: {name:'日间觉察', short:'白天', english:'Daylight', info:'用六次提醒打断惯性，看看此刻的行动。', tag:'打断自动驾驶', symbol:'sun'},
    evening: {name:'夜间整合', short:'晚上', english:'Evening', info:'记下今天的洞察，把明天的行动放进日程。', tag:'洞察与下一步', symbol:'moon'}
  };
  const stageNames=Object.keys(stages);
  const paths={
    arrow:'<path d="M4 12h15m-6-6 6 6-6 6"/>', next:'<path d="m9 5 7 7-7 7"/>',
    prev:'<path d="m15 5-7 7 7 7"/>', down:'<path d="m6 9 6 6 6-6"/>',
    calendar:'<rect x="3.5" y="5" width="17" height="16" rx="2"/><path d="M7.5 3v4m9-4v4M4 10h16"/>',
    sunrise:'<path d="M2 17h20M5 21h14m-12-7a5 5 0 0 1 10 0M12 3v3M4.2 7.2l2 2m13.6-2-2 2"/>',
    sun:'<circle cx="12" cy="12" r="4"/><path d="M12 1.5v3m0 15v3M1.5 12h3m15 0h3M4.5 4.5 7 7m10 10 2.5 2.5m0-15L17 7M7 17l-2.5 2.5"/>',
    moon:'<path d="M19.7 16.1a8.7 8.7 0 0 1-11.8-12A9.1 9.1 0 1 0 20 16Z"/><path d="M17 3v4m-2-2h4"/>',
    compass:'<circle cx="12" cy="12" r="9.5"/><path d="m16 7.5-2.5 6-5.5 3 2.5-6Z"/>',
    pencil:'<path d="m4.5 15.5 11-11 4 4-11 11L4 20Z"/>',
    check:'<path d="m4 12 5 5L20 6"/>'
  };
  const icon=(key,size=18)=>'<svg width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+paths[key]+'</svg>';
  const esc=s=>String(s??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const pad=n=>String(n).padStart(2,'0'), iso=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
  const parseDay=s=>new Date(s+'T12:00:00');
  const inYear=s=>/^2027-\d{2}-\d{2}$/.test(s)&&iso(parseDay(s))===s;
  const today=()=>iso(new Date());
  function openingDate(){const s=today();return inYear(s)?s:(s<'2027'?'2027-01-01':'2027-12-31');}
  const dateLabel=d=>{const day=parseDay(d);return day.getFullYear()+' 年 '+(day.getMonth()+1)+' 月 '+day.getDate()+' 日　'+day.toLocaleDateString('zh-CN',{weekday:'long'});};
  const previousDay=(s,n)=>{ const d=parseDay(s); d.setDate(d.getDate()+n);return iso(d);};
  const go=(...parts)=>{location.hash=parts.join('/');};
  let date=openingDate(), lastDate=date, ready=false, toastTimer, saveStatus='已保存', lastPage='';
  window.notify=msg=>{const el=$('#toast');el.hidden=false;el.textContent=msg;clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.hidden=true,3600);};
  const dayFields=()=>store.records.days[date]||{};
  const answered=(stage)=>data[stage].filter(q=>dayFields()[q.id]?.trim()).length;
  const dayCount=()=>stageNames.reduce((n,k)=>n+answered(k),0);
  function hintBlock(title,value) { return value?.trim()?'<details class="recall"><summary>'+esc(title)+'</summary><p>'+esc(value)+'</p></details>':''; }
  function datePicker() {
    return '<label class="date-picker">'+icon('calendar',15)+'<span>'+dateLabel(date)+'</span>'+icon('down',12)+'<input type="date" min="2027-01-01" max="2027-12-31" value="'+date+'" aria-label="选择手记日期"></label>';
  }
  function bindDate(callback){$$('.date-picker input',main).forEach(el=>{el.onchange=()=>{if(inYear(el.value))callback(el.value);};el.onclick=()=>{try{el.showPicker();}catch{}};});}
  function firstQuestion(k){
    if (k==='daytime' && date===today()) {
      const now=new Date(), time=pad(now.getHours())+':'+pad(now.getMinutes());
      const due=data.daytime.map((q,i)=>({q,i})).filter(({q})=>q.time && q.time<=time && !dayFields()[q.id]?.trim());
      if(due.length) return due[due.length-1].i;
    }
    const n=data[k].findIndex(q=>!dayFields()[q.id]?.trim());return n<0?0:n;}
  function writeLink(k,n=firstQuestion(k)){return '#write/'+date+'/'+k+'/'+(n+1);}
  function activeStage(){
    if(date===today()){
      const now=new Date(), minutes=now.getHours()*60+now.getMinutes();const candidate=minutes<660?'morning':minutes<1275?'daytime':'evening';
      if(answered(candidate)<data[candidate].length) return candidate;
    }
    return stageNames.find(k=>answered(k)<data[k].length)||'morning';
  }
  function renderHome(){
    const dayN=Math.floor((Date.UTC(2027,parseDay(date).getMonth(),parseDay(date).getDate())-Date.UTC(2027,0,1))/86400000)+1;
    const count=dayCount(), key=activeStage(),fields=dayFields(), records=store.records;
    main.innerHTML=`
      <section class="hero">
        <div class="hero-art"><img src="hero.webp" alt="悬浮的银紫色扭转环形雕塑"></div>
        <div class="hero-copy">
          <div class="hero-date">${datePicker()}</div>
          <h1>内观手记</h1><p class="hero-english" lang="en">The Inner Journal</p>
          <p class="hero-intro">用一年的书写，看见自己如何走向想要的生活。</p>
          <div class="hero-actions"><a class="pill primary" href="${writeLink(key)}">${count?'继续这天的手记':'开始这天的手记'} ${icon('arrow',17)}</a><a class="quiet-link" href="#compass">${icon('compass',16)} 年度罗盘</a></div>
        </div>
        <span class="day-index" lang="en">DAY <b>${String(dayN).padStart(3,'0')}</b> / 365</span>
        <div class="hero-scale" aria-hidden="true"></div>
      </section>
      <section class="practices"><div class="section-heading"><div class="heading-pair"><h2>每日练习</h2><span lang="en">Daily practice</span></div><span class="progress-chip"><i><b style="width:${count/30*100}%"></b></i> 已写 ${count} / 30</span></div>
      <p class="practice-guide">初次可以按顺序完成整套练习。平日任选一题，也会留下这一天的记录。</p>
      <div class="cards">${stageNames.map((key,i)=>{const s=stages[key],n=answered(key);return `<a class="practice-card" href="${writeLink(key)}"><div class="card-art"><img src="${key}.webp" alt=""><span class="art-icon">${icon(s.symbol,21)}</span></div><div class="card-body"><div class="card-meta"><span lang="en">${s.english}</span><span>${n ? n+' / '+data[key].length+' 已写' : data[key].length+' 组问题'}</span></div><div class="card-title"><h3>${s.name}</h3><span class="round-arrow">${icon('arrow',17)}</span></div><p>${s.info}</p></div></a>`;}).join('')}</div></section>
      <section class="daily-rhythm">
        <div class="section-heading"><div class="heading-pair"><h2>日间提醒</h2><span lang="en">Check-ins</span></div><button class="text-button" id="reminders">导出日历提醒 ↓</button></div>
        <div class="reminder-list">${data.daytime.slice(0,6).map((q,i)=>`<a href="${writeLink('daytime',i)}"><span class="reminder-time">${q.time}</span><span class="reminder-title">${esc(q.title)}</span>${fields[q.id]?.trim()?'<span class="reminder-done">已写</span>':''}</a>`).join('')}</div>
      </section>
      ${count?`<details class="daily-review"><summary>回看这一天的手记 <span>${count} 组已写</span></summary>${stageNames.map(k=>{const rows=data[k].map((q,i)=>fields[q.id]?.trim()?'<section><a href="'+writeLink(k,i)+'">'+esc(q.title)+'　↗</a><p>'+esc(fields[q.id])+'</p></section>':'').join('');return rows?'<h3>'+stages[k].name+'</h3>'+rows:'';}).join('')}</details>`:''}
      <section class="day-plan"><div><div class="heading-pair"><h2>这一天的行动</h2><span lang="en">In practice</span></div>
      ${hintBlock('回看前一晚安排的行动',records.days[previousDay(date,-1)]?.e7)}
      ${hintBlock('对照本月项目',records.months[date.slice(0,7)]?.c4)}
      <p class="muted">${fields.c5?.trim()?'当天写下的优先事项':'选出今天最能推动本月项目的一件事。'}</p>
      ${fields.c5?.trim()?'<p class="action-preview">'+esc(fields.c5)+'</p>':''}
      </div><a class="pill outline" href="#compass/${date}/c5">${fields.c5?.trim()?'编辑行动':'写下行动'} ${icon('pencil',15)}</a></section>`;
    bindDate(d=>go('journal',d));
    if(inYear(today()) && date!==today()){
      const link=document.createElement('a');link.className='return-today';link.href='#journal/'+today();link.textContent='回到今天';
      $('.hero-date').append(link);
    }
    $('#reminders').onclick=exportReminders;
  }
  function phaseGroup(k,i) {
    if(k==='morning') return i<4?'觉察当下':i<11?'描绘反愿景':'最低可行愿景';
    if(k==='daytime') return i<6?'定时觉察':'散步时的自问';
    return i<4?'整合洞察':'落到行动';
  }
  function renderWriter(k,index) {
    const s=stages[k], qs=data[k], q=qs[index], fields=dayFields(), value=fields[q.id]||'';
    const dayPrevious=store.records.days[previousDay(date,-1)]||{};
    main.innerHTML=`
      <div class="page-top"><a class="back-link" href="#journal/${date}">${icon('prev',13)} 返回每日手记</a>${datePicker()}</div>
      <div class="write-banner ${k}"><img src="${k}.webp" alt=""><div><span lang="en">${s.english}</span><h1>${s.name}</h1></div><span class="banner-icon">${icon(s.symbol,35)}</span></div>
      <div class="stage-switch" aria-label="切换书写时段">${stageNames.map(x=>'<a '+(x===k?'aria-current="page" ':'')+'href="'+writeLink(x)+'">'+icon(stages[x].symbol,16)+stages[x].short+'</a>').join('')}</div>
      <div class="writing-layout"><aside class="question-index ${k}"><button class="outline-toggle" aria-expanded="false">问题目录 <span>${index+1} / ${qs.length} ${icon('down',13)}</span></button><div class="index-body"><p class="index-title">${s.tag}</p>${qs.map((item,i)=>`<a class="index-row" href="${writeLink(k,i)}" ${i===index?'aria-current="step"':''}><em>${item.time||pad(i+1)}</em><span>${esc(item.title)}</span><i ${fields[item.id]?.trim()?'class="filled"':''}></i></a>`).join('')}</div></aside>
      <article class="writing-sheet"><div class="sheet-meta"><span>${q.time? q.time+'　':''}${phaseGroup(k,index)}</span><span>${pad(index+1)} / ${pad(qs.length)}</span></div><h2>${esc(q.title)}</h2>
      <p class="prompt" id="exercisePrompt">${esc(q.prompt)}</p>${q.hint?'<p class="field-hint">'+esc(q.hint)+'</p>':''}
      ${q.id==='m12'?hintBlock('回看我写的五年后',fields.m5):''}${q.id==='d7'?hintBlock('回看我写的旧身份',fields.m9):''}
      ${q.id==='m14'?hintBlock('回看前一晚的行动安排',dayPrevious.e7):''}
      ${k==='evening' && index===0 ? hintBlock('回看今天白天的觉察',data.daytime.filter(item=>fields[item.id]?.trim()).map(item=>item.title+'\n'+fields[item.id]).join('\n\n')):''}
      <label class="answer-label" for="answer">我的回答</label><textarea id="answer" aria-describedby="exercisePrompt" placeholder="从此刻最真实的一个念头写起……"></textarea>
      <div class="answer-status"><span class="save-status" role="status">${esc(saveStatus)}</span><span class="charcount">${value.length} 字</span></div>
      <div class="step-actions">${index>0?'<a class="quiet-link" href="'+writeLink(k,index-1)+'">'+icon('prev',13)+' 上一题</a>':'<span></span>'}
      ${index<qs.length-1?'<a class="pill primary" href="'+writeLink(k,index+1)+'">下一题 '+icon('arrow',16)+'</a>':'<a class="pill primary" href="#journal/'+date+'">返回当日手记 '+icon('arrow',16)+'</a>'}</div>
      </article></div>
      <div class="practice-tip"><span>${icon(s.symbol,19)} ${s.info}</span>${k==='daytime'?'<button class="text-button" id="reminders">导出当日六个日历提醒 ↓</button>':'<a href="#method">查看练习方法 ↗</a>'}</div>`;
    const input=$('#answer');input.value=value;input.oninput=()=>{
      store.write({scope:'day',period:date,id:q.id,value:input.value});
      $('.charcount').textContent=input.value.length+' 字';
      $('.index-row[aria-current] i').classList.toggle('filled',!!input.value.trim());
    };
    $('.outline-toggle').onclick=e=>{const button=e.currentTarget;button.setAttribute('aria-expanded',String(button.getAttribute('aria-expanded')!=='true'));};
    bindDate(d=>go('write',d,k,String(index+1)));
    if(k==='daytime') $('#reminders').onclick=exportReminders;
  }
  function exportReminders() {
    const compact=date.replaceAll('-',''), stamp=new Date().toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,'');
    const safe=s=>s.replace(/\\/g,'\\\\').replace(/;/g,'\\;').replace(/,/g,'\\,').replace(/\n/g,'\\n');
    const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Inner Atlas//Journal 2027//ZH','CALSCALE:GREGORIAN'];
    data.daytime.filter(q=>q.time).forEach(q=>{lines.push('BEGIN:VEVENT','UID:'+date+'-'+q.id+'@inneratlas.local','DTSTAMP:'+stamp,'DTSTART:'+compact+'T'+q.time.replace(':','')+'00','DURATION:PT5M','SUMMARY:'+safe('内观 · '+q.title),'DESCRIPTION:'+safe(q.prompt),'BEGIN:VALARM','TRIGGER:PT0M','ACTION:DISPLAY','DESCRIPTION:'+safe(q.prompt),'END:VALARM','END:VEVENT');});
    lines.push('END:VCALENDAR');
    const wrapped=lines.map(line=>{let n=0,out='';for(const ch of line){const len=new TextEncoder().encode(ch).length;if(n+len>72){out+='\r\n ';n=1;}out+=ch;n+=len;}return out;});
    const url=URL.createObjectURL(new Blob([wrapped.join('\r\n')+'\r\n'],{type:'text/calendar;charset=utf-8'}));
    const a=document.createElement('a');a.href=url;a.download='内观提醒 '+date+'.ics';a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);
    window.notify('已导出这一天的六个提醒，可导入系统日历。');
  }
  const compassPlace=id=>id==='c4'?['month',date.slice(0,7)]:id==='c5'?['day',date]:['compass','2027'];
  function compassValue(id){
    const [scope,period]=compassPlace(id);
    const area=scope==='compass'?store.records.compass:scope==='month'?store.records.months[period]:dayFields();
    return area?.[id]||'';
  }
  const scopeLabel=id=>id==='c4'?Number(date.slice(5,7))+' 月项目':id==='c5'?Number(date.slice(5,7))+' 月 '+Number(date.slice(8))+' 日':'2027 全年';
  function renderCompass(target){
    const linkIds={c1:'e3',c2:'e4',c3:'e5',c4:'e6',c5:'e7'};
    const english=['Anti-vision','Vision','Year goal','Monthly project','Daily levers','Constraints'];
    main.innerHTML=`<section class="inner-page"><header class="page-title"><div><p class="folio">2027 / Life compass</p><h1>年度罗盘</h1><p>把六个答案放在一起，从今天的行动看回一年的方向。</p></div>${datePicker()}</header>
    <div class="compass-grid">${data.compass.map((q,i)=>{const source=q.id==='c5'?store.records.days[previousDay(date,-1)]?.e7:dayFields()[linkIds[q.id]];return `<section class="compass-item" id="field-${q.id}"><div class="sheet-meta"><span lang="en">${english[i]}</span><span>${scopeLabel(q.id)}</span></div><h2><label for="input-${q.id}">${esc(q.title)}</label></h2><p class="compass-prompt" id="prompt-${q.id}">${esc(q.prompt)}</p>${hintBlock(q.id==='c5'?'回看前一晚的行动安排':'回看这一天的晚间回答',source)}<textarea id="input-${q.id}" aria-describedby="prompt-${q.id}" placeholder="写下你的想法……"></textarea></section>`;}).join('')}</div>
    <div class="compass-foot"><span class="save-status" role="status">${esc(saveStatus)}</span><span>年度答案全年共用，月项目和每日行动按所选日期归档。</span></div></section>`;
    for(const q of data.compass){
      const el=$('#input-'+q.id);el.value=compassValue(q.id);
      el.oninput=()=>{const [scope,period]=compassPlace(q.id);store.write({scope,period,id:q.id,value:el.value});};
    }
    bindDate(d=>go('compass',d,target||''));
    if(target && data.compass.some(q=>q.id===target))requestAnimationFrame(()=>$('#input-'+target)?.focus());
  }
  function renderMethod(){
    main.innerHTML=`<section class="inner-page"><header class="page-title"><div><p class="folio" lang="en">2027 / Field guide</p><h1>方法手册</h1><p>选一天完整梳理自己的方向。之后每天重访一题，把变化记下来。</p></div></header>
    <div class="method-layout"><aside><h2>一天怎么做</h2>${stageNames.map(k=>`<a class="guide-step" href="${writeLink(k)}">${icon(stages[k].symbol,20)}<div><strong>${stages[k].short}</strong><span>${stages[k].tag}</span></div>${icon('arrow',14)}</a>`).join('')}<a class="guide-step" href="#compass">${icon('compass',20)}<div><strong>整理计划</strong><span>写下六项年度罗盘</span></div>${icon('arrow',14)}</a></aside>
    <div class="method-entries">${data.method.map((item,i)=>`<details ${i===0?'open':''}><summary><em>${pad(i+1)}</em>${esc(item.title)}<span>＋</span></summary><p>${esc(item.body)}</p></details>`).join('')}<p class="muted">本手记的问题与练习说明为原创编写。年度反思的设计受到 Dan Koe 的启发。<a href="https://letters.thedankoe.com/p/how-to-fix-your-entire-life-in-1" target="_blank" rel="noopener noreferrer">阅读他的文章 ↗</a></p></div></div></section>`;
  }
  function render(){
    if(!ready)return;
    const [raw,possibleDate,k,n]=location.hash.slice(1).split('/');
    const page=['journal','write','archive','method','compass'].includes(raw)?raw:'journal';
    date=inYear(possibleDate||'')?possibleDate:lastDate;
    lastDate=date;
    if(location.hash && !inYear(possibleDate||''))history.replaceState(null,'','#'+page+'/'+date);
    $$('.site-head nav a').forEach(a=>a.href='#'+a.dataset.nav+'/'+date);
    $$('.site-head nav a').forEach(a=>{if(a.dataset.nav===(page==='write'?'journal':page))a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');});
    main.className='page-'+page;
    if(page==='write'){
      const stage=stageNames.includes(k)?k:'morning';
      const i=Math.min(data[stage].length-1,Math.max(0,(Number.parseInt(n,10)||1)-1));
      renderWriter(stage,i);
    }else if(page==='compass')renderCompass(k);
    else if(page==='method')renderMethod();
    else if(page==='archive')window.renderArchive(main,{date,records:store.records,storageLabel:store.storageLabel,onImport:store.merge,notify:window.notify,openDay:d=>go('journal',d)});
    else renderHome();
    document.title=({journal:'每日手记',write:'书写手记',compass:'年度罗盘',archive:'年度轨迹',method:'方法手册'})[page]+' · Inner Atlas 2027';
    if(page==='write' && lastPage==='write') {
      const el=$('.writing-sheet');el.focus?.({preventScroll:true});
      if(el.getBoundingClientRect().top<10 || el.getBoundingClientRect().top>innerHeight*.65) el.scrollIntoView({block:'start'});
    } else {window.scrollTo(0,0);}
    lastPage=page;
    updateStorageNotice();
  }
  let storageNotice;
  function updateStorageNotice() {
    if (!store.warning) {
      storageNotice?.remove();
      storageNotice = null;
      return;
    }
    if (!storageNotice) {
      storageNotice = document.createElement('aside');
      storageNotice.className = 'practice-tip';
      storageNotice.setAttribute('role', 'status');
      main.before(storageNotice);
    }
    storageNotice.replaceChildren(document.createTextNode(store.warning));
    if (main.className !== 'page-archive') {
      const link = document.createElement('a');
      link.href = '#archive/' + date;
      link.textContent = '前往备份';
      storageNotice.append(link);
    }
  }
  document.addEventListener('save-state', e => {
    saveStatus = e.detail;
    $$('.save-status').forEach(el => { el.textContent = saveStatus; });
    updateStorageNotice();
  });
  window.addEventListener('hashchange',render);
  async function start(){
    try{await store.init();ready=true;render();}
    catch {
      const message = store.fileService ? '请确认本机手记服务正在运行，且「我的手记」文件夹可以读取。' : '请刷新页面，确认网站文件完整后重试。';
      main.innerHTML = '<div class="load-error"><h1>手记暂时无法打开</h1><p>' + message + '</p><button class="pill primary">重新读取</button></div>';
      main.querySelector('button').onclick = start;
    }
  }
  start();
})();
