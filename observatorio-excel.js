// Escribe cadenas literales, sin interpretar texto del CSV como fórmulas.
importScripts('https://cdn.jsdelivr.net/npm/fflate@0.8.2/umd/index.js');
const ns='http://schemas.openxmlformats.org/';
const sheet=ns+'spreadsheetml/2006/main', rel=ns+'officeDocument/2006/relationships';
const mime='application/vnd.openxmlformats-officedocument.spreadsheetml.';
function escapeXML(s){
    return String(s).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
}
function cell(v){
    return typeof v==='number' && Number.isFinite(v)?'<c><v>'+v+'</v></c>':'<c t="inlineStr"><is><t>'+escapeXML(v)+'</t></is></c>';
}
function row(values){return '<row>'+values.map(cell).join('')+'</row>'}
self.onmessage=({data:{records,columns,context}})=>{
    const chunks=[];
    const zip=new fflate.Zip((err,chunk,final)=>{
        if(err)throw err;
        chunks.push(chunk);
        if(final){
            const out=new Uint8Array(chunks.reduce((sum,c)=>sum+c.length,0));
            let i=0;for(const c of chunks){out.set(c,i);i+=c.length}
            self.postMessage(out,[out.buffer]);
        }
    });
    function entry(path,xml){
        const file=new fflate.ZipDeflate(path,{level:3});
        zip.add(file);
        file.push(fflate.strToU8(xml),true);
    }
    const relations=(list)=>'<Relationships xmlns="'+ns+'package/2006/relationships">'+list.map(([type,target],i)=>'<Relationship Id="rId'+(i+1)+'" Type="'+rel+'/'+type+'" Target="'+target+'"/>').join('')+'</Relationships>';
    entry('[Content_Types].xml','<Types xmlns="'+ns+'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="'+mime+'sheet.main+xml"/>'+[1,2].map(i=>'<Override PartName="/xl/worksheets/sheet'+i+'.xml" ContentType="'+mime+'worksheet+xml"/>').join('')+'</Types>');
    entry('_rels/.rels',relations([['officeDocument','xl/workbook.xml']]));
    entry('xl/workbook.xml','<workbook xmlns="'+sheet+'" xmlns:r="'+rel+'"><sheets><sheet name="Registros" sheetId="1" r:id="rId1"/><sheet name="Selección" sheetId="2" r:id="rId2"/></sheets></workbook>');
    entry('xl/_rels/workbook.xml.rels',relations([['worksheet','worksheets/sheet1.xml'],['worksheet','worksheets/sheet2.xml']]));
    const begin='<worksheet xmlns="'+sheet+'">', end='</sheetData></worksheet>';
    entry('xl/worksheets/sheet2.xml',begin+'<cols><col min="1" max="2" width="52" customWidth="1"/></cols><sheetData>'+row(['Fuente','Ministerio del Interior del Ecuador'])+row(['Período y filtros',context])+row(['Casos',records.length])+end);
    const file=new fflate.ZipDeflate('xl/worksheets/sheet1.xml',{level:3});zip.add(file);
    const numeric=new Set(['anio','mes','edad','coordenada_x','coordenada_y']);
    let chunk=begin+'<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="'+columns.length+'" width="21" customWidth="1"/></cols><sheetData>'+row(columns);
    for(const r of records){
        // El trabajador recibe una copia. No sustituir el nombre oficial por el del mapa.
        r.canton=r.sourceCanton;
        chunk+=row(columns.map(k=>numeric.has(k)&&r[k]!==''&&Number.isFinite(+r[k])?+r[k]:r[k]));
        if(chunk.length>256000){file.push(fflate.strToU8(chunk),false);chunk=''}
    }
    file.push(fflate.strToU8(chunk+end),true);zip.end();
};
