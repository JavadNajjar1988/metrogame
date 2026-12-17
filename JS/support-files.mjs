
export const picker = '<label style="display:grid;gap:4px;font-size:12px">پیوست اختیاری · تصویر یا سند تا ۵۱۲ کیلوبایت<input type="file" name="supportFile" accept=".jpg,.jpeg,.png,.pdf" style="max-width:100%"></label>';
export async function attachment(form){
  const file=form.elements.supportFile.files[0];
  if(!file) return;
  if(file.size>524288) throw Error('حجم پیوست بیشتر از ۵۱۲ کیلوبایت است.');
  const data=await new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onerror=()=>reject(Error('خواندن پیوست ممکن نشد.'));
    reader.onload=()=>resolve(reader.result.split(',')[1]);
    reader.readAsDataURL(file);
  });
  return {name:file.name,data};
}

export async function download(file,token){
  const prefix=token?'/api/control-center/files/':'/api/tenant/tickets/files/';
  const res=await fetch(prefix+encodeURIComponent(file.id),{headers:token?{Authorization:'Bearer '+token}:{}});
  if(!res.ok) throw Error('دریافت پیوست ممکن نشد.');
  const link=document.createElement('a');
  link.href=URL.createObjectURL(await res.blob());
  link.download=file.name;
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),30000);
}
