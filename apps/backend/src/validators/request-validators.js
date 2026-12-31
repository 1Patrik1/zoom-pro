import { parseProjectRadius, PROJECT_RADIUS_ERROR } from './project-radius.js';

const ROLES = ['SUPERADMIN', 'REDITEL', 'ADMINISTRACE', 'VEDOUCI', 'MONTER'];
const ASSIGNABLE_TEAM_ROLES = ['REDITEL', 'ADMINISTRACE', 'VEDOUCI', 'MONTER'];
const ATTENDANCE_TYPES = ['PRICHOD', 'ODCHOD', 'ABSENCE'];
const ATTENDANCE_STATUSES = ['PRACE', 'NEMOC', 'DOVOLENA', 'SKOLENI', 'CESTA'];
const DOCUMENT_TYPES = ['INVOICE', 'PROFORMA_INVOICE', 'CREDIT_NOTE', 'ATTENDANCE_STATEMENT', 'ATTENDANCE_CLOSURE', 'DAILY_LOG_ENTRY', 'DAILY_LOG_REPORT', 'PROJECT_ASSIGNMENT', 'PROJECT_HANDOVER_PROTOCOL', 'CHANGE_PROTOCOL', 'INVENTORY_ISSUE_NOTE', 'INVENTORY_RECEIPT_NOTE', 'INVENTORY_AUDIT_PROTOCOL', 'VZT_CALCULATION_SHEET', 'VZT_PRODUCTION_SHEET', 'PRICE_OFFER', 'SERVICE_REPORT', 'LICENSE_AGREEMENT', 'USER_APPROVAL', 'SIGNATURE_AUTHORIZATION', 'PAYMENT_REMINDER', 'PAYMENT_CONFIRMATION'];
const DOCUMENT_STATUSES = ['DRAFT', 'PENDING_REVIEW', 'PENDING_APPROVAL', 'APPROVED', 'PENDING_SIGNATURE', 'SIGNED', 'EXPORTED', 'ARCHIVED', 'REJECTED', 'CANCELLED', 'SUPERSEDED'];
const EXPORT_FORMATS = ['PDF', 'DOCX', 'XLSX'];
const SIGNATURE_LEVELS = ['INTERNAL_APPROVAL', 'SIMPLE', 'ADVANCED', 'QUALIFIED', 'ELECTRONIC_SEAL', 'TIMESTAMP_ONLY'];
const PROJECT_GPS_MODES = ['MANUAL', 'AUTO', 'COMBINED'];
const INVENTORY_MOVEMENT_TYPES = ['RECEIPT', 'ISSUE', 'TRANSFER', 'ADJUSTMENT', 'WRITE_OFF', 'RETURN'];
const TROUBLESHOOTING_CATEGORIES = ['COLLISION', 'MATERIAL', 'NOISE_HAPTIC', 'LEAK', 'ASSEMBLY', 'ELECTRICAL', 'AIR_FLOW', 'OTHER'];
const TROUBLESHOOTING_SEVERITIES = ['INFO', 'WARNING', 'CRITICAL'];
const COLLISION_STATUSES = ['OPEN', 'ACKNOWLEDGED', 'RESOLVED', 'IGNORED'];
const PRINT_DOCUMENT_TYPES = ['issue', 'receipt', 'inventory-audit'];
const PLAN_FORMATS = ['IMAGE', 'PDF', 'DXF', 'DWG'];
const PLAN_DISCIPLINES = ['VZT', 'ELEKTRO', 'VODA', 'TOPENI', 'STAVEBNI', 'SITUACE', 'OTHER'];
const PLAN_STATUSES = ['ACTIVE', 'ARCHIVED'];

function requiredString(value, field, min = 1) {
  if (typeof value !== 'string' || value.trim().length < min) return `${field} je povinný text`;
  return null;
}

function optionalEnum(value, field, allowed) {
  if (value === undefined || value === null || value === '') return null;
  if (!allowed.includes(value)) return `${field} musí být jedna z hodnot: ${allowed.join(', ')}`;
  return null;
}

function requiredEnum(value, field, allowed) {
  if (!allowed.includes(value)) return `${field} musí být jedna z hodnot: ${allowed.join(', ')}`;
  return null;
}

function optionalCoord(value, field, min, max) {
  if (value === undefined || value === null || value === '') return null;
  const num = Number(value);
  if (!Number.isFinite(num) || num < min || num > max) return `${field} musí být číslo v rozsahu ${min} až ${max}`;
  return null;
}

function optionalLatitude(value, field = 'lat') {
  return optionalCoord(value, field, -90, 90);
}

function optionalLongitude(value, field = 'lng') {
  return optionalCoord(value, field, -180, 180);
}

function optionalNumber(value, field) {
  if (value === undefined || value === null || value === '') return null;
  if (Number.isNaN(Number(value))) return `${field} musí být číslo`;
  return null;
}

function requiredNumber(value, field) {
  if (value === undefined || value === null || value === '' || Number.isNaN(Number(value))) return `${field} musí být číslo`;
  return null;
}

function optionalEmail(value, field) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || !value.includes('@')) return `${field} musí být validní e-mail`;
  return null;
}

function requiredBooleanLike(value, field) {
  if (typeof value !== 'boolean') return `${field} musí být boolean`;
  return null;
}

function requiredUuidish(value, field) {
  if (typeof value !== 'string' || value.trim().length < 8) return `${field} musí být neprázdné ID`;
  return null;
}

function optionalStringArray(value, field, { maxItems = 4 } = {}) {
  if (value === undefined || value === null) return null;
  if (!Array.isArray(value)) return `${field} musí být pole`;
  if (value.length > maxItems) return `${field} může mít maximálně ${maxItems} položky`;
  if (value.some((item) => typeof item !== 'string' || !item.trim())) return `${field} musí obsahovat jen textové položky`;
  return null;
}

function collect(checks) {
  return checks.filter(Boolean);
}

export const validators = {
  authRegister(body) {
    return collect([
      requiredString(body.email, 'email', 3),
      optionalEmail(body.email, 'email'),
      requiredString(body.password, 'password', 6),
      !body.joinId ? requiredString(body.companyName, 'companyName', 2) : null,
      body.joinId ? requiredUuidish(body.joinId, 'joinId') : null,
      !body.joinId ? requiredString(body.ico, 'ico', 1) : null,
      !body.joinId ? requiredString(body.street, 'street', 1) : null,
      !body.joinId ? requiredString(body.city, 'city', 1) : null,
      ...['companyName', 'ico', 'dic', 'street', 'city', 'zip'].map((field) => body[field] !== undefined && typeof body[field] === 'string' && body[field].trim().length > 160 ? `${field} je moc dlouhé` : null),
      ...['ico', 'dic', 'street', 'city', 'zip'].map((field) => body[field] !== undefined && typeof body[field] !== 'string' ? `${field} musí být text` : null),
      body.companyEmail !== undefined && body.companyEmail !== '' ? optionalEmail(body.companyEmail, 'companyEmail') : null,
      typeof body.companyEmail === 'string' && body.companyEmail.trim().length > 254 ? 'companyEmail je moc dlouhý' : null,
      body.companyPhone !== undefined && typeof body.companyPhone !== 'string' ? 'companyPhone musí být text' : null,
      typeof body.companyPhone === 'string' && body.companyPhone.trim().length > 40 ? 'companyPhone je moc dlouhý' : null,
      body.phone !== undefined && typeof body.phone !== 'string' ? 'phone musí být text' : null,
      typeof body.phone === 'string' && body.phone.trim().length > 40 ? 'phone je moc dlouhý' : null,
      optionalEnum(body.employmentType, 'employmentType', ['INTERNAL', 'EXTERNAL'])
    ]);
  },
  authLogin(body) {
    return collect([
      requiredString(body.email, 'email', 3),
      requiredString(body.password, 'password', 6)
    ]);
  },
  attendanceCreate(body) {
    return collect([
      requiredEnum(body.type, 'type', ATTENDANCE_TYPES),
      requiredEnum(body.status || 'PRACE', 'status', ATTENDANCE_STATUSES),
      body.projectId ? requiredUuidish(body.projectId, 'projectId') : null,
      optionalLatitude(body.lat, 'lat'),
      optionalLongitude(body.lng, 'lng')
    ]);
  },
  projectCreate(body) {
    return collect([
      requiredString(body.name, 'name', 2),
      optionalLatitude(body.lat, 'lat'),
      optionalLongitude(body.lng, 'lng'),
      body.radius !== undefined && parseProjectRadius(body.radius) === null ? PROJECT_RADIUS_ERROR : null,
      optionalNumber(body.budget, 'budget'),
      ...['shiftStart', 'shiftEnd'].map((field) => body[field] !== undefined && (typeof body[field] !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(body[field])) ? `${field} musí být čas ve formátu HH:MM` : null),
      optionalEnum(body.gpsMode, 'gpsMode', PROJECT_GPS_MODES)
    ]);
  },
  projectUpdate(body) {
    return collect([
      requiredUuidish(body.projectId, 'projectId'),
      ...validators.projectCreate(body)
    ]);
  },
  projectDelete(body) {
    return collect([requiredUuidish(body.projectId, 'projectId')]);
  },
  projectAssign(body) {
    return collect([
      requiredUuidish(body.projectId, 'projectId'),
      requiredUuidish(body.userId, 'userId'),
      requiredBooleanLike(body.assign, 'assign')
    ]);
  },
  projectChat(body) {
    return collect([
      requiredUuidish(body.projectId, 'projectId'),
      body.text || (Array.isArray(body.attachments) && body.attachments.length) ? null : 'text nebo attachments je povinné',
      body.text ? requiredString(body.text, 'text', 1) : null,
      optionalStringArray(body.attachments, 'attachments')
    ]);
  },
  logParseVoice(body) {
    return collect([requiredString(body.text, 'text', 1)]);
  },
  logCreate(body) {
    return collect([
      requiredUuidish(body.projectId, 'projectId'),
      requiredString(body.date, 'date', 4),
      requiredString(body.weather, 'weather', 2),
      requiredString(body.content, 'content', 2),
      optionalStringArray(body.attachments, 'attachments')
    ]);
  },
  invoiceCreate(body) {
    return collect([
      body.invoiceNumber ? requiredString(body.invoiceNumber, 'invoiceNumber', 1) : null,
      requiredNumber(body.amount, 'amount') || (Number(body.amount) <= 0 ? 'amount musí být větší než 0' : null),
      body.projectId ? requiredUuidish(body.projectId, 'projectId') : null,
      body.employeeId ? requiredUuidish(body.employeeId, 'employeeId') : null,
      optionalNumber(body.vatRate, 'vatRate')
    ]);
  },
  invoiceAutoCreate(body) {
    return collect([
      body.employeeId ? requiredUuidish(body.employeeId, 'employeeId') : null,
      requiredString(body.periodFrom, 'periodFrom', 8),
      requiredString(body.periodTo, 'periodTo', 8),
      requiredNumber(body.hourlyRate, 'hourlyRate') || (Number(body.hourlyRate) < 0 ? 'hourlyRate nesmí být záporné' : null),
      optionalNumber(body.logRate, 'logRate') || (body.logRate !== undefined && Number(body.logRate) < 0 ? 'logRate nesmí být záporné' : null),
      optionalNumber(body.bonusAmount, 'bonusAmount'),
      body.projectId ? requiredUuidish(body.projectId, 'projectId') : null
    ]);
  },
  invoicePay(body) {
    return collect([requiredUuidish(body.id, 'id')]);
  },
  userApprove(body) {
    return collect([requiredUuidish(body.userId, 'userId')]);
  },
  userPermissions(body) {
    return collect([
      requiredUuidish(body.userId, 'userId'),
      !Array.isArray(body.overrides) ? 'overrides musí být pole' : null,
      Array.isArray(body.overrides) && body.overrides.length > 500 ? 'Lze nastavit maximálně 500 oprávnění' : null,
      ...(Array.isArray(body.overrides) ? body.overrides.flatMap((item, index) => [
        requiredString(item.key, `overrides[${index}].key`, 2),
        requiredBooleanLike(item.granted, `overrides[${index}].granted`)
      ]) : [])
    ]);
  },
  userRole(body) {
    return collect([
      requiredUuidish(body.userId, 'userId'),
      requiredEnum(body.role, 'role', ASSIGNABLE_TEAM_ROLES)
    ]);
  },
  settingsPricing(body) {
    return collect([
      optionalNumber(body.cost, 'cost') || (Number(body.cost) < 0 ? 'cost nesmí být záporné' : null),
      optionalNumber(body.sell, 'sell') || (Number(body.sell) < 0 ? 'sell nesmí být záporné' : null)
    ]);
  },
  moduleSettingsBody(body) {
    return collect([
      typeof body === 'object' && body !== null && !Array.isArray(body) ? null : 'body musí být JSON objekt'
    ]);
  },
  moduleKeyParam(params) {
    return collect([requiredString(params.moduleKey, 'moduleKey', 2)]);
  },
  documentsQuery(query) {
    return collect([
      optionalEnum(query.status, 'status', DOCUMENT_STATUSES),
      optionalEnum(query.documentType, 'documentType', DOCUMENT_TYPES)
    ]);
  },
  documentIdParam(params) {
    return collect([requiredUuidish(params.id, 'id')]);
  },
  documentCreate(body) {
    return collect([
      requiredEnum(body.documentType, 'documentType', DOCUMENT_TYPES),
      requiredString(body.title, 'title', 2),
      body.dataJson && typeof body.dataJson === 'object' && !Array.isArray(body.dataJson) ? null : 'dataJson musí být objekt'
    ]);
  },
  importJobCreate(body) {
    return collect([
      requiredString(body.moduleKey, 'moduleKey', 2),
      requiredString(body.sourceFileName, 'sourceFileName', 2),
      requiredString(body.sourceFileUrl, 'sourceFileUrl', 8)
    ]);
  },
  exportJobCreate(body) {
    return collect([
      requiredString(body.moduleKey, 'moduleKey', 2),
      requiredEnum(body.format, 'format', EXPORT_FORMATS),
      body.filters === undefined || (typeof body.filters === 'object' && body.filters !== null && !Array.isArray(body.filters)) ? null : 'filters musí být objekt'
    ]);
  },
  signatureRequestCreate(body) {
    return collect([
      requiredUuidish(body.providerId, 'providerId'),
      requiredString(body.signerName, 'signerName', 2),
      requiredEnum(body.signatureLevel, 'signatureLevel', SIGNATURE_LEVELS),
      body.documentId ? requiredUuidish(body.documentId, 'documentId') : null,
      body.signerId ? requiredUuidish(body.signerId, 'signerId') : null,
      optionalEmail(body.signerEmail, 'signerEmail')
    ]);
  },
  signatureMobileCreate(body) {
    return collect([
      requiredString(body.signerName, 'signerName', 2),
      requiredString(body.documentType, 'documentType', 2),
      requiredString(body.signatureDataUrl, 'signatureDataUrl', 16),
      body.projectId ? requiredUuidish(body.projectId, 'projectId') : null
    ]);
  },
  vztCreate(body) {
    return collect([
      requiredString(body.type, 'type', 2),
      optionalNumber(body.width, 'width'),
      optionalNumber(body.height, 'height'),
      optionalNumber(body.width2, 'width2'),
      optionalNumber(body.height2, 'height2'),
      optionalNumber(body.length, 'length') || (Number(body.length) <= 0 ? 'length musí být větší než 0' : null),
      optionalNumber(body.angle, 'angle'),
      optionalNumber(body.offset, 'offset'),
      optionalNumber(body.surfaceArea, 'surfaceArea'),
      optionalNumber(body.weight, 'weight'),
      optionalNumber(body.estimatedScrews, 'estimatedScrews'),
      optionalNumber(body.estimatedTapeM, 'estimatedTapeM'),
      optionalNumber(body.estimatedRivets, 'estimatedRivets'),
      optionalNumber(body.estimatedSealantKg, 'estimatedSealantKg'),
      body.requiresAccessDoor !== undefined && typeof body.requiresAccessDoor !== 'boolean' ? 'requiresAccessDoor musí být boolean' : null
    ]);
  },
  inventoryItemCreate(body) {
    return collect([
      requiredString(body.name, 'name', 2),
      body.code ? requiredString(body.code, 'code', 1) : null,
      requiredNumber(body.quantity, 'quantity'),
      requiredString(body.unit, 'unit', 1),
      optionalNumber(body.minQuantity, 'minQuantity'),
      optionalNumber(body.purchasePrice, 'purchasePrice'),
      optionalNumber(body.sellPrice, 'sellPrice')
    ]);
  },
  inventoryMovementCreate(body) {
    return collect([
      requiredUuidish(body.itemId, 'itemId'),
      requiredEnum(body.type, 'type', INVENTORY_MOVEMENT_TYPES),
      requiredNumber(body.quantity, 'quantity') || (Number(body.quantity) === 0 ? 'quantity nesmí být 0' : null),
      body.projectId ? requiredUuidish(body.projectId, 'projectId') : null
    ]);
  },
  assistantAnalyze(body) {
    return collect([
      requiredString(body.prompt, 'prompt', 2),
      body.projectId ? requiredUuidish(body.projectId, 'projectId') : null,
      body.itemCode ? requiredString(body.itemCode, 'itemCode', 1) : null
    ]);
  },
  projectIdParam(params) {
    return collect([requiredUuidish(params.projectId, 'projectId')]);
  },
  troubleshootingCreate(body) {
    return collect([
      requiredUuidish(body.projectId, 'projectId'),
      requiredString(body.title, 'title', 3),
      requiredString(body.description, 'description', 5),
      body.category ? requiredEnum(body.category, 'category', TROUBLESHOOTING_CATEGORIES) : null,
      body.severity ? requiredEnum(body.severity, 'severity', TROUBLESHOOTING_SEVERITIES) : null,
      body.imageUrl && !String(body.imageUrl).startsWith('data:image/') && !/^https?:\/\//.test(String(body.imageUrl)) ? 'imageUrl musí být data URI obrázku nebo http(s) URL' : null,
      body.signatureDataUrl !== undefined && body.signatureDataUrl !== null && typeof body.signatureDataUrl !== 'string' ? 'signatureDataUrl musí být text' : null,
      typeof body.signatureDataUrl === 'string' && body.signatureDataUrl.length > 700000 ? 'Podpisový obrázek je příliš velký' : null,
      body.signerName !== undefined && typeof body.signerName !== 'string' ? 'signerName musí být text' : null
    ]);
  },
  troubleshootingAnalyze(body) {
    return collect([
      requiredString(body.text, 'text', 3)
    ]);
  },
  collisionStatus(body) {
    return collect([
      requiredUuidish(body.collisionId, 'collisionId'),
      requiredEnum(body.status, 'status', COLLISION_STATUSES)
    ]);
  },
  printDocumentParams(params) {
    return collect([requiredEnum(params.documentType, 'documentType', PRINT_DOCUMENT_TYPES)]);
  },
  printDocumentBody(body) {
    return collect([
      body.itemId ? requiredUuidish(body.itemId, 'itemId') : null,
      body.documentRef ? requiredString(body.documentRef, 'documentRef', 1) : null
    ]);
  },
  printQrZone(body) {
    return collect([requiredUuidish(body.projectId, 'projectId')]);
  },
  printQrInventory(body) {
    return collect([
      Array.isArray(body.codes) && body.codes.some((code) => typeof code !== 'string' || !code.trim()) ? 'codes musí být pole textových kódů' : null
    ]);
  },
  licensingPlanSave(body) {
    return collect([
      requiredString(body.code, 'code'),
      requiredString(body.name, 'name'),
      optionalNumber(body.basePricePerUserMonth, 'basePricePerUserMonth'),
      optionalNumber(body.flatPricePerMonth, 'flatPricePerMonth'),
      optionalNumber(body.maxUsers, 'maxUsers'),
      optionalNumber(body.sortOrder, 'sortOrder')
    ]);
  },
  licensingPlanCodeParam(params) {
    return collect([requiredString(params.code, 'code')]);
  },
  licensingQuote(body) {
    const errors = [
      requiredString(body.planCode, 'planCode'),
      requiredNumber(body.users, 'users'),
      requiredNumber(body.period, 'period')
    ];
    if (body.modules !== undefined && !Array.isArray(body.modules)) {
      errors.push('modules musí být pole');
    }
    return collect(errors);
  },
  licensingAssign(body) {
    const errors = [
      requiredUuidish(body.companyId, 'companyId'),
      requiredString(body.planCode, 'planCode'),
      requiredNumber(body.users, 'users'),
      requiredNumber(body.period, 'period')
    ];
    if (body.modules !== undefined && !Array.isArray(body.modules)) {
      errors.push('modules musí být pole');
    }
    return collect(errors);
  },
  platformSettingSave(body) {
    return collect([requiredString(body.key, 'key')]);
  },
  saasCompanyApprove(body) {
    return collect([requiredUuidish(body.companyId, 'companyId')]);
  },
  companyIdBody(body) {
    return collect([requiredUuidish(body.companyId, 'companyId')]);
  },
  companyProfileUpdate(body) {
    return collect([
      requiredString(body.name, 'name'),
      typeof body.name === 'string' && body.name.trim().length > 160 ? 'name je moc dlouhé' : null,
      body.ico !== undefined && typeof body.ico !== 'string' ? 'ico musí být text' : null,
      typeof body.ico === 'string' && body.ico.trim().length > 20 ? 'ico je moc dlouhé' : null,
      body.dic !== undefined && typeof body.dic !== 'string' ? 'dic musí být text' : null,
      typeof body.dic === 'string' && body.dic.trim().length > 30 ? 'dic je moc dlouhé' : null,
      body.street !== undefined && typeof body.street !== 'string' ? 'street musí být text' : null,
      typeof body.street === 'string' && body.street.trim().length > 200 ? 'street je moc dlouhá' : null,
      body.city !== undefined && typeof body.city !== 'string' ? 'city musí být text' : null,
      typeof body.city === 'string' && body.city.trim().length > 100 ? 'city je moc dlouhé' : null,
      body.zip !== undefined && typeof body.zip !== 'string' ? 'zip musí být text' : null,
      typeof body.zip === 'string' && body.zip.trim().length > 20 ? 'zip je moc dlouhé' : null,
      body.country !== undefined && typeof body.country !== 'string' ? 'country musí být text' : null,
      typeof body.country === 'string' && body.country.trim().length > 3 ? 'country je moc dlouhá' : null,
      body.email !== undefined ? optionalEmail(body.email, 'email') : null,
      body.email !== undefined && typeof body.email !== 'string' ? 'email musí být text' : null,
      typeof body.email === 'string' && body.email.trim().length > 254 ? 'email je moc dlouhý' : null,
      body.phone !== undefined && typeof body.phone !== 'string' ? 'phone musí být text' : null,
      typeof body.phone === 'string' && body.phone.trim().length > 40 ? 'phone je moc dlouhý' : null
    ]);
  },
  companyContactUpdate(body) {
    return collect([
      body.email !== undefined && body.email !== '' ? optionalEmail(body.email, 'email') : null,
      body.email !== undefined && typeof body.email !== 'string' ? 'email musí být text' : null,
      typeof body.email === 'string' && body.email.trim().length > 254 ? 'email je moc dlouhý' : null,
      body.phone !== undefined && typeof body.phone !== 'string' ? 'phone musí být text' : null,
      typeof body.phone === 'string' && body.phone.trim().length > 40 ? 'phone je moc dlouhý' : null
    ]);
  },
  userPasswordChange(body) {
    return collect([
      requiredString(body.currentPassword, 'currentPassword', 1),
      requiredString(body.newPassword, 'newPassword', 8)
    ]);
  },
  userProfileUpdate(body) {
    return collect([
      body.email !== undefined ? requiredString(body.email, 'email', 3) : null,
      body.email !== undefined ? optionalEmail(body.email, 'email') : null,
      typeof body.email === 'string' && body.email.trim().length > 254 ? 'email je moc dlouhý' : null,
      body.phone !== undefined && typeof body.phone !== 'string' ? 'phone musí být text' : null,
      typeof body.phone === 'string' && body.phone.trim().length > 40 ? 'phone je moc dlouhý' : null,
      body.firstName !== undefined && typeof body.firstName !== 'string' ? 'firstName musí být text' : null,
      body.lastName !== undefined && typeof body.lastName !== 'string' ? 'lastName musí být text' : null,
      (body.firstName !== undefined && String(body.firstName).trim().length > 80) ? 'firstName je moc dlouhé' : null,
      (body.lastName !== undefined && String(body.lastName).trim().length > 80) ? 'lastName je moc dlouhé' : null,
      optionalEnum(body.employmentType, 'employmentType', ['INTERNAL', 'EXTERNAL']),
      ...['ico', 'dic', 'street', 'city', 'zip'].map((field) => body[field] !== undefined && typeof body[field] !== 'string' ? `${field} musí být text` : null),
      ...['ico', 'dic', 'street', 'city', 'zip'].map((field) => body[field] !== undefined && String(body[field]).trim().length > 160 ? `${field} je moc dlouhé` : null)
    ]);
  },
  plansQuery(query) {
    return collect([
      query.projectId ? requiredUuidish(query.projectId, 'projectId') : null,
      optionalEnum(query.discipline, 'discipline', PLAN_DISCIPLINES),
      optionalEnum(query.status, 'status', PLAN_STATUSES)
    ]);
  },
  planIdParam(params) {
    return collect([requiredUuidish(params.id, 'id')]);
  },
  markerIdParam(params) {
    return collect([requiredUuidish(params.markerId, 'markerId')]);
  },
  planCreate(body) {
    return collect([
      requiredUuidish(body.projectId, 'projectId'),
      requiredString(body.title, 'title', 1),
      typeof body.title === 'string' && body.title.trim().length > 200 ? 'title je moc dlouhý' : null,
      optionalEnum(body.discipline, 'discipline', PLAN_DISCIPLINES),
      optionalEnum(body.format, 'format', PLAN_FORMATS),
      requiredString(body.fileUrl, 'fileUrl', 4),
      body.fileName !== undefined && typeof body.fileName !== 'string' ? 'fileName musí být text' : null,
      body.fileSizeBytes !== undefined ? optionalNumber(body.fileSizeBytes, 'fileSizeBytes') : null,
      body.note !== undefined && typeof body.note !== 'string' ? 'note musí být text' : null
    ]);
  },
  planVersionCreate(body) {
    return collect([
      requiredString(body.fileUrl, 'fileUrl', 4),
      body.title !== undefined && typeof body.title !== 'string' ? 'title musí být text' : null,
      optionalEnum(body.discipline, 'discipline', PLAN_DISCIPLINES),
      optionalEnum(body.format, 'format', PLAN_FORMATS),
      body.fileName !== undefined && typeof body.fileName !== 'string' ? 'fileName musí být text' : null,
      body.fileSizeBytes !== undefined ? optionalNumber(body.fileSizeBytes, 'fileSizeBytes') : null,
      body.note !== undefined && typeof body.note !== 'string' ? 'note musí být text' : null
    ]);
  },
  planMarkerCreate(body) {
    return collect([
      requiredNumber(body.positionX, 'positionX') || (Number(body.positionX) < 0 || Number(body.positionX) > 1 ? 'positionX musí být mezi 0 a 1' : null),
      requiredNumber(body.positionY, 'positionY') || (Number(body.positionY) < 0 || Number(body.positionY) > 1 ? 'positionY musí být mezi 0 a 1' : null),
      body.pageNumber !== undefined ? optionalNumber(body.pageNumber, 'pageNumber') : null,
      requiredString(body.text, 'text', 1),
      typeof body.text === 'string' && body.text.trim().length > 2000 ? 'text je moc dlouhý' : null
    ]);
  },
  zoneIdParam(params) {
    return collect([requiredUuidish(params.zoneId, 'zoneId')]);
  },
  planZoneCreate(body) {
    const SYSTEMS = ['PRIVOD', 'ODVOD', 'VYFUK', 'CERSTVY', 'CIRKULACE', 'JINE'];
    const DUCT_TYPES = ['STRAIGHT', 'ELBOW_90', 'ELBOW_45', 'ELBOW_90_UP', 'ELBOW_90_DOWN', 'ELBOW_45_UP', 'ELBOW_45_DOWN', 'RISER', 'TEE', 'REDUCER', 'OFFSET', 'DAMPER', 'SILENCER', 'END_CAP', 'DIFFUSER'];
    const SHAPES = ['RECTANGULAR', 'ROUND', 'OVAL'];
    const REFS = ['UK', 'OSA', 'OK'];
    const unitCoord = (v, name) => requiredNumber(v, name) || (Number(v) < 0 || Number(v) > 1 ? `${name} musí být mezi 0 a 1` : null);
    const optNumRange = (v, name, min, max) => {
      if (v === undefined || v === null || v === '') return null;
      const err = optionalNumber(v, name);
      if (err) return err;
      const n = Number(v);
      return n < min || n > max ? `${name} musí být mezi ${min} a ${max}` : null;
    };
    return collect([
      unitCoord(body.x1, 'x1'),
      unitCoord(body.y1, 'y1'),
      unitCoord(body.x2, 'x2'),
      unitCoord(body.y2, 'y2'),
      optNumRange(body.pageNumber, 'pageNumber', 1, 500),
      requiredString(body.code, 'code', 1),
      typeof body.code === 'string' && body.code.trim().length > 40 ? 'code je moc dlouhý' : null,
      requiredString(body.label, 'label', 1),
      typeof body.label === 'string' && body.label.trim().length > 200 ? 'label je moc dlouhý' : null,
      optionalEnum(body.discipline, 'discipline', PLAN_DISCIPLINES),
      optionalEnum(body.systemType, 'systemType', SYSTEMS),
      optionalEnum(body.ductType, 'ductType', DUCT_TYPES),
      optionalEnum(body.shape, 'shape', SHAPES),
      optNumRange(body.widthMm, 'widthMm', 50, 5000),
      optNumRange(body.heightMm, 'heightMm', 50, 5000),
      optNumRange(body.diameterMm, 'diameterMm', 50, 5000),
      optNumRange(body.lengthMm, 'lengthMm', 50, 100000),
      optNumRange(body.insulationMm, 'insulationMm', 0, 300),
      optNumRange(body.directionDeg, 'directionDeg', -360, 360),
      optNumRange(body.mountHeightMm, 'mountHeightMm', -5000, 50000),
      optionalEnum(body.heightRef, 'heightRef', REFS),
      optNumRange(body.ceilingHeightMm, 'ceilingHeightMm', 1000, 50000),
      optNumRange(body.distWallLeftMm, 'distWallLeftMm', 0, 100000),
      optNumRange(body.distWallRightMm, 'distWallRightMm', 0, 100000),
      optNumRange(body.distWallBackMm, 'distWallBackMm', 0, 100000),
      optNumRange(body.distWallFrontMm, 'distWallFrontMm', 0, 100000),
      body.note !== undefined && body.note !== null && typeof body.note !== 'string' ? 'note musí být text' : null,
      typeof body.note === 'string' && body.note.length > 2000 ? 'note je moc dlouhý' : null
    ]);
  },
  planZoneUpdate(body) {
    const SYSTEMS = ['PRIVOD', 'ODVOD', 'VYFUK', 'CERSTVY', 'CIRKULACE', 'JINE'];
    const DUCT_TYPES = ['STRAIGHT', 'ELBOW_90', 'ELBOW_45', 'ELBOW_90_UP', 'ELBOW_90_DOWN', 'ELBOW_45_UP', 'ELBOW_45_DOWN', 'RISER', 'TEE', 'REDUCER', 'OFFSET', 'DAMPER', 'SILENCER', 'END_CAP', 'DIFFUSER'];
    const SHAPES = ['RECTANGULAR', 'ROUND', 'OVAL'];
    const REFS = ['UK', 'OSA', 'OK'];
    const optNumRange = (v, name, min, max) => {
      if (v === undefined || v === null || v === '') return null;
      const err = optionalNumber(v, name);
      if (err) return err;
      const n = Number(v);
      return n < min || n > max ? `${name} musí být mezi ${min} a ${max}` : null;
    };
    return collect([
      optNumRange(body.x1, 'x1', 0, 1),
      optNumRange(body.y1, 'y1', 0, 1),
      optNumRange(body.x2, 'x2', 0, 1),
      optNumRange(body.y2, 'y2', 0, 1),
      optNumRange(body.pageNumber, 'pageNumber', 1, 500),
      body.code !== undefined ? requiredString(body.code, 'code', 1) : null,
      body.label !== undefined ? requiredString(body.label, 'label', 1) : null,
      optionalEnum(body.discipline, 'discipline', PLAN_DISCIPLINES),
      optionalEnum(body.systemType, 'systemType', SYSTEMS),
      optionalEnum(body.ductType, 'ductType', DUCT_TYPES),
      optionalEnum(body.shape, 'shape', SHAPES),
      optNumRange(body.widthMm, 'widthMm', 50, 5000),
      optNumRange(body.heightMm, 'heightMm', 50, 5000),
      optNumRange(body.diameterMm, 'diameterMm', 50, 5000),
      optNumRange(body.lengthMm, 'lengthMm', 50, 100000),
      optNumRange(body.insulationMm, 'insulationMm', 0, 300),
      optNumRange(body.directionDeg, 'directionDeg', -360, 360),
      optNumRange(body.mountHeightMm, 'mountHeightMm', -5000, 50000),
      optionalEnum(body.heightRef, 'heightRef', REFS),
      optNumRange(body.ceilingHeightMm, 'ceilingHeightMm', 1000, 50000),
      optNumRange(body.distWallLeftMm, 'distWallLeftMm', 0, 100000),
      optNumRange(body.distWallRightMm, 'distWallRightMm', 0, 100000),
      optNumRange(body.distWallBackMm, 'distWallBackMm', 0, 100000),
      optNumRange(body.distWallFrontMm, 'distWallFrontMm', 0, 100000),
      body.note !== undefined && body.note !== null && typeof body.note !== 'string' ? 'note musí být text' : null
    ]);
  },
  toolIdParam(params) {
    return collect([requiredUuidish(params.id, 'id')]);
  },
  toolCreate(body) {
    const STATUSES = ['OK', 'SERVIS', 'ZAVADA', 'SKLAD'];
    const optDate = (v, name) => (v === undefined || v === null || v === '' ? null : (Number.isNaN(Date.parse(String(v))) ? `${name} není platné datum` : null));
    return collect([
      requiredString(body.name, 'name', 1),
      typeof body.name === 'string' && body.name.trim().length > 200 ? 'name je moc dlouhý' : null,
      requiredString(body.serialNumber, 'serialNumber', 1),
      typeof body.serialNumber === 'string' && body.serialNumber.trim().length > 120 ? 'serialNumber je moc dlouhý' : null,
      body.category !== undefined && typeof body.category !== 'string' ? 'category musí být text' : null,
      optionalEnum(body.status, 'status', STATUSES),
      body.assignedUser !== undefined && body.assignedUser !== null && typeof body.assignedUser !== 'string' ? 'assignedUser musí být text' : null,
      body.currentProject !== undefined && body.currentProject !== null && typeof body.currentProject !== 'string' ? 'currentProject musí být text' : null,
      optDate(body.nextInspection, 'nextInspection')
    ]);
  },
  toolAssign(body) {
    return collect([
      body.assignedUser !== undefined && body.assignedUser !== null && typeof body.assignedUser !== 'string' ? 'assignedUser musí být text' : null,
      requiredString(body.currentProject, 'currentProject', 1),
      typeof body.currentProject === 'string' && body.currentProject.trim().length > 200 ? 'currentProject je moc dlouhý' : null
    ]);
  },
  toolSyncUserProject(body) {
    const hasUser = (typeof body.assignedUser === 'string' && body.assignedUser.trim().length > 0)
      || (typeof body.assignedUserId === 'string' && body.assignedUserId.trim().length > 0);
    return collect([
      hasUser ? null : 'assignedUser nebo assignedUserId je povinný',
      requiredString(body.newProject, 'newProject', 1),
      typeof body.newProject === 'string' && body.newProject.trim().length > 200 ? 'newProject je moc dlouhý' : null
    ]);
  },
  toolInspectionCreate(body) {
    const CONDITIONS = ['OK', 'SERVIS', 'ZAVADA'];
    const optDate = (v, name) => (v === undefined || v === null || v === '' ? null : (Number.isNaN(Date.parse(String(v))) ? `${name} není platné datum` : null));
    const maxDataUrl = (v, name, maxLen) => (v !== undefined && v !== null && (typeof v !== 'string' || v.length > maxLen) ? `${name} je neplatný nebo příliš velký` : null);
    return collect([
      requiredString(body.inspectorName, 'inspectorName', 1),
      requiredString(body.location, 'location', 1),
      optionalEnum(body.condition, 'condition', CONDITIONS),
      body.notes !== undefined && body.notes !== null && typeof body.notes !== 'string' ? 'notes musí být text' : null,
      typeof body.notes === 'string' && body.notes.length > 2000 ? 'notes je moc dlouhý' : null,
      maxDataUrl(body.signatureData, 'signatureData', 500_000),
      maxDataUrl(body.photoUrl, 'photoUrl', 4_500_000),
      optDate(body.nextInspection, 'nextInspection')
    ]);
  },
  complianceDocIdParam(params) {
    return collect([requiredUuidish(params.id, 'id')]);
  },
  complianceDocCreate(body) {
    const CATEGORIES = ['OSOBNI', 'FIREMNI', 'BEZPECNOST'];
    const optDate = (v, name) => (v === undefined || v === null || v === '' ? null : (Number.isNaN(Date.parse(String(v))) ? `${name} není platné datum` : null));
    return collect([
      requiredString(body.title, 'title', 1),
      typeof body.title === 'string' && body.title.trim().length > 200 ? 'title je moc dlouhý' : null,
      optionalEnum(body.category, 'category', CATEGORIES),
      requiredString(body.ownerName, 'ownerName', 1),
      typeof body.ownerName === 'string' && body.ownerName.trim().length > 200 ? 'ownerName je moc dlouhý' : null,
      body.documentNo !== undefined && body.documentNo !== null && typeof body.documentNo !== 'string' ? 'documentNo musí být text' : null,
      optDate(body.issuedAt, 'issuedAt'),
      !body.expiresAt || Number.isNaN(Date.parse(String(body.expiresAt))) ? 'expiresAt musí být platné datum' : null,
      body.fileUrl !== undefined && body.fileUrl !== null && (typeof body.fileUrl !== 'string' || body.fileUrl.length > 4_500_000) ? 'fileUrl je neplatný nebo příliš velký' : null,
      body.notes !== undefined && body.notes !== null && typeof body.notes !== 'string' ? 'notes musí být text' : null
    ]);
  },
  planZoneAnalyze(body) {
    return collect([
      requiredString(body.imageDataUrl, 'imageDataUrl', 30),
      typeof body.imageDataUrl === 'string' && !body.imageDataUrl.startsWith('data:image/') ? 'imageDataUrl musí být data:image/*' : null,
      typeof body.imageDataUrl === 'string' && body.imageDataUrl.length > 5_000_000 ? 'imageDataUrl je příliš velký' : null,
      body.scaleDenom !== undefined ? optionalNumber(body.scaleDenom, 'scaleDenom') : null,
      body.zoneWidthM !== undefined ? optionalNumber(body.zoneWidthM, 'zoneWidthM') : null,
      body.zoneHeightM !== undefined ? optionalNumber(body.zoneHeightM, 'zoneHeightM') : null,
      body.nextIndex !== undefined ? optionalNumber(body.nextIndex, 'nextIndex') : null,
      body.vectorTexts !== undefined && !Array.isArray(body.vectorTexts) ? 'vectorTexts musí být pole' : null
    ]);
  },
  planCalibrationUpdate(body) {
    return collect([
      typeof body.calibratedWidthM !== 'number' || !Number.isFinite(body.calibratedWidthM) || body.calibratedWidthM < 0.5 || body.calibratedWidthM > 500
        ? 'calibratedWidthM musí být číslo v rozsahu 0.5 až 500 m'
        : null,
      typeof body.calibratedDepthM !== 'number' || !Number.isFinite(body.calibratedDepthM) || body.calibratedDepthM < 0.5 || body.calibratedDepthM > 500
        ? 'calibratedDepthM musí být číslo v rozsahu 0.5 až 500 m'
        : null,
      body.scaleDenom !== undefined && body.scaleDenom !== null
        ? (typeof body.scaleDenom !== 'number' || !Number.isFinite(body.scaleDenom) || body.scaleDenom < 1 || body.scaleDenom > 2000 ? 'scaleDenom musí být v rozsahu 1 až 2000' : null)
        : null
    ]);
  }
};
