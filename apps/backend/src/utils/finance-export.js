import crypto from 'node:crypto';

function escXml(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escHtml(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function computeProjectMargin({ budget = 0, invoicedRevenue = 0, materialCost = 0, laborCost = 0 }) {
  const rev = Number(invoicedRevenue || 0);
  const bgt = Number(budget || 0);
  const mat = Number(materialCost || 0);
  const lab = Number(laborCost || 0);
  const totalCost = Number((mat + lab).toFixed(2));
  const baseRevenue = rev > 0 ? rev : bgt;
  const grossProfit = Number((baseRevenue - totalCost).toFixed(2));
  const marginPct = baseRevenue > 0 ? Number(((grossProfit / baseRevenue) * 100).toFixed(1)) : 0;
  const health = marginPct >= 20 ? 'HEALTHY' : marginPct >= 5 ? 'WARNING' : 'CRITICAL';
  return {
    budget: Number(bgt.toFixed(2)),
    invoicedRevenue: Number(rev.toFixed(2)),
    materialCost: Number(mat.toFixed(2)),
    laborCost: Number(lab.toFixed(2)),
    totalCost,
    grossProfit,
    marginPct,
    health
  };
}

export function renderIsdocXml(invoice = {}, company = {}) {
  const num = escXml(invoice.invoiceNumber || 'FV-0');
  const issued = invoice.issuedAt ? new Date(invoice.issuedAt).toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10);
  const due = invoice.dueDate ? new Date(invoice.dueDate).toISOString().slice(0, 10) : issued;
  const cur = escXml(invoice.currency || 'CZK');
  const base = Number(invoice.amount || 0).toFixed(2);
  const vat = Number(invoice.amountVat || 0).toFixed(2);
  const total = Number(invoice.amountTotal || (Number(base) + Number(vat))).toFixed(2);
  const vatRate = Number(invoice.vatRate ?? 21).toFixed(0);
  const uuid = escXml(invoice.id || crypto.randomUUID());

  return `<?xml version="1.0" encoding="UTF-8"?>
<Invoice xmlns="http://isdoc.cz/namespace/2013" version="6.0.2">
  <DocumentType>1</DocumentType>
  <ID>${num}</ID>
  <UUID>${uuid}</UUID>
  <IssueDate>${issued}</IssueDate>
  <TaxPointDate>${issued}</TaxPointDate>
  <VATApplicable>true</VATApplicable>
  <ElectronicPossibilityAgreementReference>Zoom Pro</ElectronicPossibilityAgreementReference>
  <LocalCurrencyCode>${cur}</LocalCurrencyCode>
  <CurrRate>1</CurrRate>
  <RefCurrRate>1</RefCurrRate>
  <AccountingSupplierParty>
    <Party>
      <PartyIdentification><ID>${escXml(company.ico || '')}</ID></PartyIdentification>
      <PartyName><Name>${escXml(company.name || 'Zoom Pro')}</Name></PartyName>
    </Party>
  </AccountingSupplierParty>
  <AccountingCustomerParty>
    <Party>
      <PartyIdentification><ID>${escXml(invoice.clientIco || '')}</ID></PartyIdentification>
      <PartyName><Name>${escXml(invoice.clientName || 'Odběratel')}</Name></PartyName>
      <PostalAddress><StreetName>${escXml(invoice.clientAddress || '')}</StreetName></PostalAddress>
    </Party>
  </AccountingCustomerParty>
  <InvoiceLines>
    <InvoiceLine>
      <ID>1</ID>
      <InvoicedQuantity unitCode="ks">1</InvoicedQuantity>
      <LineExtensionAmount>${base}</LineExtensionAmount>
      <LineExtensionAmountTaxInclusive>${total}</LineExtensionAmountTaxInclusive>
      <LineExtensionTaxAmount>${vat}</LineExtensionTaxAmount>
      <ClassifiedTaxCategory>
        <Percent>${vatRate}</Percent>
        <VATCalculationMethod>0</VATCalculationMethod>
      </ClassifiedTaxCategory>
      <Item><Description>${escXml(invoice.note || 'Fakturace prací / služeb')}</Description></Item>
    </InvoiceLine>
  </InvoiceLines>
  <TaxTotal>
    <TaxSubTotal>
      <TaxableAmount>${base}</TaxableAmount>
      <TaxAmount>${vat}</TaxAmount>
      <TaxInclusiveAmount>${total}</TaxInclusiveAmount>
      <TaxCategory><Percent>${vatRate}</Percent></TaxCategory>
    </TaxSubTotal>
    <TaxAmount>${vat}</TaxAmount>
  </TaxTotal>
  <LegalMonetaryTotal>
    <TaxExclusiveAmount>${base}</TaxExclusiveAmount>
    <TaxInclusiveAmount>${total}</TaxInclusiveAmount>
    <AlreadyClaimedTaxExclusiveAmount>0.00</AlreadyClaimedTaxExclusiveAmount>
    <AlreadyClaimedTaxInclusiveAmount>0.00</AlreadyClaimedTaxInclusiveAmount>
    <DifferenceTaxExclusiveAmount>${base}</DifferenceTaxExclusiveAmount>
    <DifferenceTaxInclusiveAmount>${total}</DifferenceTaxInclusiveAmount>
    <PayableAmount>${total}</PayableAmount>
  </LegalMonetaryTotal>
  <PaymentMeans>
    <Payment>
      <PaidAmount>${total}</PaidAmount>
      <PaymentMeansCode>42</PaymentMeansCode>
      <Details><PaymentDueDate>${due}</PaymentDueDate><ID>${escXml(invoice.variableSymbol || '')}</ID></Details>
    </Payment>
  </PaymentMeans>
</Invoice>`;
}

export function renderPohodaXml(invoice = {}, company = {}) {
  const num = escXml(invoice.invoiceNumber || 'FV-0');
  const issued = invoice.issuedAt ? new Date(invoice.issuedAt).toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10);
  const due = invoice.dueDate ? new Date(invoice.dueDate).toISOString().slice(0, 10) : issued;
  const base = Number(invoice.amount || 0).toFixed(2);
  const vat = Number(invoice.amountVat || 0).toFixed(2);
  const total = Number(invoice.amountTotal || (Number(base) + Number(vat))).toFixed(2);

  return `<?xml version="1.0" encoding="UTF-8"?>
<dat:dataPack xmlns:dat="http://www.stormware.cz/schema/version_2/data.xsd"
              xmlns:inv="http://www.stormware.cz/schema/version_2/invoice.xsd"
              xmlns:typ="http://www.stormware.cz/schema/version_2/type.xsd"
              id="zoompro-${num}" ico="${escXml(company.ico || '')}" application="Zoom Pro" version="2.0">
  <dat:dataPackItem id="${num}" version="2.0">
    <inv:invoice version="2.0">
      <inv:invoiceHeader>
        <inv:invoiceType>issuedInvoice</inv:invoiceType>
        <inv:number><typ:numberRequested>${num}</typ:numberRequested></inv:number>
        <inv:symVar>${escXml(invoice.variableSymbol || '')}</inv:symVar>
        <inv:date>${issued}</inv:date>
        <inv:dateTax>${issued}</inv:dateTax>
        <inv:dateDue>${due}</inv:dateDue>
        <inv:text>${escXml(invoice.note || 'Fakturace zakázky')}</inv:text>
        <inv:partnerIdentity>
          <typ:address>
            <typ:company>${escXml(invoice.clientName || 'Odběratel')}</typ:company>
            <typ:street>${escXml(invoice.clientAddress || '')}</typ:street>
            <typ:ico>${escXml(invoice.clientIco || '')}</typ:ico>
            <typ:dic>${escXml(invoice.clientDic || '')}</typ:dic>
          </typ:address>
        </inv:partnerIdentity>
      </inv:invoiceHeader>
      <inv:invoiceSummary>
        <inv:homeCurrency>
          <typ:priceNone>0.00</typ:priceNone>
          <typ:priceHigh>${base}</typ:priceHigh>
          <typ:priceHighVAT>${vat}</typ:priceHighVAT>
          <typ:priceHighSum>${total}</typ:priceHighSum>
        </inv:homeCurrency>
      </inv:invoiceSummary>
    </inv:invoice>
  </dat:dataPackItem>
</dat:dataPack>`;
}

export function generatePortalToken() {
  return crypto.randomBytes(24).toString('base64url');
}

export function hashPortalToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken || '')).digest('hex');
}

export function renderClientPortalHtml({ project = {}, protocols = [], logsCount = 0, expiresAt = '' }) {
  const protoRows = (Array.isArray(protocols) ? protocols : []).map((p) => {
    const dt = p.createdAt ? new Date(p.createdAt).toLocaleDateString('cs-CZ') : '-';
    return `<tr>
      <td>${escHtml(p.protocolNumber || '-')}</td>
      <td>${escHtml(p.title || '-')}</td>
      <td><strong>${escHtml(p.result || '-')}</strong></td>
      <td>${dt}</td>
    </tr>`;
  }).join('');

  return `<!doctype html>
<html lang="cs">
<head>
  <meta charset="utf-8" />
  <title>Klientský portál — ${escHtml(project.name || 'Projekt')}</title>
  <style>
    body { font-family: Arial, sans-serif; color: #0f172a; background: #f8fafc; margin: 24px; font-size: 13px; }
    .card { background: #fff; border: 1px solid #cbd5e1; border-radius: 10px; padding: 18px; max-width: 820px; margin: 0 auto 16px; }
    h1 { margin: 0 0 6px; font-size: 20px; }
    .meta { color: #475569; font-size: 12px; }
    table { width: 100%; border-collapse: collapse; margin-top: 10px; }
    th, td { border: 1px solid #cbd5e1; padding: 8px; text-align: left; }
    th { background: #f1f5f9; }
  </style>
</head>
<body>
  <div class="card">
    <h1>${escHtml(project.name || 'Projekt')}</h1>
    <div class="meta">
      <strong>Klient:</strong> ${escHtml(project.clientName || '-')} &nbsp;|&nbsp;
      <strong>Stav:</strong> ${escHtml(project.status || 'AKTIVNÍ')} &nbsp;|&nbsp;
      <strong>Adresa:</strong> ${escHtml(project.address || '-')}
    </div>
    <p style="margin-top:12px;">Záznamů ve stavebním deníku: <strong>${Number(logsCount || 0)}</strong> &nbsp;|&nbsp; Schválených protokolů: <strong>${protocols.length}</strong></p>
  </div>
  <div class="card">
    <h2 style="margin:0 0 8px;font-size:15px;">Protokoly a zkoušky (Read-Only)</h2>
    <table>
      <thead><tr><th>Číslo</th><th>Název</th><th>Výsledek</th><th>Datum</th></tr></thead>
      <tbody>${protoRows || '<tr><td colspan="4">Zatím bez protokolů</td></tr>'}</tbody>
    </table>
    <p class="meta" style="margin-top:12px;">Platnost odkazu do: ${escHtml(expiresAt ? new Date(expiresAt).toLocaleString('cs-CZ') : '-')}</p>
  </div>
</body>
</html>`;
}
