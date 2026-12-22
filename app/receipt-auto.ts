// Detección automática de mes y tipo de recibo a partir del texto leído (PDF u OCR).
// Si no hay certeza devuelve vacío y el recibo queda para revisar a mano.

const MONTHS=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
const SHORT=['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
const norm=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const pad=(m:number)=>String(m).padStart(2,'0');
const year4=(y:string)=>y.length===2?2000+Number(y):Number(y);
const valid=(y:number,m:number)=>y>=2000&&y<=2100&&m>=1&&m<=12;

// Fechas que no son el período liquidado (pago, depósito, ingreso, nacimiento…).
const OTHER_DATE=/fecha\s+de\s+(pago|deposito|ingreso|alta|nacimiento|emision)|\bdeposit|\bingreso\b|nacimiento|antiguedad|ultimo\s+deposito|f\.\s*pago|fecha\s+pago|vencimiento/;
const LABEL=/per[i]?odo|\bmes\b|liquidac|correspond|haberes\s+de|remuneracion(es)?\s+de|abonado|\bsac\b|aguinaldo|semestre/;

function periodsIn(line:string):string[]{
 const found:string[]=[];
 const l=norm(line);
 // Aguinaldo por semestre: "SAC 2° semestre 2026", "primer semestre 2026".
 for(const m of l.matchAll(/\b(1|2|primer|segundo|1er|2do)\s*(?:°|º|o)?\s*semestre\s*(?:de\s*|del\s*)?(\d{4})\b/g)){
  const first=/^(1|primer|1er)$/.test(m[1]);const y=Number(m[2]);
  if(valid(y,1))found.push(y+'-'+(first?'06':'12'));
 }
 // "diciembre 2026", "diciembre de 2026", "dic-2026", "dic/26".
 for(const m of l.matchAll(/\b([a-z]{3,10})\.?\s*(?:de\s+|del\s+|[-/]\s*)?(\d{4}|\d{2})\b/g)){
  let i=MONTHS.indexOf(m[1]);if(i<0)i=SHORT.indexOf(m[1]);if(i<0&&m[1]==='setiembre')i=8;
  if(i<0)continue;const y=year4(m[2]);if(valid(y,i+1))found.push(y+'-'+pad(i+1));
 }
 // "12/2026", "12-2026", "2026-12", "12/26" (sin día delante: "05/12/2026" es una fecha, no un período).
 for(const m of l.matchAll(/(?<![\d/.-])(\d{1,2})\s*[/.-]\s*(\d{4})(?![\d/.-])/g)){const mm=Number(m[1]),y=Number(m[2]);if(valid(y,mm))found.push(y+'-'+pad(mm));}
 for(const m of l.matchAll(/(?<![\d/.-])(\d{4})\s*[/.-]\s*(\d{1,2})(?![\d/.-])/g)){const y=Number(m[1]),mm=Number(m[2]);if(valid(y,mm))found.push(y+'-'+pad(mm));}
 for(const m of l.matchAll(/(?:per[i]?odo|mes|liquidacion)\s*[:.-]?\s*(\d{1,2})\s*[/-]\s*(\d{2})(?![\d/.-])/g)){const y=year4(m[2]),mm=Number(m[1]);if(valid(y,mm))found.push(y+'-'+pad(mm));}
 return found;
}

// Período liquidado del recibo (AAAA-MM) o '' si no hay uno solo claro.
export function parsePeriod(text:string):string{
 const lines=text.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
 const labeled=new Set<string>(),loose=new Set<string>();
 lines.forEach((line,i)=>{
  const l=norm(line);
  if(OTHER_DATE.test(l)&&!/per[i]?odo|semestre/.test(l))return;
  const here=periodsIn(line);
  if(LABEL.test(l)){
   here.forEach(p=>labeled.add(p));
   // "Período:" con el dato en el renglón de abajo.
   if(!here.length&&i+1<lines.length&&!OTHER_DATE.test(norm(lines[i+1])))periodsIn(lines[i+1]).forEach(p=>labeled.add(p));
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
