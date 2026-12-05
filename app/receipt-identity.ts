export function parseIdentity(text:string){
 const lines=text.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
 const names=new Set<string>(),ids=new Set<string>();
 const label=/\b(?:apellido[s]?\s*(?:y|,|\/)\s*nombre[s]?|nombre[s]?\s*(?:y|,|\/)\s*apellido[s]?|nombre\s+completo|trabajador|empleado)\b\s*[:\-]?\s*/i;
 for(let i=0;i<lines.length;i++){
  const l=lines[i].normalize('NFC');
  const m=l.match(label);
  if(m&&m.index!==undefined){
   const v=(l.slice(m.index+m[0].length)||lines[i+1]||'').split(/\b(?:D\.?N\.?I\.?|CUIL|CUIT|legajo|fecha|categor[ií]a|documento)\b/i)[0].trim().replace(/[,;:]+$/,'').trim();
   if(/^[\p{L}][\p{L}\s,'’.-]{3,95}$/u.test(v)&&v.split(/[\s,]+/).length>=2&&!/\b(?:empresa|domicilio|recibo|periodo|firma|haberes|neto)\b/i.test(v))names.add(v.replace(/\s+/g,' '));
  }
  const d=l.match(/\b(?:D\.?N\.?I\.?|documento(?:\s+de\s+identidad)?)\s*[:\-]?\s*((?:\d{1,2}\.\d{3}\.\d{3}|\d{7,8}))(?![\d.-])/i);
  if(d)ids.add(d[1].replace(/\D/g,''));
 }
 return {employee:names.size===1?[...names][0]:'',dni:ids.size===1?[...ids][0]:''};
}
