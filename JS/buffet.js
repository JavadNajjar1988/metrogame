function renderBuffetTable(data) {
  if (!Array.isArray(data)) return;
  const tableBody = document.querySelector('#buffetTable tbody');
  if (!tableBody) return;
  tableBody.innerHTML = '';

  for (let i = 0; i < data.length; i++) {
    const productId = data[i].productCode;
    const row = document.createElement('tr');
    const formattedPrice = parseFloat(data[i].unitPrice).toLocaleString('fa-IR');
    row.innerHTML = `
      <td>${data[i].productCode}</td>
      <td><i class="fa-light ${data[i].iconName}" style="font-size: 25px;"></i></td>
      <td></td>
      <td>${formattedPrice} تومان</td><td></td>
      <td><button class="btn btn-danger btn-xs" data-product-id="${productId}" onclick="deleteProduct(this)"><i class="fa fa-trash-o"></i> حذف</button></td>
    `;
    row.cells[2].textContent=data[i].title;
    row.cells[4].textContent=data[i].stock==null?'نامحدود ':data[i].stock.toLocaleString('fa-IR')+' ';
    const add=document.createElement('button');
    add.textContent='افزایش موجودی';
    add.className='btn btn-info btn-xs';
    add.onclick=async()=>{
      const quantity=prompt('تعداد ورودی به انبار');
      if(!quantity) return;
      add.disabled=true;
      try {
        const res=await fetch('inventory.php',{method:'POST',body:new URLSearchParams({productCode:productId,quantity})});
        if(!res.ok) throw Error((await res.json()).error);
        sessionStorage.removeItem('mg_bundle_v1');
        loadData();
      } catch(e){alert(e.message)}
      finally{add.disabled=false}
    };
    row.cells[4].append(add);
    tableBody.appendChild(row);
  }
}

function loadData() {
  try {
    const cachedBundle = sessionStorage.getItem('mg_bundle_v1');
    if (cachedBundle) {
      const parsed = JSON.parse(cachedBundle);
      if (parsed && Array.isArray(parsed['products.json'])) {
        renderBuffetTable(parsed['products.json']);
      }
    }
  } catch {
    // ignore cache error
  }

  fetch('products.json')
    .then((r) => (r.ok ? r.json() : []))
    .then((data) => {
      renderBuffetTable(data);
    })
    .catch(() => {});
}

window.renderBuffetPage = loadData;
loadData();

window.deleteRow = function deleteRow(button) {
  const row = button.closest('tr');
  if (row) row.remove();
};

window.deleteProduct = function deleteProduct(button) {
  const productId = button.dataset.productId;
  const row = button.closest('tr');
  fetch('delete_product.php', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `id=${encodeURIComponent(productId)}`,
  }).then(async res=>{
    if(!res.ok) throw Error((await res.json()).error);
    if(row) row.remove();
  }).catch(e=>alert(e.message));
};