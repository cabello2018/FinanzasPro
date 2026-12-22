// Detección automática de mes y tipo de recibo a partir del texto leído (PDF u OCR).
// Si no hay certeza devuelve vacío y el recibo queda para revisar a mano.

const MONTHS=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
const SHORT=['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
const norm=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const pad=(m:number)=>String(m).padStart(2,'0');
const year4=(y:string)=>y.length===2?2000+Number(y):Number(y);
const valid=(y:number,m:number)=>y>=2000&&y<=2100&&m>=1&&m<=12;
const currentMonth=()=>{const d=new Date();return d.getFullYear()+'-'+pad(d.getMonth()+1);};

// Fechas que no son el período liquidado (pago, depósito, ingreso, nacimiento…).
const OTHER_DATE=/fecha\s+de\s+(pago|deposito|ingreso|alta|nacimiento|emision)|\bdeposit|\bingreso\b|nacimiento|antiguedad|ultimo\s+deposito|f\.\s*pago|fecha\s+pago|vencimiento/;
const LABEL=/p[a-z]{1,3}r[a-z]{0,2}[io]?[a-z]?o\s+liq|per[i]?odo|\bmes\b|liquid|correspond|haberes\s+de|remuneracion(es)?\s+de|abonado|\bsac\b|aguinaldo|semestre/;

function distance(a:string,b:string){const d=Array.from({length:a.length+1},(_,i)=>[i,...Array(b.length).fill(0)]);for(let j=1;j<=b.length;j++)d[0][j]=j;for(let i=1;i<=a.length;i++)for(let j=1;j<=b.length;j++)d[i][j]=Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+(a[i-1]===b[j-1]?0:1));return d[a.length][b.length];}
// Mes escrito, tolerando errores de lectura en meses largos ("nowienbre" = noviembre). Los cortos (mayo, junio, julio) tienen que estar bien.
function monthIndex(word:string){let i=MONTHS.indexOf(word);if(i<0)i=SHORT.indexOf(word);if(i<0&&word==='setiembre')i=8;if(i>=0||word.length<6)return i;let best=-1,bestD=4;MONTHS.forEach((m,k)=>{if(m.length<6)return;const d=distance(word,m);if(d<bestD&&d<=(m.length>=9?3:m.length>=8?2:1)){best=k;bestD=d;}});return best;}
// Año ilegible ("207%", "20Z6"): el último año en que ese mes no está en el futuro.
function guessYear(month:number,today:string){const [ty,tm]=today.split('-').map(Number);return month>tm?ty-1:ty;}

function periodsIn(line:string,today:string,onlyNames=false):string[]{
 const found:string[]=[];
 const l=norm(line);
 // Aguinaldo por semestre: "SAC 2° semestre 2026", "primer semestre 2026".
 for(const m of l.matchAll(/\b(1|2|primer|segundo|1er|2do)\s*(?:°|º|o)?\s*semestre\s*(?:de\s*|del\s*)?(\d{4})\b/g)){
  const first=/^(1|primer|1er)$/.test(m[1]);const y=Number(m[2]);
  if(valid(y,1))found.push(y+'-'+(first?'06':'12'));
 }
 // "diciembre 2026", "diciembre de 2026", "dic-2026", "dic/26".
 for(const m of l.matchAll(/\b([a-z]{3,10})\.?\s*(?:de\s+|del\s+|[-/]\s*)?(?:(\d{4}|\d{2})(\S*))?/g)){
  const i=monthIndex(m[1]);if(i<0)continue;
  // un año lejano a hoy ("2005" en vez de "2026") es casi siempre un error de lectura
  if(m[2]&&!m[3]){const y=year4(m[2]),ty=Number(today.slice(0,4));if(valid(y,i+1)&&Math.abs(y-ty)<=1){found.push(y+'-'+pad(i+1));continue;}if(valid(y,i+1)&&LABEL.test(l)){found.push(guessYear(i+1,today)+'-'+pad(i+1));continue;}}
  // mes claro pero año mal leído ("noviembre 207%") o sin año: se deduce
  if((m[2]&&/^20/.test(m[2]))||(!m[2]&&LABEL.test(l)))found.push(guessYear(i+1,today)+'-'+pad(i+1));
 }
 if(onlyNames)return found;
 // "12/2026", "12-2026", "2026-12", "12/26" (sin día delante: "05/12/2026" es una fecha, no un período).
 for(const m of l.matchAll(/(?<![\d/.-])(\d{1,2})\s*[/.-]\s*(\d{4})(?![\d/.-])/g)){const mm=Number(m[1]),y=Number(m[2]);if(valid(y,mm))found.push(y+'-'+pad(mm));}
 for(const m of l.matchAll(/(?<![\d/.-])(\d{4})\s*[/.-]\s*(\d{1,2})(?![\d/.-])/g)){const y=Number(m[1]),mm=Number(m[2]);if(valid(y,mm))found.push(y+'-'+pad(mm));}
 for(const m of l.matchAll(/(?:per[i]?odo|mes|liquidacion)\s*[:.-]?\s*(\d{1,2})\s*[/-]\s*(\d{2})(?![\d/.-])/g)){const y=year4(m[2]),mm=Number(m[1]);if(valid(y,mm))found.push(y+'-'+pad(mm));}
 return found;
}

// Período liquidado del recibo (AAAA-MM) o '' si no hay uno solo claro.
export function parsePeriod(text:string,today=currentMonth()):string{
 const verified=text.match(/^PERIODO VERIFICADO: (\d{4}-\d{2})$/m);if(verified)return verified[1];
 const lines=text.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
 const labeled=new Set<string>(),loose=new Set<string>();
 lines.forEach((line,i)=>{
  const l=norm(line);
  // Renglón con fecha de ingreso o de pago: solo vale el mes escrito con letras junto a "período"/"liquid.".
  const other=OTHER_DATE.test(l)&&!/per[i]?odo|semestre|liquid/.test(l);
  if(other)return;
  const here=periodsIn(line,today,OTHER_DATE.test(l));
  if(LABEL.test(l)){
   here.forEach(p=>labeled.add(p));
   // "Período:" con el dato en el renglón de abajo.
   if(!here.length&&i+1<lines.length&&!OTHER_DATE.test(norm(lines[i+1])))periodsIn(lines[i+1],today).forEach(p=>labeled.add(p));
  }else here.forEach(p=>loose.add(p));
 });
 if(labeled.size===1)return [...labeled][0];
 if(labeled.size===0&&loose.size===1)return [...loose][0];
 return '';
}

export type ReceiptKind='Sueldo'|'Aguinaldo'|'Bono';

// Tipo de recibo. Un recibo de sueldo de diciembre puede mencionar el SAC; solo es aguinaldo o bono
// cuando no hay conceptos de sueldo (básico, jornal, horas).
export function parseKind(text:string):ReceiptKind{
 const t=norm(text);
 const salary=/\b(sueldo|salario)\s+basico\b|\bbasico\b|\bjornal(es)?\b|\bhoras\s+(normales|trabajadas|extras?)\b|\bpresentismo\b/.test(t);
 if(salary)return 'Sueldo';
 if(/\baguinaldo\b|sueldo\s+anual\s+complementario|\bs\.?\s?a\.?\s?c\.?\b/.test(t))return 'Aguinaldo';
 if(/\bbono\b|\bgratificacion\b|\bpremio\s+extraordinario\b/.test(t))return 'Bono';
 return 'Sueldo';
}
