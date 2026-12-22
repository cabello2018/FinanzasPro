// Intérprete de comandos de voz (o escritos) en castellano rioplatense.
// Es puro: recibe el texto y el contexto, devuelve qué hacer. No guarda nada por sí mismo.

export const norm=(s:string)=>s.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();

const MONTHS=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
const UNITS:Record<string,number>={cero:0,un:1,uno:1,una:1,dos:2,tres:3,cuatro:4,cinco:5,seis:6,siete:7,ocho:8,nueve:9,diez:10,once:11,doce:12,trece:13,catorce:14,quince:15,dieciseis:16,diecisiete:17,dieciocho:18,diecinueve:19,veinte:20,veintiun:21,veintiuno:21,veintiuna:21,veintidos:22,veintitres:23,veinticuatro:24,veinticinco:25,veintiseis:26,veintisiete:27,veintiocho:28,veintinueve:29,treinta:30,cuarenta:40,cincuenta:50,sesenta:60,setenta:70,ochenta:80,noventa:90,cien:100,ciento:100,doscientos:200,doscientas:200,trescientos:300,trescientas:300,cuatrocientos:400,cuatrocientas:400,quinientos:500,quinientas:500,seiscientos:600,seiscientas:600,setecientos:700,setecientas:700,ochocientos:800,ochocientas:800,novecientos:900,novecientas:900,medio:0.5};

// Un número escrito con cifras: 1.183.987,04 · 1183987,04 · 120 · 1,5 · 1183987.04
function digits(token:string):number|null{
 const t=token.replace(/^\$/,'');
 if(/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(t))return Number(t.replace(/\./g,'').replace(',','.'));
 if(/^\d+,\d+$/.test(t))return Number(t.replace(',','.'));
 if(/^\d+(\.\d{1,2})?$/.test(t))return Number(t);
 if(/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(t))return Number(t.replace(/,/g,''));
 return null;
}

const NUMBER_WORD=new Set([...Object.keys(UNITS),'mil','millon','millones','y','con','coma','pesos','peso','$','lucas','luca','palos','palo']);

// Lee un importe desde el principio de una lista de palabras. Devuelve centavos y cuántas palabras usó.
// Entiende "un millón ciento ochenta y tres mil novecientos ochenta y siete con cuatro", "120 mil", "1,5 millones", "50 lucas".
export function readAmount(words:string[]):{cents:number;used:number}|null{
 let total=0,current=0,used=0,any=false,decimals:number|null=null;
 for(let i=0;i<words.length;i++){
  const w=words[i];
  if(w==='$'&&!any){used=i+1;continue;}
  const d=digits(w);
  if(d!==null){current+=d;any=true;used=i+1;continue;}
  if(w in UNITS){current+=UNITS[w];any=true;used=i+1;continue;}
  if(w==='mil'||w==='lucas'||w==='luca'){total+=(current||1)*1000;current=0;any=true;used=i+1;continue;}
  if(w==='millon'||w==='millones'||w==='palos'||w==='palo'){total=(total+(current||1))*1000000;current=0;any=true;used=i+1;continue;}
  if(w==='y'&&any&&i+1<words.length&&(words[i+1] in UNITS||digits(words[i+1])!==null)){continue;}
  if((w==='con'||w==='coma')&&any&&i+1<words.length){
   const next=readAmount(words.slice(i+1,i+4));
   if(next&&next.cents%100===0&&next.cents/100<100){decimals=next.cents/100;used=i+1+next.used;}
   break;
  }
  if((w==='pesos'||w==='peso'||w==='$')&&any){used=i+1;continue;}
  break;
 }
 if(!any)return null;
 let cents=Math.round((total+current)*100);
 if(decimals!==null)cents=Math.floor(cents/100)*100+decimals;
 return {cents,used};
}

function distance(a:string,b:string){
 const dp=Array.from({length:a.length+1},(_,i)=>[i,...Array(b.length).fill(0)]);
 for(let j=1;j<=b.length;j++)dp[0][j]=j;
 for(let i=1;i<=a.length;i++)for(let j=1;j<=b.length;j++)dp[i][j]=Math.min(dp[i-1][j]+1,dp[i][j-1]+1,dp[i-1][j-1]+(a[i-1]===b[j-1]?0:1));
 return dp[a.length][b.length];
}

const STOP=new Set(['de','del','la','las','los','el','y','para','con','por','que','cuanto','cuanta','sueldo','neto','recibo','cobro','cobra','fue','es','le','a','en','mes','este','pasado','restar','resta','descontar','descuento','ajuste','nico','total','dinero','rendir','gasto','ingreso','hola','dame','decime','pasar','ir','ver','cual','cuales','sus','su','mi','me','tengo','queda','quedo','cargar','carga','poner','pone','porcentaje','por','ciento','empleado','empleados','aguinaldo','bono']);

// Busca qué personas cargadas se nombran en el texto. Tolera errores chicos del dictado ("albarrasin").
export function findPeople(text:string,people:string[]):string[]{
 const keep=(w:string)=>(w.length>=3||/^\d+$/.test(w))&&!STOP.has(w);
 const words=norm(text).split(/[^a-z0-9ñ]+/).filter(keep);
 const found:{p:string;at:number;hits:Set<string>}[]=[];
 for(const p of people){
  const parts=norm(p).split(/[^a-z0-9ñ]+/).filter(keep);
  let at=-1;const hits=new Set<string>();
  words.forEach((w,i)=>{const part=parts.find(part=>part===w||(/^\d+$/.test(w)&&/^\d+$/.test(part)&&Number(w)===Number(part))||(part.length>=5&&w.length>=4&&distance(part,w)<=(part.length>=8?2:1)));if(part){hits.add(part);if(at<0)at=i;}});
  if(at>=0)found.push({p,at,hits});
 }
 // Si las palabras que coinciden con una persona están todas incluidas en las de otra que coincide más
 // ("prueba" contra "prueba 03", "Jorge" contra "Jorge Zurita"), se queda la más precisa.
 const precise=found.filter(f=>!found.some(g=>g!==f&&g.hits.size>f.hits.size&&[...f.hits].every(h=>g.hits.has(h))));
 return precise.sort((a,b)=>a.at-b.at).map(f=>f.p);
}

const addMonths=(period:string,delta:number)=>{const [y,m]=period.split('-').map(Number);const d=new Date(y,m-1+delta,1);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');};

// Mes nombrado en el texto. "noviembre" es el último noviembre que no está en el futuro respecto de hoy.
export function findPeriod(text:string,today:string):string|null{
 const t=norm(text);
 if(/\bmes pasado\b|\bmes anterior\b/.test(t))return addMonths(today,-1);
 if(/\beste mes\b|\bmes actual\b/.test(t))return today;
 for(let i=0;i<12;i++){
  const m=t.match(new RegExp('\\b'+MONTHS[i]+'(?:\\s+(?:de\\s+|del\\s+)?(\\d{4}))?\\b'));
  if(!m)continue;
  const [ty,tm]=today.split('-').map(Number);
  const year=m[1]?Number(m[1]):(i+1>tm?ty-1:ty);
  return year+'-'+String(i+1).padStart(2,'0');
 }
 return null;
}

export type Command=
 |{type:'ask-nico';period:string}
 |{type:'ask-render';period:string}
 |{type:'ask-total';period:string}
 |{type:'ask-summary';period:string}
 |{type:'ask-employees';period:string;people:string[]}
 |{type:'ask-missing';period:string}
 |{type:'go';period:string}
 |{type:'set-receipt';period:string;person:string;kind:'Sueldo'|'Aguinaldo'|'Bono';net?:number;fixed?:number}
 |{type:'movement';period:string;kind:'Gastos'|'Ingresos';amount:number;name:string}
 |{type:'unknown';reason:string};

// Busca un importe después de alguna de las palabras clave ("neto 1.500.000", "restar 120 mil").
function amountAfter(words:string[],keys:string[]):number|undefined{
 for(let i=0;i<words.length;i++)if(keys.includes(words[i])){const a=readAmount(words.slice(i+1).filter(w=>w!=='de'&&w!=='en'));if(a)return a.cents;}
 return undefined;
}

export function parseCommand(text:string,ctx:{people:string[];period:string;today:string}):Command{
 // Palabras originales y normalizadas con la misma posición, para recuperar el concepto con tildes.
 const original=text.trim().split(/\s+/).filter(Boolean);
 const words=original.map(w=>norm(w).replace(/^[¿¡"'(]+|[?!.,;:"')]+$/g,''));
 const t=words.filter(Boolean).join(' ');
 if(!t)return {type:'unknown',reason:'No escuché nada.'};
 const named=findPeriod(t,ctx.today);
 const period=named??ctx.period;
 const people=findPeople(t,ctx.people);
 const asking=/\b(cuanto|cuanta|cual|cuales|que|quien|quienes|decime|dame|mostrame|ver)\b/.test(t)||text.includes('?');

 // Cambiar de mes: "pasar a noviembre", "ir al mes pasado".
 if(/^(pasar|pasa|pasame|ir|anda|cambiar|cambia|mostrar|abrir|abri)\b/.test(t)&&named&&!people.length)return {type:'go',period:named};

 // Movimientos: "gasto 50 mil nafta", "ingreso de 5 millones sueldos".
 const mv=words.findIndex(w=>/^(gasto|gastos|gaste|egreso|ingreso|ingresos|ingreso|entraron|entro|cobre)$/.test(w));
 if(mv>=0&&!asking){
  const kind=/^(ingreso|ingresos|entraron|entro|cobre)$/.test(words[mv])?'Ingresos':'Gastos';
  let start=mv+1;
  while(start<words.length&&['de','por','un','una'].includes(words[start])&&!(words[start] in UNITS&&readAmount(words.slice(start))?.cents))start++;
  const a=readAmount(words.slice(start));
  if(!a||a.cents<=0)return {type:'unknown',reason:'Decime el importe, por ejemplo: "gasto 50 mil nafta".'};
  let from=start+a.used;
  while(from<words.length&&['en','para','de','por','concepto','pesos'].includes(words[from]))from++;
  const name=original.slice(from).join(' ').replace(/[?!.,;:]+$/,'').trim();
  return {type:'movement',period,kind,amount:a.cents,name:name||(kind==='Gastos'?'Gasto por voz':'Ingreso por voz')};
 }

 // Cargar o cambiar el recibo de una persona: "Zurita neto 1.183.987 restar 120 mil".
 const kind:'Sueldo'|'Aguinaldo'|'Bono'=/\baguinaldo\b/.test(t)?'Aguinaldo':/\bbono\b/.test(t)?'Bono':'Sueldo';
 const net=amountAfter(words,['neto','sueldo','cobro','cobra','recibo','aguinaldo','bono']);
 const fixed=amountAfter(words,['restar','resta','restale','descontar','descontale','descuento','ajuste','sacale','saca']);
 // "bono de Juárez 200 mil": si se nombró aguinaldo o bono y el importe no va pegado, toma el primer importe que no sea lo que se resta.
 let netAmount=net;
 if(netAmount===undefined&&kind!=='Sueldo'){
  const restKeys=['restar','resta','restale','descontar','descontale','descuento','ajuste','sacale','saca'];
  for(let i=0;i<words.length;i++){
   if(restKeys.includes(words[i])){i++;while(i<words.length&&readAmount(words.slice(i))?.used)i+=readAmount(words.slice(i))!.used;continue;}
   const a=readAmount(words.slice(i));
   if(a&&a.cents>=100000){netAmount=a.cents;break;}
  }
 }
 if(!asking&&(netAmount!==undefined||fixed!==undefined)){
  if(people.length!==1)return {type:'unknown',reason:people.length?'Nombraste a más de una persona. Cargá de a una.':'No reconocí a ningún empleado cargado en el texto.'};
  return {type:'set-receipt',period,person:people[0],kind,...(netAmount!==undefined?{net:netAmount}:{}),...(fixed!==undefined?{fixed}:{})};
 }

 // Preguntas.
 if(people.length)return {type:'ask-employees',period,people};
 if(/\bnico\b|\bmi parte\b|\bpara mi\b|\bme queda\b|\bmi ganancia\b|\bgane\b/.test(t))return {type:'ask-nico',period};
 if(/\brendir\b|\brindo\b|\bdevolver\b/.test(t))return {type:'ask-render',period};
 if(/\bfalta|\bfaltan|\bsin recibo\b|\bpendiente/.test(t))return {type:'ask-missing',period};
 if(/\btotal\b|\bsueldos\b|\brecibos\b/.test(t))return {type:'ask-total',period};
 if(/\bresumen\b|\bcomo (vengo|voy|viene|va|fue|quedo)\b/.test(t)||(named&&asking))return {type:'ask-summary',period};
 return {type:'unknown',reason:'No entendí. Probá con: "¿Cuánto quedó para Nico este mes?" o "¿Cuál fue el sueldo de Zurita?".'};
}

export function monthName(period:string){const [y,m]=period.split('-').map(Number);return MONTHS[m-1]+' de '+y;}
