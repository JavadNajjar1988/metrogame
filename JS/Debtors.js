function renderDebtorsTable(jsonData) {
  if (!Array.isArray(jsonData)) return;
  const tableEl = document.getElementById('DebtorsTable');
  if (!tableEl) return;
  const tableBody = tableEl.getElementsByTagName('tbody')[0];
  if (!tableBody) return;
  tableBody.innerHTML = '';
  let rowNumber = 1;

  jsonData.forEach((debtorItem) => {
    const debtorId = Object.keys(debtorItem)[0];
    const debtorData = debtorItem[debtorId];
    if (!debtorData) return;

    const newRow = tableBody.insertRow();
    for (let i = 0; i < 7; i++) {
      newRow.insertCell(i);
    }

    const cells = newRow.cells;
    cells[0].innerHTML = rowNumber.toLocaleString('fa-IR');
    cells[1].textContent = debtorData.debtorname;

    const date = new Date(debtorData.paydate);
    const options = {
      day: 'numeric',
      month: 'numeric',
      year: 'numeric',
    };

    cells[2].innerHTML = parseFloat(debtorData.gameTotal).toLocaleString('fa-IR') + ' تومان';
    cells[3].innerHTML = parseFloat(debtorData.totalBuffetPrice).toLocaleString('fa-IR') + ' تومان';
    cells[4].innerHTML =
      (parseFloat(debtorData.totalBuffetPrice) + parseFloat(debtorData.gameTotal)).toLocaleString('fa-IR') +
      ' تومان';
    cells[5].innerHTML = date.toLocaleDateString('fa-IR', options);

    for (const [method,title] of [['cash','تسویه نقدی'],['pos','تسویه کارتخوان']]) {
      const button=document.createElement('button');
      button.className='btn btn-round btn-info btn-xs';
      button.textContent=title;
      button.onclick=async()=>{
        if (!confirm(title+' انجام شود؟')) return;
        const buttons=cells[6].querySelectorAll('button');
        buttons.forEach(b=>b.disabled=true);
        try {
          const res=await fetch('collect_debt.php',{method:'POST',body:new URLSearchParams({
            method,debtorId,operationId:debtorData.operationId || ''
          })});
          if(!res.ok) throw Error((await res.json()).error);
          sessionStorage.removeItem('mg_bundle_v1');
          newRow.remove();
          window.renderDebtorsPage();
        } catch(e) {alert(e.message)}
        finally{buttons.forEach(b=>b.disabled=false)}
      };
      cells[6].append(button);
    }
    rowNumber++;
  });
}

window.renderDebtorsPage = function renderDebtorsPage() {
  try {
    const cachedBundle = sessionStorage.getItem('mg_bundle_v1');
    if (cachedBundle) {
      const parsed = JSON.parse(cachedBundle);
      if (parsed && Array.isArray(parsed['debtpay.json'])) {
        renderDebtorsTable(parsed['debtpay.json']);
      }
    }
  } catch {
    // ignore cache error
  }

  fetch('./debtpay.json')
    .then((response) => response.json())
    .then((jsonData) => {
      renderDebtorsTable(jsonData);
    })
    .catch(() => {});
};

window.renderDebtorsPage();
