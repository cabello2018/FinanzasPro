export function validCuil(value:string){if(!/^2[03467]\d{9}$/.test(value))return false;const weights=[5,4,3,2,7,6,5,4,3,2];return (11-value.slice(0,10).split('').reduce((sum,d,j)=>sum+Number(d)*weights[j],0)%11)%11===Number(value[10]);}
export function parseIdentity(text:string){
 const lines=text.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
 const names=new Set<string>(),ids=new Set<string>(),cuilIds=new Set<string>(),cuils=new Set<string>();
 const label=/\b(?:apellido[s]?\s*(?:y|,|\/)\s*nombre[s]?|nombre[s]?\s*(?:y|,|\/)\s*apellido[s]?|nombre\s+completo|trabajador|empleado)\b\s*[:\-]?\s*/i;
 for(let i=0;i<lines.length;i++){
  const l=lines[i].normalize('NFC');
  const m=l.match(label);
  if(m&&m.index!==undefined){
   const v=(l.slice(m.index+m[0].length)||lines[i+1]||'').split(/\b(?:D\.?N\.?I\.?|CUIL|CUIT|legajo|fecha|categor[ií]a|documento)\b/i)[0].trim().replace(/[,;:]+$/,'').trim();
   if(/^[\p{L}][\p{L}\s,'’.-]{3,95}$/u.test(v)&&v.split(/[\s,]+/).length>=2&&!/\b(?:empresa|domicilio|recibo|periodo|firma|haberes|neto)\b/i.test(v))names.add(v.replace(/\s+/g,' '));
  }
  const d=l.match(/\b(?:D[\s.]*N[\s.]*[I1L]\.?|doc(?:umento)?\.?\s*(?:de\s+identidad)?)\s*[:\-]?\s*(?:n[°ºo.]?\s*)?((?:\d{1,2}[. ]\d{3}[. ]\d{3}|\d{7,8}))(?![\d.-])/i);
  if(d)ids.add(d[1].replace(/\D/g,''));
  if(/\b(?:D[\s.]*N[\s.]*[I1L]\.?|doc(?:umento)?\.?\s*(?:de\s+identidad)?)\s*[:\-]?\s*$/i.test(l)){
   const next=(lines[i+1]||'').match(/^(\d{1,2}[. ]\d{3}[. ]\d{3}|\d{7,8})$/);if(next)ids.add(next[1].replace(/\D/g,''));
  }
  const labelCuil=l.match(/\bC[\s.]*U[\s.]*[I1L][\s.]*[L1I]\.?\s*[:\-]?\s*/i);
  if(labelCuil&&labelCuil.index!==undefined){
   const tail=(l.slice(labelCuil.index+labelCuil[0].length)||lines[i+1]||'').replace(/^(?:n[°ºo.]?\s*[:.-]?\s*)/i,'');
   const m=tail.match(/^(2[03467])[\s.\-–—]*(\d(?:[\s.]?\d){7})[\s.\-–—]*(\d)(?!\d)/);
   if(m){const number=m[1]+m[2].replace(/\D/g,'')+m[3];cuils.add(number);if(validCuil(number))cuilIds.add(number.slice(2,10).replace(/^0(?=\d{7}$)/,''));}
  }
 }
 return {cuil:cuils.size===1?[...cuils][0]:'',employee:names.size===1?[...names][0]:'',dni:ids.size===1&&(!cuilIds.size||(cuilIds.size===1&&Number([...ids][0])===Number([...cuilIds][0])))?[...ids][0]:ids.size===0&&cuilIds.size===1?[...cuilIds][0]:''};
}
