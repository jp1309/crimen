'use strict';
const $ = id => document.getElementById(id);
const fmt = (n,d=0) => Number.isFinite(n) ? n.toLocaleString('es-EC',{minimumFractionDigits:d,maximumFractionDigits:d}) : '—';
const pct = n => Number.isFinite(n) ? fmt(n,1)+' %' : '—';
const esc = value => String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clean = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const pretty = s => s && s!=='SIN_DATO' ? s.toLowerCase().replace(/_/g,' ').replace(/^./,c=>c.toUpperCase()) : 'Sin dato';
const months = ['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'];
const stamp = m => months[m%12]+' '+Math.floor(m/12);
const iso = m => Math.floor(m/12)+'-'+String(m%12+1).padStart(2,'0');
const monthId = s => +s.slice(0,4)*12 + +s.slice(5,7)-1;
const range = (a,b) => Array.from({length:b-a+1},(_,i)=>i+a);
const days=['Lunes','Martes','Miercoles','Jueves','Viernes','Sabado','Domingo'];
const ages=['Niño','Adolescente','Joven','Adulto','Adulto Mayor','Anciano',''];
const ageLabels=['0–11','12–17','18–29','30–49','50–64','65 y más','Sin dato'];
const fiveYears=[...range(0,18).map(n=>5*n+'–'+(5*n+4)),'95 y más','Sin dato'];
function ageBand(value){
    const age=Number(value);
    if(!String(value??'').trim() || !Number.isFinite(age) || age<0)return 'Sin dato';
    return fiveYears[Math.min(19,Math.floor(age/5))];
}
const hours=range(0,23).map(h=>String(h).padStart(2,'0'));
const labels={province:'Provincia',canton:'Cantón',ageBand:'Edad en grupos de 5 años',rango_edad:'Grupo de edad original',edad:'Edad en años',sexo:'Sexo',genero:'Género',arma:'Arma',tipo_arma:'Tipo de arma',hour:'Hora del día',dia_semana:'Día de la semana',tipo_muerte:'Tipo de muerte',area_hecho:'Área',lugar:'Lugar',presunta_motivacion:'Presunta motivación',nacionalidad:'Nacionalidad',etnia:'Etnia',estado_civil:'Estado civil',instruccion:'Instrucción',zona:'Zona',distrito:'Distrito'};
const charts={}, colors=['#097b70','#d18643','#6487a4','#9271a0'];
let raw, columns, shapes, pop, first, last, start, end, matching, current, prior, period, eligible;
let page='home', filters={}, level='canton', metric='cases', sortKey='cases', ascending=false;
let compareLevel='province', compareMode='cases', mapMode='cases', map, layers;
const territories=[];
const point = r => r.coordenada_x!=='' && r.coordenada_y!=='' && Math.abs(+r.coordenada_y)<=90 && Math.abs(+r.coordenada_x)<=180 && (+r.coordenada_y!==0 || +r.coordenada_x!==0);
function display(key,v){
    if(key==='ageBand') return v;
    if(key==='rango_edad') return ageLabels[ages.indexOf(v)] || pretty(v);
    if(key==='edad') return v ? String(+v) : 'Sin dato';
    if(key==='hour') return v ? v+':00' : 'Sin dato';
    if(key==='dia_semana') return ({Miercoles:'Miércoles',Sabado:'Sábado'})[v]||v;
    return ['province','canton'].includes(key) ? v : pretty(v);
}
async function read(file){
    const response=await fetch(file);
    if(!response.ok) throw Error(file+' '+response.status);
    return file.endsWith('.csv') ? response.text() : response.json();
}
async function init(){
    const [csv,geo,source]=await Promise.all(['homicidios_clean.csv','data/cantones.geojson','data/poblacion_cantonal.json'].map(read));
    shapes=geo; pop=source;
    // Los códigos son únicos. Algunos cantones de provincias distintas se llaman igual.
    const codes=new Map();
    const names=count(shapes.features.map(f=>f.properties),'name');
    for(const {properties:p} of shapes.features){
        const canton=names.get(p.name)>1?p.name+' ('+p.province+')':p.name;
        const item={code:p.code,province:p.province,canton};
        territories.push(item);codes.set(p.code,item);
    }
    const result=Papa.parse(csv,{header:true,skipEmptyLines:true});
    if(result.errors.length || !result.data.length) throw Error('CSV incompleto');
    columns=result.meta.fields;
    raw=result.data.map(r=>{
        const t=codes.get(+r.codigo_canton);
        r.ageBand=ageBand(r.edad);
        return Object.assign(r,{sourceCanton:r.canton,m:+r.anio*12 + +r.mes-1,province:t?.province||r.provincia,canton:t?.canton||r.canton,hour:/^\d\d:/.test(r.hora_infraccion)?r.hora_infraccion.slice(0,2):''});
    });
    first=raw.reduce((a,r)=>Math.min(a,r.m),Infinity);
    last=raw.reduce((a,r)=>Math.max(a,r.m),0);
    for(const id of ['from','to']){ $(id).min=iso(first);$(id).max=iso(last); }
    $('cut').textContent='Datos de '+stamp(first)+' a '+stamp(last)+' · Ministerio del Interior';
    document.querySelector('[data-range="year"]').textContent='Ene – '+stamp(last);
    setup();$('ready').hidden=false;$('reset').disabled=$('filters').disabled=$('export').disabled=false;
    preset('year');
}
function switches(id,options,value,callback){
    const div=$(id);
    div.replaceChildren();
    for(const [key,text] of Object.entries(options)){
        const button=document.createElement('button');
        button.textContent=text;button.setAttribute('aria-pressed',key===value);
        button.onclick=()=>{switches(id,options,key,callback);callback(key)};
        div.append(button);
    }
}
function optionsFor(k,values){
    if(k==='ageBand') return fiveYears;
    if(k==='rango_edad') return ages;
    if(k==='dia_semana') return days;
    if(k==='hour') return [...hours,''];
    return [...new Set(values.map(r=>r[k]))].sort((a,b)=>a.localeCompare(b,'es',{numeric:true}));
}
function facets(){
    $('facets').innerHTML=Object.entries(labels).map(([k,title])=>{
        const values=optionsFor(k,['province','canton'].includes(k)?territories:raw);
        return '<details><summary>'+title+' <small></small></summary>'+(values.length>15?'<input type="search" placeholder="Buscar" aria-label="Buscar en '+title+'">':'')+
            '<div class="options">'+values.map(v=>'<label><input type="checkbox" name="'+k+'" value="'+esc(v)+'">'+esc(display(k,v))+'</label>').join('')+'</div></details>';
    }).join('');
    function sync(){
        const provinces=[...$('facets').querySelectorAll('[name=province]:checked')].map(el=>el.value);
        const allowed=new Set(territories.filter(t=>!provinces.length||provinces.includes(t.province)).map(t=>t.canton));
        for(const detail of $('facets').children){
            const q=clean(detail.querySelector('[type=search]')?.value||'');
            let n=0;
            for(const label of detail.querySelectorAll('label')){
                const box=label.firstChild;
                const valid=box.name!=='canton'||allowed.has(box.value);
                if(!valid)box.checked=false;
                label.hidden=!valid||!clean(label.textContent).includes(q);
                if(box.checked)n++;
            }
            detail.querySelector('small').textContent=n?'('+n+')':'';
        }
    }
    $('facets').oninput=sync;
    $('fields').onreset=()=>setTimeout(sync);
    $('filters').onclick=()=>{
        for(const input of $('facets').querySelectorAll('input')){
            if(input.type==='checkbox')input.checked=!!filters[input.name]?.has(input.value);
            else input.value='';
        }
        sync();$('drawer').showModal();
    };
    $('close').onclick=()=>$('drawer').close();
    $('fields').onsubmit=e=>{
        e.preventDefault();filters={};
        for(const [k,v] of new FormData(e.target)) (filters[k]??=new Set()).add(v);
        $('drawer').close();update();
    };
}
function setup(){
    facets();
    document.querySelectorAll('[data-page]').forEach(b=>b.onclick=()=>navigate(b.dataset.page));
    document.querySelectorAll('[data-range]').forEach(b=>b.onclick=()=>preset(b.dataset.range));
    $('reset').onclick=()=>{filters={};$('search').value='';preset('year')};
    for(const id of ['from','to']) $(id).onchange=()=>{
        const el=$(id);
        if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(el.value)||el.value<iso(first)||el.value>iso(last)||!el.validity.valid){
            el.value=iso(id==='from'?start:end);return;
        }
        if($('from').value>$('to').value) $(id==='from'?'to':'from').value=el.value;
        update();
    };
    $('alertLevel').onchange=alerts;
    $('full').onclick=()=>{level='canton';sortKey=metric;ascending=false;$('search').value='';navigate('geo')};
    $('search').oninput=ranking;
    $('a').onchange=$('b').onchange=compare;
    $('mainland').onclick=()=>map.fitBounds([[-5.1,-81.2],[1.6,-75.1]]);
    $('islands').onclick=()=>map.fitBounds([[-1.6,-92.1],[1.8,-89]]);
    $('heatOpacity').oninput=()=>{
        const value=$('heatOpacity').valueAsNumber;
        $('map').style.setProperty('--heat-opacity',value/100);
        $('heatValue').value=value+' %';
    };
    $('heatOpacity').oninput();
    $('export').onclick=excel;
    document.addEventListener('click',e=>{
        const id=e.target.dataset.png;
        if(id)downloadChart(id);
    });
}
function navigate(next){
    page=next;render();
}
function preset(value){
    $('from').value=iso(Math.max(first,value==='all'?first:value==='year'?last-last%12:last-Number(value)+1));
    $('to').value=iso(last);update();
}
function update(){
    start=monthId($('from').value);end=monthId($('to').value);
    period=start===end?stamp(start):stamp(start)+' – '+stamp(end);
    const pairs=Object.entries(filters);
    const selected=r=>pairs.every(([k,set])=>set.has(r[k]));
    eligible=territories.filter(t=>['province','canton'].every(k=>!filters[k]||filters[k].has(t[k])));
    matching=raw.filter(selected);
    current=matching.filter(r=>r.m>=start&&r.m<=end);
    prior=start-12<first?null:matching.filter(r=>r.m>=start-12&&r.m<=end-12);
    $('selection').textContent=[period,...pairs.map(([k,v])=>labels[k]+' · '+[...v].map(x=>display(k,x)).join(', '))].join('   /   ');
    $('selection').hidden=!pairs.length;
    $('filters').textContent=pairs.length?'Filtros ('+pairs.length+')':'Filtros';
    const unknown=current.filter(r=>!pop.population[+r.codigo_canton]).length;
    $('notice').textContent=!current.length?'Sin registros para estos filtros. Cambia el período o restablece la selección.':
        unknown?fmt(unknown)+' registros sin población cantonal disponible. Revisa la cobertura antes de comparar tasas.':'';
    $('export').disabled=!current.length;
    stats();render();
}
function render(){
    for(const b of document.querySelectorAll('[data-page]')){
        const active=page===b.dataset.page;
        b.setAttribute('aria-pressed',active);$(b.dataset.page).hidden=!active;
    }
    for(const chart of Object.values(charts))chart.destroy();
    if(map && page!=='maps')clearLayers();
    ({home,profile,geo,compare:compareSetup,maps})[page]();
}
function count(rows,key){
    const result=new Map();
    for(const r of rows)result.set(r[key],(result.get(r[key])||0)+1);
    return result;
}
// Media de la población de cada mes, incluidos los meses con cero registros.
function population(code,a=start,b=end){
    let sum=0;
    for(let y=Math.floor(a/12);y<=Math.floor(b/12);y++){
        const n=pop.population[code]?.[y-pop.firstYear];
        if(!n)return NaN;
        sum+=n*(Math.min(b,y*12+11)-Math.max(a,y*12)+1);
    }
    return sum/(b-a+1);
}
function territoryRows(key){
    const now=count(current,'codigo_canton'),before=count(prior||[],'codigo_canton'), groups=new Map();
    for(const t of eligible){
        const name=t[key],code=String(t.code);
        if(!groups.has(name))groups.set(name,{name,province:key==='canton'?t.province:'',cases:0,base:0,previous:0,codes:[]});
        const g=groups.get(name);
        g.cases+=now.get(code)||0;g.previous+=before.get(code)||0;
        g.base+=population(code);g.codes.push(t.code);
    }
    return [...groups.values()].map(g=>({...g,rate:g.cases*100000/g.base,diff:prior?g.cases-g.previous:NaN}));
}
function card(title,value,note,style=''){
    return '<article>'+title+'<strong class="'+style+'">'+value+'</strong><small>'+note+'</small></article>';
}
const located=()=>current.filter(point);
function stats(){
    const n=current.length,prev=prior?.length,delta=n-prev, valid=located().length;
    const residents=eligible.reduce((s,t)=>s+population(t.code),0);
    $('stats').innerHTML=card('Homicidios registrados',fmt(n),prior?fmt(prev)+' un año antes':'Sin período previo completo')+
        card('Variación interanual',prev?pct(delta*100/prev):'—',prior?fmt(Math.abs(delta))+' casos '+(delta<0?'menos':delta>0?'más':'de diferencia'):'Sin período comparable',delta>0?'positive':'negative')+
        card('Tasa por 100 mil',fmt(n*100000/residents,2),'Sin anualizar · Población total del territorio')+
        card('Con coordenadas',pct(valid*100/n),fmt(n-valid)+' sin ubicación precisa');
}

const metrics={cases:'Casos',rate:'Tasa por 100 mil'},levels={province:'Provincias',canton:'Cantones'};
function graph(id,names,series,{horizontal=false,line=false,stacked=false,pyramid=false,precision=0,unit='Casos'}={}){
    charts[id]?.destroy();
    const datasets=series.map(([label,data,color],i)=>({
        label,data,backgroundColor:color||colors[i],borderColor:color||colors[i],borderRadius:3,
        pointRadius:names.length>36?0:3,pointHitRadius:8,borderWidth:line?2:0,maxBarThickness:32
    }));
    const numeric={beginAtZero:true,stacked,ticks:{precision,callback:n=>fmt(pyramid?Math.abs(n):n,precision)},grid:{color:'#e7edeb'}};
    if(pyramid){
        const peak=Math.max(1,...names.map((_,i)=>Math.max(-series[0][1][i],series[1][1][i]+series[2][1][i])));
        const step=10**Math.max(0,Math.floor(Math.log10(peak))-1);
        numeric.max=peak===1?1:Math.ceil(peak/(2*step))*2*step;
        numeric.min=-numeric.max;
        Object.assign(numeric.ticks,{count:peak===1?3:5,autoSkip:false,maxRotation:0,font:{size:10}});
    }
    const category={stacked,grid:{display:false},ticks:{autoSkip:!horizontal,maxRotation:30,font:{size:11},
        callback:function(v){const s=this.getLabelForValue(v);return s.length>21?s.slice(0,19)+'…':s}}};
    charts[id]=new Chart($(id),{type:line?'line':'bar',data:{labels:names,datasets},options:{
        responsive:true,maintainAspectRatio:false,animation:false,indexAxis:horizontal?'y':'x',
        interaction:{mode:'index',intersect:false,axis:horizontal?'y':'x'},
        scales:horizontal?{x:numeric,y:category}:{x:category,y:numeric},
        plugins:{legend:{display:series.length>1,position:'bottom',labels:{boxWidth:11}},
            tooltip:{callbacks:{label:item=>item.dataset.label+' · '+fmt(pyramid?Math.abs(item.raw):item.raw,precision)}},
            title:{display:unit!=='Casos',text:unit,align:'start'}}
    }});
}
function save(blob,name){
    const link=document.createElement('a');link.download=name;link.href=URL.createObjectURL(blob);link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
}
function downloadChart(id){
    const canvas=$(id),out=document.createElement('canvas');
    out.width=canvas.width+56;out.height=canvas.height+115;
    const ctx=out.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,out.width,out.height);
    ctx.fillStyle='#142f38';ctx.font='bold 17px sans-serif';
    ctx.fillText(canvas.closest('article').querySelector('h2').textContent,25,27,out.width-50);
    ctx.font='13px sans-serif';ctx.fillText($('selection').textContent,25,52,out.width-50);
    ctx.drawImage(canvas,28,64);ctx.fillText('Ecuador · Ministerio del Interior / INEC',25,out.height-17,out.width-50);
    out.toBlob(blob=>save(blob,id+'-'+iso(start)+'-'+iso(end)+'.png'));
}
function home(){
    const monthsInRange=range(start,end), totals=count(matching,'m');
    const values=monthsInRange.map(m=>totals.get(m)||0);
    const series=[['Selección',values,colors[0]]];
    if(prior)series.unshift(['Un año antes',monthsInRange.map(m=>totals.get(m-12)||0),'#b3c7c9']);
    $('comparison').textContent=prior?'Cada mes frente al mismo mes del año anterior.':'Sin datos completos para el período anterior.';
    graph('monthly',monthsInRange.map(stamp),series);
    $('monthInfo').textContent=stamp(end)+' · '+fmt(values.at(-1))+' casos'+(prior?' frente a '+fmt(series[0][1].at(-1))+' en '+stamp(end-12):'');
    const moving=monthsInRange.map(m=>m-11<first?null:range(m-11,m).reduce((s,x)=>s+(totals.get(x)||0),0));
    graph('rolling',monthsInRange.map(stamp),[['Acumulado móvil',moving]],{line:true});
    $('rollInfo').textContent=moving.at(-1)===null?'Se requieren 12 meses completos.':stamp(end-11)+' – '+stamp(end)+' · '+fmt(moving.at(-1))+' casos';
    switches('topMode',metrics,metric,v=>{metric=v;leaders()});leaders();alerts();
}
function leaders(){
    const t=territoryRows('canton').filter(t=>t.cases&&Number.isFinite(t[metric])).sort((a,b)=>b[metric]-a[metric]||b.cases-a.cases).slice(0,5);
    $('unit').textContent=metric==='rate'?'Por 100.000 habitantes · Sin anualizar':'Homicidios registrados';
    $('leaders').innerHTML=t.map(r=>'<div class="item"><div class="row"><span>'+esc(r.name)+(metric==='rate'?' <small>· '+fmt(r.cases)+' casos</small>':'')+'</span><b>'+fmt(r[metric],metric==='rate'?2:0)+'</b></div><i style="width:'+r[metric]*100/t[0][metric]+'%"></i></div>').join('')||'Sin casos';
}
function alerts(){
    $('alertNote').textContent='Aumentos de al menos 20 % y 5 casos frente al mismo período del año anterior. Base mínima de 10 casos. Criterio descriptivo.';
    const t=territoryRows($('alertLevel').value).filter(r=>r.previous>=10&&r.diff>=5&&r.diff>=r.previous*.2).sort((a,b)=>b.diff-a.diff);
    $('alerts').innerHTML=!prior?'Sin período previo completo.':t.map(r=>'<div class="item row"><span>'+esc(r.name)+' <small>'+fmt(r.previous)+' → '+fmt(r.cases)+'</small></span><b class="positive">+'+fmt(r.diff)+' · +'+pct(r.diff*100/r.previous)+'</b></div>').join('')||'<p>Ningún territorio cumple ambos umbrales.</p>';
}
function profile(){
    const specs={pyramid:'Edad por sexo',hour:'Hora del día',arma:'Armas',tipo_arma:'Tipos de arma',genero:'Género',sexo:'Sexo',dia_semana:'Día de la semana',tipo_muerte:'Tipo de muerte',area_hecho:'Área del hecho',lugar:'Lugar',presunta_motivacion:'Presunta motivación',nacionalidad:'Nacionalidad'};
    $('profiles').innerHTML=Object.entries(specs).map(([k,title])=>'<article><div class="row"><h2>'+title+'</h2><button data-png="'+k+'">↓ PNG</button></div><p id="note-'+k+'"></p><div class="plot"><canvas id="'+k+'"></canvas></div></article>').join('');
    const bins=[...fiveYears.slice(0,-1).reverse(),'Sin dato'];
    const bySex=['HOMBRE','MUJER','DESCONOCIDO'].map((s,i)=>{
        const c=count(current.filter(r=>r.sexo===s),'ageBand');
        return [pretty(s),bins.map(v=>(c.get(v)||0)*(i===0?-1:1))];
    });
    $('note-pyramid').textContent='Grupos de 5 años · Hombres a la izquierda, mujeres y sexo desconocido a la derecha. Sin dato indica edad desconocida.';
    graph('pyramid',bins,bySex,{horizontal:true,stacked:true,pyramid:true});
    for(const k of Object.keys(specs).slice(1)){
        const c=count(current,k);
        const keys=k==='hour'?hours:k==='dia_semana'?days:[...c.keys()].sort((a,b)=>c.get(b)-c.get(a)).slice(0,10);
        const top=keys.reduce((a,b)=>(c.get(a)||0)>=(c.get(b)||0)?a:b,keys[0]);
        $('note-'+k).textContent=(k==='hour'?fmt(c.get('')||0)+' sin hora · ':c.size>10?'10 más frecuentes · ':'')+(c.get(top)?display(k,top)+' · '+fmt(c.get(top))+' casos · '+pct(c.get(top)*100/current.length):'Sin registros');
        graph(k,keys.map(v=>display(k,v)),[['Casos',keys.map(v=>c.get(v)||0)]],{horizontal:k!=='hour'});
    }
}
function geo(){
    switches('level',levels,level,v=>{level=v;$('search').value='';ranking()});
    switches('rankMode',metrics,metric,v=>{metric=sortKey=v;ascending=false;ranking()});
    sortKey=metric;ascending=false;ranking();
}
function ranking(){
    const q=clean($('search').value.trim());
    const all=territoryRows(level);
    all.filter(r=>Number.isFinite(r[metric])&&r.cases).sort((a,b)=>b[metric]-a[metric]||b.cases-a.cases)
        .forEach((r,i)=>r.position=i+1);
    const rows=all.filter(r=>clean(r.name+' '+r.province).includes(q));
    const ranked=rows.filter(r=>r.position).sort((a,b)=>a.position-b.position);
    const top=ranked.slice(0,15);
    $('rankNote').textContent=top.length?'Primeros '+top.length+' de '+ranked.length+' territorios con casos · '+metrics[metric]+' · '+period+(q?' · La búsqueda conserva el puesto original.':''):'Sin casos para mostrar';
    graph('rankPlot',top.map(r=>r.name),[[metrics[metric],top.map(r=>r[metric])]],{horizontal:true,precision:metric==='rate'?2:0,unit:metrics[metric]});
    const fields={position:'#',name:levels[level],cases:'Casos',base:'Población',rate:'Tasa',diff:'Cambio'};
    rows.sort((a,b)=>{
        const x=a[sortKey],y=b[sortKey];
        if(sortKey==='name')return x.localeCompare(y,'es')*(ascending?1:-1);
        if(!Number.isFinite(x)||!Number.isFinite(y))return Number(Number.isFinite(y))-Number(Number.isFinite(x));
        return (x-y)*(ascending?1:-1)||b.cases-a.cases;
    });
    $('ranking').innerHTML='<table><thead><tr>'+Object.entries(fields).map(([k,v])=>'<th><button data-sort="'+k+'">'+v+(k===sortKey?ascending?' ↑':' ↓':'')+'</button></th>').join('')+'</tr></thead><tbody>'+
        rows.map(r=>'<tr><td>'+(r.position||'—')+'</td><td>'+esc(r.name)+'<small>'+esc(r.province)+'</small></td><td>'+fmt(r.cases)+'</td><td>'+fmt(r.base)+'</td><td>'+fmt(r.rate,2)+'</td><td>'+(r.diff>0?'+':'')+fmt(r.diff)+'</td></tr>').join('')+'</tbody></table>';
    $('ranking').querySelectorAll('button').forEach(b=>b.onclick=()=>{
        const k=b.dataset.sort;ascending=k===sortKey?!ascending:['position','name'].includes(k);sortKey=k;ranking();
    });
}
let comparisonRows;
function compareSetup(){
    switches('compareLevel',levels,compareLevel,v=>{compareLevel=v;compareSetup()});
    switches('compareMode',metrics,compareMode,v=>{compareMode=v;compare()});
    comparisonRows=territoryRows(compareLevel).sort((a,b)=>b.cases-a.cases);
    const names=comparisonRows.map(r=>r.name).sort((a,b)=>a.localeCompare(b,'es'));
    const old=[$('a').value,$('b').value];
    for(const [i,id] of ['a','b'].entries()){
        const s=$(id);s.replaceChildren(...names.map(n=>new Option(n,n)));
        s.value=names.includes(old[i])?old[i]:comparisonRows[i]?.name||'';
    }
    if($('a').value===$('b').value)$('b').value=names.find(n=>n!==$('a').value)||'';
    compare();
}
function compare(){
    const pair=['a','b'].map(id=>comparisonRows.find(r=>r.name===$(id).value));
    const valid=pair.every(Boolean)&&pair[0]!==pair[1];
    $('comparisonPlot').parentElement.hidden=!valid;
    document.querySelector('[data-png="comparisonPlot"]').disabled=!valid;
    if(!valid){$('duo').textContent='Elige dos territorios distintos. Si solo hay uno, amplía los filtros.';return}
    $('duo').innerHTML=pair.map((r,i)=>'<div style="border-top:4px solid '+colors[i]+'">'+esc(r.name)+'<strong>'+fmt(r[compareMode],compareMode==='rate'?2:0)+'</strong><small>'+metrics[compareMode]+' · '+fmt(r.base)+' habitantes · '+fmt(r.cases)+' casos</small></div>').join('');
    const ms=range(start,end);
    const series=pair.map(r=>{
        const monthly=count(current.filter(t=>t[compareLevel]===r.name),'m');
        return [r.name,ms.map(m=>{
            const n=monthly.get(m)||0;
            return compareMode==='cases'?n:n*100000/r.codes.reduce((s,c)=>s+population(c,m,m),0);
        })];
    });
    graph('comparisonPlot',ms.map(stamp),series,{line:true,precision:compareMode==='rate'?2:0,unit:metrics[compareMode]+' por mes'});
}

function clearLayers(){
    map.closePopup();
    $('heatPoints').onchange=null;
    layers?.clearLayers();
}
function maps(){
    switches('mapMode',{cases:'Casos por cantón',rate:'Tasa por 100 mil',heat:'Mapa de calor'},mapMode,v=>{mapMode=v;maps()});
    if(!window.L){$('mapNote').textContent='No se pudo cargar Leaflet. Recarga la página.';return}
    if(!map){
        map=L.map('map',{preferCanvas:true,zoomSnap:.25,zoomAnimation:false}).setView([-1.8,-78.3],6);
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).addTo(map);
        layers=L.layerGroup().addTo(map);
    }
    map.invalidateSize();clearLayers();
    const heat=mapMode==='heat', rate=mapMode==='rate';
    $('heatControls').hidden=!heat;
    const note=$('mapNote'), legend=$('legend');
    note.className='';legend.replaceChildren();
    const bounds=L.latLngBounds();
    const onlyIslands=eligible.length&&eligible.every(t=>Math.floor(t.code/100)===20);
    if(heat){
        const valid=located(),missing=current.length-valid.length;
        note.className=missing?'warning':'';
        note.textContent=current.length?(missing?'Cobertura parcial · ':'')+fmt(valid.length)+' de '+fmt(current.length)+' con coordenadas ('+pct(valid.length*100/current.length)+'). '+fmt(missing)+' sin ubicación precisa. Los mapas cantonales incluyen estos casos.':'Sin puntos para estos filtros.';
        const coords=valid.map(r=>[+r.coordenada_y,+r.coordenada_x]);
        if(coords.length&&L.heatLayer)L.heatLayer(coords,{
            radius:15,blur:18,maxZoom:10,
            gradient:{0.2:'#539ac0',0.45:'#48b9a2',0.65:'#f4cf64',0.85:'#ef8338',1:'#c73028'}
        }).addTo(layers);
        else if(coords.length)note.textContent+=' Calor no disponible. Se muestran puntos.';
        coords.forEach(coord=>{if(onlyIslands||coord[1]>-85)bounds.extend(coord)});
        $('heatOpacity').disabled=!L.heatLayer||!coords.length;
        const toggle=$('heatPoints');
        toggle.disabled=!L.heatLayer||!coords.length;
        if(!L.heatLayer)toggle.checked=true;
        let markers;
        toggle.onchange=()=>{
            if(!toggle.checked){
                if(markers)layers.removeLayer(markers);
                return;
            }
            if(!markers)markers=L.layerGroup(valid.map((r,i)=>
                L.circleMarker(coords[i],{radius:3,weight:1,color:'#783229',opacity:.65,fillOpacity:.35}).bindPopup(()=>
                    '<strong>'+esc(r.canton)+'</strong><br>'+esc(r.fecha_infraccion)+' · '+esc(r.hour?r.hora_infraccion.slice(0,5):'Sin hora')+'<br>'+esc(pretty(r.arma))+' · '+esc(pretty(r.sexo))+' · '+(r.edad?esc(+r.edad)+' años':'Sin edad'))
            ));
            layers.addLayer(markers);
        };
        toggle.onchange();
    }else{
        const byCode=new Map(territoryRows('canton').map(r=>[r.codes[0],r]));
        const breaks=rate?[0,Number.MIN_VALUE,5,10,25,50]:[0,1,5,20,50,100];
        const names=rate?['0','>0 a <5','5 a <10','10 a <25','25 a <50','50+']:['0','1–4','5–19','20–49','50–99','100+'];
        const palette=['#e1e8e6','#a7dfd5','#55b9ad','#16857f','#0e595d','#082e3a'];
        legend.innerHTML=names.map((s,i)=>'<span><i style="background:'+palette[i]+'"></i>'+esc(s)+'</span>').join('');
        const included=[...byCode.values()].reduce((s,r)=>s+r.cases,0);
        note.textContent=fmt(included)+' de '+fmt(current.length)+' registros por cantón, incluidos los que no tienen coordenadas. '+(rate?'Tasa acumulada por cada 100.000 habitantes.':'Conteo de homicidios.');
        L.geoJSON(shapes,{filter:f=>byCode.has(f.properties.code),style:f=>{
            const val=byCode.get(f.properties.code)[mapMode];
            return {color:'#486568',weight:.8,fillOpacity:.85,fillColor:palette[breaks.filter(x=>val>=x).length-1]||'#868686'};
        },onEachFeature(f,layer){
            const r=byCode.get(f.properties.code);
            if(onlyIslands||Math.floor(f.properties.code/100)!==20)bounds.extend(layer.getBounds());
            const label='<b>'+esc(r.name)+' · '+esc(r.province)+'</b><br>'+fmt(r.cases)+' casos · '+fmt(r.base)+' habitantes<br>'+fmt(r.rate,2)+' por 100.000 habitantes';
            layer.bindTooltip(label,{sticky:true}).bindPopup(label);
        }}).addTo(layers);
    }
    if(bounds.isValid())map.fitBounds(bounds,{padding:[18,18],maxZoom:12,animate:false});
    else $('mainland').click();
}
async function excel(){
    const button=$('export'), records=current, context=$('selection').textContent, filename='homicidios-'+iso(start)+'-'+iso(end)+'.xlsx';
    button.disabled=true;button.textContent='Preparando…';
    try{
        const worker=new Worker('observatorio-excel.js');
        try{
            const bytes=await new Promise((resolve,reject)=>{
                worker.onmessage=e=>resolve(e.data);worker.onerror=reject;
                worker.postMessage({records,columns,context});
            });
            save(new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),filename);
        }finally{worker.terminate()}
    }catch(e){console.error(e);alert('No se pudo generar el Excel. Comprueba la conexión y vuelve a intentarlo.')}
    finally{button.disabled=!current.length;button.textContent='↓ Excel'}
}
init().catch(error=>{console.error(error);$('cut').textContent='No se pudo cargar el tablero completo. Recarga la página o consulta la versión original.'});
