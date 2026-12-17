// A single RTL worksheet. Inline strings are never interpreted as spreadsheet formulas.
const encode=s=>new TextEncoder().encode(s);
function zip(files){
  const blocks=[],directory=[];
  let offset=0,size=0;
  function header(length,values){
    const data=new Uint8Array(length),v=new DataView(data.buffer);
    for(const [at,n,width=4] of values) v['setUint'+width*8](at,n,true);
    return data;
  }
  for(const [name,xml] of Object.entries(files)){
    const path=encode(name),bytes=encode(xml);
    let crc=-1;
    for(const b of bytes){
      crc^=b;
      for(let i=0;i<8;i++) crc=(crc>>>1)^((crc&1)?0xedb88320:0);
    }
    const fields=[[4,20,2],[12,33,2],[14,~crc],[18,bytes.length],[22,bytes.length],[26,path.length,2]];
    blocks.push(header(30,[[0,0x04034b50],...fields]),path,bytes);
    directory.push(header(46,[[0,0x02014b50],[4,20,2],...fields.map(([at,...rest])=>[at+2,...rest]),[42,offset]]),path);
    offset+=30+path.length+bytes.length;
    size+=46+path.length;
  }
  const n=directory.length/2;
  return new Blob([...blocks,...directory,header(22,[[0,0x06054b50],[8,n,2],[10,n,2],[12,size],[16,offset]])],
    {type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
}
export function workbook(rows){
  const main='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const link=(type,path)=>`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/${type}" Target="${path}"/></Relationships>`;
  const escape=value=>String(value??'').replace(/[\x00-\x1f]/g,' ').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  const cells=rows.map(row=>'<row>'+row.map(v=>typeof v==='number'?`<c><v>${v}</v></c>`:`<c t="inlineStr"><is><t>${escape(v)}</t></is></c>`).join('')+'</row>').join('');
  return zip({
    '[Content_Types].xml':'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
    '_rels/.rels':link('officeDocument','xl/workbook.xml'),
    'xl/workbook.xml':`<workbook xmlns="${main}" xmlns:r="${rel}"><sheets><sheet name="صندوق" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels':link('worksheet','worksheets/sheet1.xml'),
    'xl/worksheets/sheet1.xml':`<worksheet xmlns="${main}"><sheetViews><sheetView workbookViewId="0" rightToLeft="1"/></sheetViews><cols><col min="1" max="10" width="23" customWidth="1"/></cols><sheetData>${cells}</sheetData></worksheet>`
  });
}
export function downloadBook(rows){
  const link=document.createElement('a');
  link.href=URL.createObjectURL(workbook(rows));
  link.download='register.xlsx';link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),30000);
}
